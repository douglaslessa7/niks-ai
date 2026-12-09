import { assertAlmostEquals, assertEquals, assertThrows } from 'jsr:@std/assert@1'
import { buscarComReserva, custoBusca, exigirJsonBusca, lerRespostaBusca, type RespostaBusca } from './busca_reserva.ts'
import { RespostaInvalida } from '../_shared/modelo-novo.ts'

const cfg = (percentual: number, timeoutMs = 200) => ({ modelo: 'gpt-6-luna', percentual, timeoutMs })
const resp = (texto: string, modelo = 'gpt-6-luna'): RespostaBusca => ({ modelo, texto, urls: [], chamadas: 1, uso: { input: 1000, output: 100 }, ms: 1 })
const OK = '{"encontrado": true, "inci": ["Aqua", "Glycerin"], "fonte_url": "https://x.com/p"}'

Deno.test('resposta da busca: texto, URLs (fontes, página aberta, citação) e número de buscas', () => {
  const r = lerRespostaBusca({ output: [
    { type: 'web_search_call', action: { type: 'search', query: 'q', sources: [{ type: 'url', url: 'https://a.com/1' }, { type: 'api' }] } },
    { type: 'web_search_call', action: { type: 'open_page', url: 'https://b.com/2' } },
    { type: 'message', content: [{ type: 'output_text', text: OK, annotations: [{ type: 'url_citation', url: 'https://c.com/3' }] }] },
  ] })
  assertEquals(r.chamadas, 2)
  assertEquals(r.urls.sort(), ['https://a.com/1', 'https://b.com/2', 'https://c.com/3'])
  assertEquals(r.texto, OK)
  assertEquals(lerRespostaBusca(null), { texto: '', urls: [], chamadas: 0 })
})

Deno.test('custo: tokens pelo preço do modelo + US$ 0,01 por busca', () => {
  assertAlmostEquals(custoBusca('gpt-6-luna', { input: 50_000, output: 2_000 }, 1), 0.005 + 0.001 + 0.01, 1e-9)
  assertAlmostEquals(custoBusca('gpt-5.4-mini', { input: 50_000, output: 2_000 }, 2), 0.0375 + 0.009 + 0.02, 1e-9)
  assertAlmostEquals(custoBusca('gpt-6-luna', null, 0), 0, 1e-9)
})

Deno.test('JSON da busca: aceito com "encontrado"; texto solto é inválido (luna cai no mini)', () => {
  assertEquals(exigirJsonBusca(resp(`Achei: ${OK}`)).inci.length, 2)
  assertEquals(exigirJsonBusca(resp('{"encontrado": false}')).encontrado, false)
  assertThrows(() => exigirJsonBusca(resp('Não encontrei a lista.')), RespostaInvalida)
})

Deno.test('fora do percentual (0%): nenhuma chamada', async () => {
  const chamados: string[] = []
  assertEquals(await buscarComReserva(cfg(0), 'p:x', async (m) => { chamados.push(m); return { r: resp(OK), s: {} } }), null)
  assertEquals(await buscarComReserva(null, 'p:x', async (m) => { chamados.push(m); return { r: resp(OK), s: {} } }), null)
  assertEquals(chamados, [])
})

Deno.test('luna responde: o mini não é chamado', async () => {
  const chamados: string[] = []
  const v = await buscarComReserva(cfg(100), 'p:x', async (m) => { chamados.push(m); return { r: resp(OK, m), s: { encontrado: true } } })
  assertEquals([v?.r.modelo, chamados], ['gpt-6-luna', ['gpt-6-luna']])
})

Deno.test('luna inválida, com erro ou sem tempo → mini, com o motivo', async () => {
  for (const falha of [() => Promise.reject(new RespostaInvalida('x')), () => Promise.reject(new Error('HTTP 500')), () => new Promise<never>(() => {})]) {
    const chamados: { m: string; motivo: string | null }[] = []
    const v = await buscarComReserva(cfg(100, 50), 'p:x', async (m, _s, motivo) => {
      chamados.push({ m, motivo })
      if (m === 'gpt-6-luna') return await falha()
      return { r: resp(OK, m), s: { encontrado: true } }
    })
    assertEquals(v?.r.modelo, 'gpt-5.4-mini')
    assertEquals(chamados[1].motivo?.startsWith('gpt-6-luna:'), true)
  }
})
