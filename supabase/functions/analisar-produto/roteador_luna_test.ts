// cd supabase/functions && deno test --no-lock --config deno.json --allow-env analisar-produto/roteador_luna_test.ts
// Ordem do scan (dez/2026): Sonnet (se houver crédito) → gpt-6-luna (percentual da config,
// tempo-limite) → gpt-5.4-mini. Sem rede: fetch, banco e chaves são falsos.
// Os testes rodam EM ORDEM: o 2º tira a conta da Anthropic da fila (cache de 60 s), e os
// seguintes já começam sem Claude, como hoje no ar.
import { assert, assertEquals } from 'jsr:@std/assert@1'

Deno.env.set('SUPABASE_URL', 'http://banco.falso')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-falsa')
Deno.env.set('ANTHROPIC_API_KEY_9', 'chave-falsa')
Deno.env.set('OPENAI_API_KEY', 'chave-falsa')

const OK = (quem: string) => JSON.stringify({ status: 'ok', produto: { nome: quem } })

// ── fetch falso ──────────────────────────────────────────────────────────────
type Resp = { status?: number; corpo: unknown } | 'trava'
let anthropic: () => Resp = () => ({ corpo: {} })
let openai: (modelo: string) => Resp = () => ({ corpo: {} })
const pedidos: string[] = []
const esforcos: (string | null)[] = []

const responder = (r: Resp, signal?: AbortSignal | null): Promise<Response> => {
  if (r === 'trava') {
    return new Promise((_, rej) => {
      signal?.addEventListener('abort', () => rej(new DOMException('abortado', 'AbortError')))
    })
  }
  return Promise.resolve(new Response(JSON.stringify(r.corpo), {
    status: r.status ?? 200, headers: { 'content-type': 'application/json' },
  }))
}

globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  const signal = init?.signal ?? (entrada instanceof Request ? entrada.signal : null)
  if (url.includes('ia_modelos_config')) {
    return responder({ corpo: [{ modelo: 'gpt-6-luna', percentual: 100, timeout_ms: 300, esforco: 'low' }] })
  }
  if (url.includes('api.anthropic.com')) { pedidos.push('claude'); return responder(anthropic(), signal) }
  if (url.includes('api.openai.com')) {
    const corpo = JSON.parse(String(init?.body ?? (entrada instanceof Request ? await entrada.clone().text() : '{}')))
    pedidos.push(corpo.model)
    esforcos.push(corpo.reasoning_effort ?? null)
    return responder(openai(corpo.model), signal)
  }
  throw new Error(`fetch inesperado: ${url}`)
}) as typeof fetch

