// cd supabase/functions && deno test --no-lock --config deno.json --allow-env niks-chat/falha_anthropic_test.ts
// Regra de 15/dez/2026: QUALQUER falha da Anthropic no chat vai para a OpenAI.
// - antes do 1º texto (erro, 429, 529, vazia, demora): o gpt-5.4-mini responde tudo (já era assim);
// - DEPOIS do 1º texto (erro no meio do stream, ou cortada no limite de tokens): o gpt-5.4-mini
//   continua do ponto em que parou, no mesmo balão, com linhas próprias em ia_custos.
// Sem rede: fetch e banco são falsos.
import { assert, assertEquals } from 'jsr:@std/assert@1'

Deno.env.set('ANTHROPIC_API_KEY_9', 'chave-falsa')
Deno.env.set('OPENAI_API_KEY', 'chave-falsa')

const sse = (eventos: Array<[string, unknown]>, erroNoFim?: unknown) => {
  const enc = new TextEncoder()
  return new Response(new ReadableStream({
    start(c) {
      for (const [ev, dado] of eventos) c.enqueue(enc.encode(`event: ${ev}\ndata: ${JSON.stringify(dado)}\n\n`))
      if (erroNoFim) c.enqueue(enc.encode(`event: error\ndata: ${JSON.stringify(erroNoFim)}\n\n`))
      c.close()
    },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
const inicio: Array<[string, unknown]> = [
  ['message_start', { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'A niacinamida ajuda a' } }],
]
const fim = (stop: string): Array<[string, unknown]> => [
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 20 } }],
  ['message_stop', { type: 'message_stop' }],
]
const gptSse = (texto: string) => {
  const enc = new TextEncoder()
  return new Response(new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: texto } }] })}\n\n`))
      c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\n`))
      c.enqueue(enc.encode('data: [DONE]\n\n'))
      c.close()
    },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
const erroApi = (status: number, tipo: string) =>
  new Response(JSON.stringify({ type: 'error', error: { type: tipo, message: tipo } }), { status, headers: { 'content-type': 'application/json' } })

let anthropic: () => Response = () => sse([...inicio, ...fim('end_turn')])
const corposGpt: string[] = []
globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  if (url.includes('api.anthropic.com')) return anthropic()
  if (url.includes('api.openai.com')) {
    const corpo = String(init?.body ?? (entrada instanceof Request ? await entrada.clone().text() : ''))
    corposGpt.push(corpo)
    return gptSse(corpo.includes('interrompida') ? ' manter a barreira da pele.' : 'Resposta inteira do gpt.')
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
      select: () => q, eq: () => q, update: () => q,
      then: (ok: any) => ok({ error: null }),
      maybeSingle: async () => ({
        data: tabela === 'chat_config'
          ? { provedor: 'anthropic', anthropic_modelo: 'claude-sonnet-5-5', esforco: 'low', cache_ttl: '5m', espera_primeiro_texto_ms: 5000 }
          : { criterio_contas: 'ciclo_termina_antes' },
        error: null,
      }),
      insert: async (l: any) => { if (tabela === 'ia_custos') linhas.push(...l); return { error: null } },
    }
    return q
  },
}

const { responder } = await import('./roteador.ts')

async function conversar() {
  linhas = []
  corposGpt.length = 0
  const r = await responder({ supabase, userId: 'u1', systemPrompt: 's', contextPack: 'Para que serve niacinamida?', tools: [] })
  const texto = await new Response(r.stream).text()
  await r.registrarCusto()
  return texto
}

Deno.test('sem falha: só o Sonnet, nenhuma chamada à OpenAI', async () => {
  anthropic = () => sse([...inicio, ...fim('end_turn')])
  assertEquals(await conversar(), 'A niacinamida ajuda a')
  assertEquals(corposGpt.length, 0)
  assertEquals(linhas.map((l) => l.modelo), ['claude-sonnet-5-5'])
})

for (const [nome, tipo, resp] of [
  ['erro do servidor (500)', 'erro_anthropic_500', () => erroApi(500, 'api_error')],
  ['sobrecarga (529)', 'erro_anthropic_529', () => erroApi(529, 'overloaded_error')],
  ['limite de uso (429)', 'erro_anthropic_429', () => erroApi(429, 'rate_limit_error')],
  ['resposta vazia', 'resposta-vazia', () => sse([inicio[0], ...fim('end_turn')])],
] as const) {
  Deno.test(`antes do 1º texto — ${nome}: o gpt-5.4-mini responde tudo`, async () => {
    anthropic = resp
    assertEquals(await conversar(), 'Resposta inteira do gpt.')
    const gpt = linhas.find((l) => l.provedor === 'openai')
    assert(String(gpt?.fallback_motivo ?? '').includes(tipo), gpt?.fallback_motivo)
  })
}

Deno.test('no meio do texto — sobrecarga (529): o gpt-5.4-mini continua dali, no mesmo balão', async () => {
  anthropic = () => sse(inicio, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })
  assertEquals(await conversar(), 'A niacinamida ajuda a manter a barreira da pele.')
  assert(corposGpt[0].includes('A niacinamida ajuda a'), 'o gpt recebe o que já saiu')
  const claude = linhas.find((l) => l.provedor === 'anthropic')
  const gpt = linhas.find((l) => l.provedor === 'openai')
  assertEquals(claude.fallback_motivo, 'interrompida: sobrecarga_529 → gpt-5.4-mini')
  assertEquals(gpt.fallback_motivo, 'continuacao: sobrecarga_529')
})

Deno.test('no meio do texto — cortada no limite de tokens: o gpt-5.4-mini termina', async () => {
  anthropic = () => sse([...inicio, ...fim('max_tokens')])
  assertEquals(await conversar(), 'A niacinamida ajuda a manter a barreira da pele.')
  assertEquals(linhas.find((l) => l.provedor === 'openai')?.fallback_motivo, 'continuacao: cortada')
})
