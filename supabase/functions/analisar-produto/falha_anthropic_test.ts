// cd supabase/functions && deno test --no-lock --config deno.json --allow-env analisar-produto/falha_anthropic_test.ts
// Regra de 15/dez/2026: QUALQUER falha da Anthropic vai para a OpenAI, com o tipo da falha em
// `ia_custos.fallback_motivo`. Aqui: identificação do scan, transcrição do rótulo, busca de
// ingredientes e identificação da rotina/produto de casa. Sem rede: fetch e banco são falsos.
// Os testes rodam EM ORDEM: o último ("sem crédito") tira a conta da fila (cache de 60 s).
import { assert, assertEquals } from 'jsr:@std/assert@1'

Deno.env.set('SUPABASE_URL', 'http://banco.falso')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-falsa')
Deno.env.set('ANTHROPIC_API_KEY_9', 'chave-falsa')
Deno.env.set('OPENAI_API_KEY', 'chave-falsa')

// Custo e tarefas em segundo plano: guardadas para o teste esperar.
const pendentes: Promise<unknown>[] = []
;(globalThis as any).EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pendentes.push(p) } }

// ── respostas falsas ─────────────────────────────────────────────────────────
type Falha = { nome: string; tipo: string; anthropic: () => Response | Promise<Response> }
const erroApi = (status: number, tipo: string, msg: string) => () =>
  new Response(JSON.stringify({ type: 'error', error: { type: tipo, message: msg } }), { status, headers: { 'content-type': 'application/json' } })
const mensagem = (texto: string, stop = 'end_turn') => () => new Response(JSON.stringify({
  id: 'msg_teste', type: 'message', role: 'assistant', model: 'claude-haiku-5-5',
  content: texto ? [{ type: 'text', text: texto }] : [], stop_reason: stop,
  usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
}), { status: 200, headers: { 'content-type': 'application/json' } })

const FALHAS: Falha[] = [
  { nome: 'erro do servidor (500)', tipo: 'erro_servidor', anthropic: erroApi(500, 'api_error', 'Internal server error') },
  { nome: 'sobrecarga (529)', tipo: 'sobrecarga_529', anthropic: erroApi(529, 'overloaded_error', 'Overloaded') },
  { nome: 'limite de uso (429)', tipo: 'limite_429', anthropic: erroApi(429, 'rate_limit_error', 'Rate limited') },
  { nome: 'fora do ar (sem conexão)', tipo: 'fora_do_ar', anthropic: () => { throw new TypeError('fetch failed') } },
  { nome: 'resposta vazia', tipo: 'vazia', anthropic: mensagem('') },
  { nome: 'resposta cortada (max_tokens)', tipo: 'cortada', anthropic: mensagem('{"marca":"Cera', 'max_tokens') },
  { nome: 'formato ilegível', tipo: 'json_ilegivel', anthropic: mensagem('Não consigo ajudar com isso.') },
]

let anthropic: (signal?: AbortSignal | null) => Response | Promise<Response> = mensagem('{}')
let openaiFalha = false
const pedidos: string[] = []

