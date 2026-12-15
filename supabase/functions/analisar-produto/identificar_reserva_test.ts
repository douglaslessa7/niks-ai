import { assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1'
import { identificarReserva, lerIdentOpenAI } from './identificar_reserva.ts'
import { RespostaInvalida } from '../_shared/modelo-novo.ts'

const cfg = (percentual: number, timeoutMs = 200) => ({ modelo: 'gpt-6-luna', percentual, timeoutMs })
const ident = (marca: string, nome: string) => ({ marca, nome, tem_lista: false, ms: 1 })

Deno.test('fora do percentual (0%) ou sem config: o mini direto (15/dez/2026; antes null)', async () => {
  const chamados: { m: string; motivo: string | null }[] = []
  const r = await identificarReserva(cfg(0), 'u:1', async (m, _s, motivo) => { chamados.push({ m, motivo }); return ident('A', 'B') })
  assertEquals(r?.marca, 'A')
  assertEquals(chamados, [{ m: 'gpt-5.4-mini', motivo: 'luna fora do percentual' }])
  chamados.length = 0
  const r2 = await identificarReserva(null, 'u:1', async (m, _s, motivo) => { chamados.push({ m, motivo }); return ident('C', 'D') })
  assertEquals(r2?.nome, 'D')
  assertEquals(chamados, [{ m: 'gpt-5.4-mini', motivo: 'sem config do luna' }])
  // O mini também falhou → null (o scan segue sem lista).
  assertEquals(await identificarReserva(null, 'u:1', async () => { throw new Error('fora do ar') }), null)
})

Deno.test('sorteada: o luna identifica e o mini não é chamado', async () => {
  const chamados: string[] = []
  const r = await identificarReserva(cfg(100), 'u:1', async (m) => { chamados.push(m); return ident('CeraVe', 'Loção Hidratante') })
  assertEquals(r?.marca, 'CeraVe')
  assertEquals(chamados, ['gpt-6-luna'])
})

Deno.test('luna com resposta inválida ou erro → gpt-5.4-mini, com o motivo e o tempo que sobra', async () => {
  for (const falha of [
    () => Promise.reject(new RespostaInvalida('sem marca/nome')),
    () => Promise.reject(new Error('HTTP 500')),
  ]) {
    const chamados: { m: string; motivo: string | null }[] = []
    const r = await identificarReserva(cfg(100, 8000), 'u:1', async (m, _s, motivo) => {
      chamados.push({ m, motivo })
      if (m === 'gpt-6-luna') return await falha()
      return ident('Principia', 'Sérum NC-10')
    })
    assertEquals(r?.nome, 'Sérum NC-10')
    assertEquals(chamados.map((c) => c.m), ['gpt-6-luna', 'gpt-5.4-mini'])
    assertEquals(chamados[1].motivo?.startsWith('gpt-6-luna:'), true)
  }
})

Deno.test('tempo-limite: luna estoura os 8 s da tabela → o mini não é chamado (scan segue sem identificar)', async () => {
  const chamados: string[] = []
  const r = await identificarReserva(cfg(100, 50), 'u:1', async (m) => {
    chamados.push(m)
    return await new Promise<never>(() => {})
  })
  assertEquals(r, null)
  assertEquals(chamados, ['gpt-6-luna'])
})

Deno.test('luna e mini falham → null (o scan segue sem lista, como antes)', async () => {
  const r = await identificarReserva(cfg(100), 'u:1', async () => { throw new Error('fora do ar') })
  assertEquals(r, null)
})

Deno.test('leitura da resposta: marca e nome; vazio vira null; fora do formato é inválida', () => {
  assertEquals(lerIdentOpenAI('{"marca":"Avène","nome":"Cleanance Gel","tem_lista_ingredientes":true}', 5), { marca: 'Avène', nome: 'Cleanance Gel', tem_lista: true, ms: 5 })
  assertEquals(lerIdentOpenAI('{"marca":" ","nome":null,"tem_lista_ingredientes":false}', 5).marca, null)
  assertThrows(() => lerIdentOpenAI('não sei', 5), RespostaInvalida)
  assertThrows(() => lerIdentOpenAI('{"produto":"x"}', 5), RespostaInvalida)
})
