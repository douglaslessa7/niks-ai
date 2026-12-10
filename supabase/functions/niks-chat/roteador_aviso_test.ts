import { assertEquals, assert } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { responder, AVISO_FALHA } from './roteador.ts'

// gpt sem cota (como em 07/dez/2026): a usuária recebe o aviso, a falha vira linha em
// ia_custos (custo 0) e o alerta da equipe é chamado.
Deno.test('niks-chat: gpt sem cota → aviso, registro e alerta', async () => {
  const fetchOriginal = globalThis.fetch
  globalThis.fetch = () => Promise.resolve(new Response(
    JSON.stringify({ error: { type: 'insufficient_quota', code: 'insufficient_quota', message: 'You exceeded your current quota' } }),
    { status: 429 }))
  const inseridos: any[] = []
  const rpcs: any[] = []
  const supabase = {
    from: (t: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { provedor: 'openai' }, error: null }) }) }),
      insert: (l: any[]) => { inseridos.push({ t, l }); return Promise.resolve({ error: null }) },
    }),
    rpc: (nome: string, a: unknown) => { rpcs.push({ nome, a }); return Promise.resolve({ error: null }) },
  }
  try {
    const r = await responder({ supabase, userId: 'u', systemPrompt: 's', contextPack: 'c', tools: [] })
    assertEquals(await new Response(r.stream).text(), AVISO_FALHA)
    assertEquals(await r.ferramentas, [])
    await r.registrarCusto()
    const linha = inseridos.find((x) => x.t === 'ia_custos')?.l?.[0]
    assertEquals(linha.custo_usd, 0)
    assert(String(linha.fallback_motivo).includes('gpt_falhou'))
    assertEquals(rpcs[0]?.nome, 'alertar_ia')
  } finally {
    globalThis.fetch = fetchOriginal
  }
})