const IDENT = { marca: 'CeraVe', nome: 'Loção Hidratante', tem_lista_ingredientes: false }
const INCI = ['Aqua', 'Glycerin', 'Cetearyl Alcohol', 'Niacinamide', 'Ceramide NP', 'Phenoxyethanol']
const TRANSC = { marca: 'CeraVe', nome: 'Loção Hidratante', inci: INCI, concentracoes: [], lista_completa: true }
const ROTINA = { marca: 'CeraVe', nome: 'Loção Hidratante', categoria: 'hidratante', fps: null, concentracoes: [], corpo: false }
const BUSCA = { encontrado: true, inci: INCI, fonte_url: 'https://www.cerave.com.br/locao', nome_na_fonte: 'Loção Hidratante', pais_versao: 'BR', concentracoes: [], observacao: null }

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })
const chat = (conteudo: unknown) => json({ choices: [{ message: { content: JSON.stringify(conteudo) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } })

globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  if (url.includes('ia_modelos_config')) return json([{ modelo: 'gpt-6-luna', percentual: 100, timeout_ms: 3000, esforco: null }])
  if (url.includes('api.anthropic.com')) { pedidos.push('anthropic'); return await anthropic(init?.signal ?? (entrada instanceof Request ? entrada.signal : null)) }
  if (url.includes('api.openai.com')) {
    const corpo = JSON.parse(String(init?.body ?? (entrada instanceof Request ? await entrada.clone().text() : '{}')))
    pedidos.push(corpo.model)
    if (openaiFalha) return json({ error: { message: 'fora' } }, 500)
    if (url.includes('/v1/responses')) {
      return json({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(BUSCA), annotations: [] }] }], usage: { input_tokens: 10, output_tokens: 10 } })
    }
    const nome = corpo.response_format?.json_schema?.name
    if (nome === 'transcricao_rotulo') return chat(TRANSC)
    if (nome === 'identificacao_produto') return chat(ROTINA)
    return chat(IDENT)
  }
  throw new Error(`fetch inesperado: ${url}`)
}) as typeof fetch

// ── banco falso ──────────────────────────────────────────────────────────────
let linhas: any[] = []
const supabase = {
  rpc: async (nome: string) => {
    if (nome === 'anthropic_contas_status') {
      return { data: [{ id: 9, segredo: 'ANTHROPIC_API_KEY_9', ordem: 1, ativa: true, limite_ciclo_usd: 95, ciclo_fim: new Date(Date.now() + 86_400_000).toISOString(), gasto_ciclo_usd: 0, sem_credito: false, chave_invalida: false }], error: null }
    }
    if (nome === 'reserva_busca_liberada') return { data: true, error: null }
    return { data: null, error: null }
  },
  from: (_tabela: string) => {
    const q: any = {
      select: () => q, eq: () => q, update: () => q, limit: () => q,
      then: (ok: any) => ok({ data: [], error: null }),
      maybeSingle: async () => ({ data: { criterio_contas: 'ciclo_termina_antes' }, error: null }),
      insert: async (l: any) => { linhas.push(...(Array.isArray(l) ? l : [l])); return { error: null } },
    }
    return q
  },
}

const { identificar, transcreverRotulo, buscarNaInternet, identificarParaRotina } = await import('./ingredientes.ts')
const IMG = { base64: 'AAAA', mimeType: 'image/jpeg' }

async function rodar(f: () => Promise<unknown>): Promise<any> {
  pedidos.length = 0
  linhas = []
  const r = await f()
  await Promise.all(pendentes.splice(0))
  return r
}
const daOpenAI = () => linhas.filter((l) => l.provedor === 'openai')

// As quatro funções, com o que cada uma devolve quando a OpenAI responde.
const FUNCOES: { nome: string; modelo: string; chamar: () => Promise<unknown>; ok: (r: any) => boolean }[] = [
  {
    nome: 'identificação do scan', modelo: 'gpt-6-luna',
    chamar: () => identificar(supabase, 'u1', [IMG], 'analisar-produto-identificar', 'analisar-produto-identificar'),
    ok: (r: any) => r?.marca === 'CeraVe' && r?.modelo === 'gpt-6-luna',
  },
  {
    nome: 'transcrição do rótulo', modelo: 'gpt-5.4-mini',
    chamar: () => transcreverRotulo(supabase, 'u1', [IMG], 'ingredientes-rotulo'),
    ok: (r: any) => r?.inci?.length === INCI.length,
  },
  {
    nome: 'busca de ingredientes', modelo: 'gpt-6-luna',
    chamar: () => buscarNaInternet(supabase, 'u1', 'CeraVe', 'Loção Hidratante', 'ingredientes-busca'),
    ok: (r: any) => r && typeof r === 'object' && r.inci?.length === INCI.length && r.conferencias?.busca_modelo === 'gpt-6-luna',
  },
  {
    nome: 'identificação da rotina / produto de casa', modelo: 'gpt-5.4-mini',
    chamar: () => identificarParaRotina(supabase, 'u1', IMG, 'montar-rotina-identificar'),
    ok: (r: any) => r?.marca === 'CeraVe' && r?.categoria === 'hidratante',
  },
]

