// cd supabase/functions && deno test --no-lock --config deno.json --allow-env analise-rapida/luna_test.ts
// Troca de modelo (dez/2026) de ponta a ponta em `analise-rapida`: gpt-6-luna (percentual 100 e
// tempo-limite 300 ms na config falsa) com gpt-5.4-mini de reserva. Sem rede de verdade: o
// fetch, o banco e as chaves são falsos; o handler sai do `Deno.serve` interceptado.
import { assert, assertEquals } from 'jsr:@std/assert@1'

Deno.env.set('SUPABASE_URL', 'http://banco.falso')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-falsa')
Deno.env.set('OPENAI_API_KEY', 'chave-falsa')

const FUNCAO: string = 'analise-rapida'
const PROBLEMAS = ['acne', 'manchas', 'cravos', 'oleosidade', 'rugas', 'poros', 'olheiras', 'ressecamento', 'textura']
const RESPOSTA = FUNCAO === 'analise-rapida'
  ? (quem: string) => ({ foto_valida: true, idade_pele: quem === 'gpt-6-luna' ? 30 : 40, problemas: PROBLEMAS.map((p) => ({ problema: p, intensidade: 0, regiao: null })) })
  : (quem: string) => ({
    headline: quem, skin_score: 70, skin_phototype: {}, skin_type_sebaceous: 'mista', skin_hydration: {},
    barrier_status: {}, acne: {}, pigmentacao: {}, textura_poros: {}, brilho_sebaceo: {}, envelhecimento: {},
    pontos_fortes: [], pontos_fracos: [], prioridade_clinica: {}, concerns_alignment: [],
  })

type Resp = { status?: number; corpo: unknown } | 'trava'
let openai: (modelo: string) => Resp = () => ({ corpo: {} })
const pedidos: string[] = []
const esforcos: (string | undefined)[] = []
let configIlegivel = false
let custos: any[] = []

const responder = (r: Resp, signal?: AbortSignal | null): Promise<Response> => r === 'trava'
  ? new Promise((_, rej) => signal?.addEventListener('abort', () => rej(new DOMException('abortado', 'AbortError'))))
  : Promise.resolve(new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } }))

const fetchReal = globalThis.fetch
globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  if (url.startsWith('https://esm.sh') || url.startsWith('https://jsr.io')) return fetchReal(entrada, init)
  if (url.includes('ia_modelos_config')) return responder(configIlegivel ? { status: 404, corpo: { code: '42P01' } } : { corpo: [{ modelo: 'gpt-6-luna', percentual: 100, timeout_ms: 300, esforco: 'none' }] })
  if (url.includes('/rpc/limite_por_ip')) return responder({ corpo: true })
  if (url.includes('/rest/v1/ia_custos')) { custos.push(JSON.parse(String(init?.body))); return responder({ status: 201, corpo: {} }) }
  if (url.includes('api.openai.com')) {
    const corpo = JSON.parse(String(init?.body))
    pedidos.push(corpo.model)
    esforcos.push(corpo.reasoning_effort)
    return responder(openai(corpo.model), init?.signal)
  }
  throw new Error(`fetch inesperado: ${url}`)
}) as typeof fetch