const claudeOk = (): Resp => ({
  corpo: {
    id: 'msg_teste', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: OK('claude') }], stop_reason: 'end_turn',
    usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  },
})
const gptOk = (quem: string): Resp => ({
  corpo: { choices: [{ message: { content: OK(quem) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } },
})

// ── banco falso (só o que o roteador lê/grava) ───────────────────────────────
let linhas: any[] = []
const supabase = {
  rpc: async () => ({
    data: [{
      id: 9, segredo: 'ANTHROPIC_API_KEY_9', ordem: 1, ativa: true, limite_ciclo_usd: 100,
      ciclo_fim: new Date(Date.now() + 86_400_000).toISOString(), gasto_ciclo_usd: 0,
      sem_credito: false, chave_invalida: false,
    }],
    error: null,
  }),
  from: (tabela: string) => {
    const q: any = {
      select: () => q, eq: () => q, is: () => q, update: () => q,
      then: (ok: any) => ok({ error: null }),
      maybeSingle: async () => ({
        data: tabela === 'analise_produto_config'
          ? { id: 1, provedor: 'anthropic', anthropic_modelo: 'claude-sonnet-5-5', esforco: 'low', cache_ttl: '5m', espera_ms: 30_000 }
          : null,
        error: null,
      }),
      insert: async (l: any[]) => { linhas.push(...l); return { error: null } },
    }
    return q
  },
}

const { analisar } = await import('./roteador.ts')

async function rodar() {
  pedidos.length = 0
  esforcos.length = 0
  linhas = []
  const r = await analisar({
    supabase, userId: 'usuaria-teste', systemPrompt: 'sistema', texto: 'contexto',
    imagens: [{ base64: 'AAAA', mimeType: 'image/jpeg' }],
  } as any)
  await r.registrarCusto()
  return r
}

Deno.test('1. Sonnet com crédito continua primeiro (luna e mini nem são chamados)', async () => {
  anthropic = claudeOk
  openai = (m) => gptOk(m)
  const r = await rodar()
  assertEquals(r.result.produto.nome, 'claude')
  assertEquals([r.modelo, r.reserva], ['claude-sonnet-5-5', false])
  assertEquals(pedidos, ['claude'])
})

Deno.test('2. Sonnet sem crédito → luna responde', async () => {
  anthropic = () => ({ status: 400, corpo: { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } } })
  openai = (m) => gptOk(m)
  const r = await rodar()
  assertEquals(r.result.produto.nome, 'gpt-6-luna')
  assertEquals([r.modelo, r.reserva], ['gpt-6-luna', false])
  assertEquals(pedidos, ['claude', 'gpt-6-luna'])
  const luna = linhas.find((l) => l.modelo === 'gpt-6-luna')
  assert(luna && luna.custo_usd > 0, 'a linha do luna sai com o preço do luna')
  assertEquals(luna.custo_usd, Number(((10 * 0.10 + 10 * 0.50) / 1e6).toFixed(6)))
})

Deno.test('3. luna ok (já sem Claude na fila)', async () => {
  openai = (m) => gptOk(m)
  const r = await rodar()
  assertEquals([r.modelo, r.reserva], ['gpt-6-luna', false])
  assertEquals(pedidos, ['gpt-6-luna'])
  assertEquals(linhas.map((l) => l.modelo), ['gpt-6-luna'])
  assertEquals(esforcos, ['low']) // effort da config vai só para o modelo novo
  assertEquals(linhas[0].esforco, 'low')
})

Deno.test('4. luna falha (HTTP 400) → mini', async () => {
  openai = (m) => m === 'gpt-6-luna' ? { status: 400, corpo: { error: { message: 'falhou' } } } : gptOk(m)
  const r = await rodar()
  assertEquals(r.result.produto.nome, 'gpt-5.4-mini')
  assertEquals([r.modelo, r.reserva], ['gpt-5.4-mini', true])
  assertEquals(pedidos, ['gpt-6-luna', 'gpt-5.4-mini'])
  assertEquals(esforcos, ['low', null]) // a reserva (mini) segue sem effort, como antes
  const [luna, mini] = linhas
  assert(luna.fallback_motivo.startsWith('abandonada: gpt-6-luna: erro'), luna.fallback_motivo)
  assert(mini.fallback_motivo.includes('gpt-6-luna: erro'), mini.fallback_motivo)
})

Deno.test('5. luna devolve JSON inválido → mini', async () => {
  openai = (m) => m === 'gpt-6-luna'
    ? { corpo: { choices: [{ message: { content: 'não é json' } }], usage: { prompt_tokens: 10, completion_tokens: 10 } } }
    : gptOk(m)
  const r = await rodar()
  assertEquals([r.modelo, r.reserva], ['gpt-5.4-mini', true])
  assert(linhas[1].fallback_motivo.includes('gpt-6-luna: json'), linhas[1].fallback_motivo)
  assertEquals(linhas[0].output_tokens, 10) // o luna que respondeu errado é cobrado com o uso real
})

Deno.test('6. luna estoura o tempo → mini, sem esperar o luna', async () => {
  openai = (m) => m === 'gpt-6-luna' ? 'trava' : gptOk(m)
  const t0 = Date.now()
  const r = await rodar()
  assert(Date.now() - t0 < 2_000, `demorou ${Date.now() - t0} ms`)
  assertEquals([r.modelo, r.reserva], ['gpt-5.4-mini', true])
  assert(linhas[1].fallback_motivo.includes('gpt-6-luna: timeout 300ms'), linhas[1].fallback_motivo)
  assertEquals(linhas[0].uso_estimado, true) // cortado: sem uso informado
})

Deno.test('7. luna e mini falham → result null (a função devolve 500, como antes)', async () => {
  openai = () => ({ status: 400, corpo: { error: { message: 'falhou' } } })
  const r = await rodar()
  assertEquals([r.result, r.modelo], [null, null])
})