for (const falha of FALHAS) {
  for (const f of FUNCOES) {
    Deno.test(`${f.nome}: ${falha.nome} → ${f.modelo}, motivo "${falha.tipo}"`, async () => {
      anthropic = falha.anthropic
      const r = await rodar(f.chamar)
      assert(f.ok(r), `resposta da OpenAI não chegou: ${JSON.stringify(r)}`)
      assertEquals(pedidos[0], 'anthropic')
      assertEquals(pedidos[1], f.modelo)
      const linha = daOpenAI()[0]
      assert(linha, 'sem linha da OpenAI em ia_custos')
      assertEquals(linha.modelo, f.modelo)
      assert(String(linha.fallback_motivo).includes(falha.tipo), `motivo: ${linha.fallback_motivo}`)
    })
  }
}

Deno.test('identificação do scan: Haiku trava (timeout de 6 s) → gpt-6-luna, motivo "timeout"', async () => {
  // Trava até o SDK desistir (o timer mantém o teste vivo; o abort do SDK rejeita).
  anthropic = (signal) => new Promise<Response>((_, rej) => {
    const t = setTimeout(() => rej(new Error('o SDK não desistiu')), 15_000)
    signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('abortado', 'AbortError')) })
  })
  const r = await rodar(FUNCOES[0].chamar)
  assertEquals((r as any)?.modelo, 'gpt-6-luna')
  assert(String(daOpenAI()[0]?.fallback_motivo).includes('haiku: timeout'), daOpenAI()[0]?.fallback_motivo)
})

Deno.test('resposta válida da Anthropic continua valendo (sem OpenAI)', async () => {
  anthropic = mensagem(JSON.stringify(ROTINA))
  const r = await rodar(FUNCOES[3].chamar)
  assertEquals((r as any)?.marca, 'CeraVe')
  assertEquals(pedidos, ['anthropic'])
  // Marca/nome null = o Haiku não leu a embalagem: resposta válida, sem ir para a OpenAI.
  anthropic = mensagem(JSON.stringify({ ...ROTINA, marca: null, nome: null }))
  assertEquals(await rodar(FUNCOES[3].chamar), null)
  assertEquals(pedidos, ['anthropic'])
})

Deno.test('Anthropic e OpenAI falham → null, sem quebrar (o scan/rotina segue)', async () => {
  anthropic = erroApi(500, 'api_error', 'Internal server error')
  openaiFalha = true
  try {
    for (const f of [FUNCOES[1], FUNCOES[3]]) assertEquals(await rodar(f.chamar), null)
    // A busca devolve null (a linha volta para a fila em 1 h).
    assertEquals(await rodar(FUNCOES[2].chamar), null)
  } finally {
    openaiFalha = false
  }
})

Deno.test('por último — sem crédito: marca a conta e vai para a OpenAI; as seguintes já começam sem a Anthropic', async () => {
  anthropic = erroApi(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.')
  const r = await rodar(FUNCOES[3].chamar)
  assertEquals((r as any)?.marca, 'CeraVe')
  assertEquals(pedidos, ['anthropic', 'gpt-5.4-mini'])
  assert(String(daOpenAI()[0]?.fallback_motivo).includes('sem_credito'))
  for (const f of FUNCOES) {
    const r2 = await rodar(f.chamar)
    assert(f.ok(r2), `${f.nome}: ${JSON.stringify(r2)}`)
    assertEquals(pedidos[0], f.modelo, `${f.nome} não devia chamar a Anthropic`)
    assert(String(daOpenAI()[0]?.fallback_motivo).includes('sem_credito'), `${f.nome}: ${daOpenAI()[0]?.fallback_motivo}`)
  }
})