const gptOk = (quem: string): Resp => ({
  corpo: { choices: [{ message: { content: JSON.stringify(RESPOSTA(quem)) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } },
})

// O index.ts chama Deno.serve ao ser importado: guardamos o handler em vez de abrir porta.
let handler: (req: Request) => Promise<Response> = async () => new Response()
// deno-lint-ignore no-explicit-any
;(Deno as any).serve = (h: any) => { handler = h; return { finished: Promise.resolve(), shutdown: async () => {} } }
await import(`./index.ts`)

async function chamar() {
  pedidos.length = 0
  esforcos.length = 0
  custos = []
  const res = await handler(new Request(`http://local/${FUNCAO}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify({ imageBase64: 'AAAA', skinProfile: { concerns: ['acne'] } }),
  }))
  await new Promise((r) => setTimeout(r, 20)) // registros de custo vão em segundo plano
  return { status: res.status, corpo: await res.json() }
}

Deno.test(`${FUNCAO}: luna ok → responde o luna`, async () => {
  openai = (m) => gptOk(m)
  const r = await chamar()
  assertEquals(r.status, 200)
  assertEquals([r.corpo.ia_modelo, r.corpo.ia_reserva], ['gpt-6-luna', false])
  assertEquals(pedidos, ['gpt-6-luna'])
  assertEquals(esforcos, ['none']) // esforço da config vai só para o luna
  assertEquals(custos.map((c) => [c.modelo, c.fallback_motivo]), [['gpt-6-luna', null]])
  assertEquals(custos[0].custo_usd, Number(((10 * 0.10 + 10 * 0.50) / 1e6).toFixed(6)))
})

Deno.test(`${FUNCAO}: luna falha (HTTP 400) → mini`, async () => {
  openai = (m) => m === 'gpt-6-luna' ? { status: 400, corpo: { error: { message: 'falhou' } } } : gptOk(m)
  const r = await chamar()
  assertEquals(r.status, 200)
  assertEquals([r.corpo.ia_modelo, r.corpo.ia_reserva], ['gpt-5.4-mini', true])
  assertEquals(pedidos, ['gpt-6-luna', 'gpt-5.4-mini'])
  assertEquals(esforcos, ['none', undefined]) // a reserva vai sem reasoning_effort
  const mini = custos.find((c) => c.modelo === 'gpt-5.4-mini')
  assert(String(mini?.fallback_motivo).startsWith('gpt-6-luna: '), mini?.fallback_motivo)
})

Deno.test(`${FUNCAO}: luna devolve JSON inválido → mini`, async () => {
  openai = (m) => m === 'gpt-6-luna'
    ? { corpo: { choices: [{ message: { content: 'não é json' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } } }
    : gptOk(m)
  const r = await chamar()
  assertEquals([r.corpo.ia_modelo, r.corpo.ia_reserva], ['gpt-5.4-mini', true])
  const mini = custos.find((c) => c.modelo === 'gpt-5.4-mini')
  assert(String(mini?.fallback_motivo).startsWith('gpt-6-luna: json'), mini?.fallback_motivo)
})

Deno.test(`${FUNCAO}: luna estoura o tempo → mini, sem esperar o luna`, async () => {
  openai = (m) => m === 'gpt-6-luna' ? 'trava' : gptOk(m)
  const t0 = Date.now()
  const r = await chamar()
  assert(Date.now() - t0 < 2_000, `demorou ${Date.now() - t0} ms`)
  assertEquals([r.corpo.ia_modelo, r.corpo.ia_reserva], ['gpt-5.4-mini', true])
  const abandonada = custos.find((c) => c.modelo === 'gpt-6-luna')
  assertEquals(abandonada?.fallback_motivo, 'abandonada: gpt-6-luna: timeout 300ms')
  assertEquals(abandonada?.uso_estimado, true)
  const mini = custos.find((c) => c.modelo === 'gpt-5.4-mini')
  assertEquals(mini?.fallback_motivo, 'gpt-6-luna: timeout 300ms')
})

Deno.test(`${FUNCAO}: config ilegível → caminho antigo (só o mini), sem erro`, async () => {
  // O cache da config dura 60 s: este teste roda por último e avança o relógio além dele.
  configIlegivel = true
  const agora = Date.now
  Date.now = () => agora() + 61_000
  try {
    openai = (m) => gptOk(m)
    const r = await chamar()
    assertEquals(r.status, 200)
    assertEquals([r.corpo.ia_modelo, r.corpo.ia_reserva], ['gpt-5.4-mini', false])
    assertEquals(pedidos, ['gpt-5.4-mini'])
    assertEquals(esforcos, [undefined])
    assertEquals(custos.map((c) => [c.modelo, c.fallback_motivo]), [['gpt-5.4-mini', null]])
  } finally {
    Date.now = agora
  }
})
