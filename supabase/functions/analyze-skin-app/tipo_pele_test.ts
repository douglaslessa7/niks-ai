// cd supabase/functions && deno test --no-lock --config deno.json --allow-env FUNCAO/tipo_pele_test.ts
// Tipo de pele (dez/2026): o texto novo (critérios em passos; o declarado decide na foto ambígua)
// só entra quando o tipo declarado é Oleosa, Mista, Normal ou Seca. Sem tipo, "Não sei" ou o
// tipo detectado de um scan anterior (minúsculo), o prompt é o de antes. Sem rede de verdade.
import { assert } from 'jsr:@std/assert@1'

Deno.env.set('SUPABASE_URL', 'http://banco.falso')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-falsa')
Deno.env.set('OPENAI_API_KEY', 'chave-falsa')

const FUNCAO: string = 'analyze-skin-app'
const RESPOSTA = {
  headline: 'x', skin_score: 70, skin_phototype: {}, skin_type_sebaceous: 'mista', skin_hydration: {},
  barrier_status: {}, acne: {}, pigmentacao: {}, textura_poros: {}, brilho_sebaceo: {}, envelhecimento: {},
  pontos_fortes: [], pontos_fracos: [], prioridade_clinica: {}, concerns_alignment: [],
}
let sistema = ''
const json = (corpo: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } }))
const fetchReal = globalThis.fetch
globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  if (url.startsWith('https://esm.sh') || url.startsWith('https://jsr.io')) return fetchReal(entrada, init)
  if (url.includes('ia_modelos_config')) return json([{ modelo: 'gpt-6-luna', percentual: 100, timeout_ms: 300, esforco: 'low' }])
  if (url.includes('/rpc/limite_por_ip')) return json(true)
  if (url.includes('/rest/v1/ia_custos')) return json({}, 201)
  if (url.includes('api.openai.com')) {
    const corpo = JSON.parse(String(init?.body))
    sistema = corpo.messages.find((m: any) => m.role === 'system')?.content ?? ''
    return json({ choices: [{ message: { content: JSON.stringify(RESPOSTA) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } })
  }
  throw new Error(`fetch inesperado: ${url}`)
}) as typeof fetch

let handler: (req: Request) => Promise<Response> = async () => new Response()
// deno-lint-ignore no-explicit-any
;(Deno as any).serve = (h: any) => { handler = h; return { finished: Promise.resolve(), shutdown: async () => {} } }
await import(`./index.ts`)

async function promptCom(skinProfile: unknown) {
  sistema = ''
  const res = await handler(new Request(`http://local/${FUNCAO}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify({ imageBase64: 'AAAA', concerns: [], ...(skinProfile === undefined ? {} : { skinProfile }) }),
  }))
  await res.body?.cancel()
  await new Promise((r) => setTimeout(r, 20))
  assert(sistema.length > 1000, 'prompt de sistema não capturado')
  return sistema
}
const NOVO = ['Decida em 3 passos', 'EXCEÇÃO — tipo de pele', 'Foto FOSCA, sem brilho, NÃO contradiz']
const ANTIGO = ['Nunca priorize o declarado sobre o visível', 'Se o declarado contradiz o visível, confie no visível']

for (const tipo of ['Oleosa', 'Mista', 'Normal', 'Seca']) {
  Deno.test(`${FUNCAO}: declarou ${tipo} → prompt novo`, async () => {
    const p = await promptCom({ skin_type: tipo, concerns: [] })
    for (const t of NOVO) assert(p.includes(t), t)
    for (const t of ANTIGO) assert(!p.includes(t), t)
  })
}
for (const [nome, perfil] of [['"Não sei"', { skin_type: 'Não sei', concerns: [] }], ['sem tipo', { concerns: [] }],
  ['tipo detectado em minúsculo', { skin_type: 'mista', concerns: [] }], ['sem perfil', undefined]] as const) {
  Deno.test(`${FUNCAO}: ${nome} → prompt de antes`, async () => {
    const p = await promptCom(perfil)
    for (const t of ANTIGO) assert(p.includes(t), t)
    for (const t of NOVO) assert(!p.includes(t), t)
  })
}
