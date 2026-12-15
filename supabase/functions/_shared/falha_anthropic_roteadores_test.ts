// cd supabase/functions && deno test --no-lock --config deno.json --allow-env _shared/falha_anthropic_roteadores_test.ts
// Regra de 15/dez/2026: QUALQUER falha da Anthropic vai para a OpenAI. Scan (`analisar-produto`)
// e SOS/conversa do SOS (`sos-espinha`) já faziam isso sem mudança de código; este teste prova
// cada tipo de falha nos dois roteadores. Sem rede: fetch e banco são falsos.
import { assert, assertEquals } from 'jsr:@std/assert@1'

Deno.env.set('SUPABASE_URL', 'http://banco.falso')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-falsa')
Deno.env.set('ANTHROPIC_API_KEY_9', 'chave-falsa')
Deno.env.set('OPENAI_API_KEY', 'chave-falsa')

const OK = (quem: string) => JSON.stringify({ status: 'ok', produto: { nome: quem } })
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })
const erroApi = (status: number, tipo: string) => () => json({ type: 'error', error: { type: tipo, message: tipo } }, status)
const mensagem = (texto: string, stop = 'end_turn') => () => json({
  id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
  content: texto ? [{ type: 'text', text: texto }] : [], stop_reason: stop,
  usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
})

let anthropic: () => Response | Promise<Response> = mensagem(OK('claude'))
const pedidos: string[] = []
globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  if (url.includes('ia_modelos_config')) return json([{ modelo: 'gpt-6-luna', percentual: 100, timeout_ms: 3000, esforco: 'low' }])
  if (url.includes('api.anthropic.com')) { pedidos.push('claude'); return await anthropic() }
  if (url.includes('api.openai.com')) {
    const corpo = JSON.parse(String(init?.body ?? (entrada instanceof Request ? await entrada.clone().text() : '{}')))
    pedidos.push(corpo.model)
    return json({ choices: [{ message: { content: OK(corpo.model) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } })
  }
  throw new Error(`fetch inesperado: ${url}`)
}) as typeof fetch

let linhas: any[] = []
const supabase = {
  rpc: async () => ({
    data: [{ id: 9, segredo: 'ANTHROPIC_API_KEY_9', ordem: 1, ativa: true, limite_ciclo_usd: 95, ciclo_fim: new Date(Date.now() + 86_400_000).toISOString(), gasto_ciclo_usd: 0, sem_credito: false, chave_invalida: false }],
    error: null,
  }),
  from: (tabela: string) => {
    const q: any = {
      select: () => q, eq: () => q, is: () => q, update: () => q,
      then: (ok: any) => ok({ error: null }),
      maybeSingle: async () => ({
        data: tabela === 'analise_produto_config'
          ? { id: 1, provedor: 'anthropic', anthropic_modelo: 'claude-sonnet-5-5', esforco: 'low', cache_ttl: '5m', espera_ms: 300 }
          : { criterio_contas: 'ciclo_termina_antes' },
        error: null,
      }),
      insert: async (l: any[]) => { linhas.push(...l); return { error: null } },
    }
    return q
  },
}

const scan = await import('../analisar-produto/roteador.ts')
const sos = await import('../sos-espinha/roteador.ts')
const args = { supabase, userId: 'u1', systemPrompt: 's', texto: 't', imagens: [{ base64: 'AAAA', mimeType: 'image/jpeg' }] } as any

const ROTEADORES = [
  { nome: 'scan', reserva: 'gpt-6-luna', rodar: () => scan.analisar(args) },
  { nome: 'SOS', reserva: 'gpt-5.4-mini', rodar: () => sos.analisar(args) },
  { nome: 'conversa do SOS', reserva: 'gpt-5.4-mini', rodar: () => sos.analisar({ ...args, funcao: 'sos-espinha-chat' }) },
]
const FALHAS: Array<[string, string, () => Response | Promise<Response>]> = [
  ['erro do servidor (500)', 'erro_anthropic_500', erroApi(500, 'api_error')],
  ['sobrecarga (529)', 'erro_anthropic_529', erroApi(529, 'overloaded_error')],
  ['limite de uso (429)', 'erro_anthropic_429', erroApi(429, 'rate_limit_error')],
  ['fora do ar', 'erro_anthropic', () => { throw new TypeError('fetch failed') }],
  ['demora (passa do espera_ms)', 'demora', () => new Promise((ok) => setTimeout(() => ok(mensagem(OK('claude'))()), 600))],
  ['resposta vazia', 'json_ilegivel', mensagem('')],
  ['resposta cortada (max_tokens)', 'cortada', mensagem('{"status":"o', 'max_tokens')],
  ['formato ilegível', 'json_ilegivel', mensagem('não sei')],
]

for (const [nomeFalha, motivo, resp] of FALHAS) {
  for (const r of ROTEADORES) {
    Deno.test(`${r.nome}: ${nomeFalha} → ${r.reserva}`, async () => {
      anthropic = resp
      pedidos.length = 0
      linhas = []
      const res = await r.rodar()
      await res.registrarCusto()
      assertEquals(res.result?.produto?.nome, r.reserva, 'a resposta veio da OpenAI')
      assertEquals(pedidos[0], 'claude')
      const gpt = linhas.find((l) => l.provedor === 'openai')
      assertEquals(gpt?.modelo, r.reserva)
      assert(String(gpt?.fallback_motivo ?? '').includes(motivo), gpt?.fallback_motivo)
      // Demora: espera o Claude abandonado terminar antes do próximo teste.
      if (nomeFalha.startsWith('demora')) await new Promise((ok) => setTimeout(ok, 700))
    })
  }
}
