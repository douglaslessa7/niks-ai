// foraDaColecao: o que o motor deixou de fora por segurança, por item da estante (09/dez/2026).
import { assertEquals } from 'jsr:@std/assert@1'
import { montarFicha, type Motivo, type ResultadoCasa } from './casa.ts'
import { FORTE_SEM_LISTA, foraDaColecao } from './lote.ts'

const ficha = (indice: number, colecaoId: string | null = null) => montarFicha({ indice, colecaoId, nome: `Produto ${indice}`, marca: 'Marca' })
const fora = (...x: [ReturnType<typeof ficha>, Motivo][]) => ({ passos: [], fora: x.map(([f, m]) => ({ ficha: f, motivo: m })) }) as unknown as ResultadoCasa

Deno.test('só cortes de segurança, com o nível do aviso', () => {
  const r = fora(
    [ficha(1001, 'estante-a'), { tipo: 'gravidez', texto: 'Evite na gravidez.' }],
    [ficha(1002, 'estante-b'), { tipo: 'sensivel', texto: 'Pode irritar.' }],
    [ficha(1003, 'estante-c'), { tipo: 'repetido', texto: 'Já tem um igual.' }],
  )
  assertEquals(foraDaColecao(r, () => null), [
    { colecao_item_id: 'estante-a', tipo: 'gravidez', texto: 'Evite na gravidez.', nivel: 'forte' },
    { colecao_item_id: 'estante-b', tipo: 'sensivel', texto: 'Pode irritar.', nivel: 'leve' },
  ])
})

Deno.test('foto do lote: o item da estante vem do mapa; sem item, fica de fora', () => {
  const r = fora([ficha(1), { tipo: 'reacao', texto: 'Reagiu antes.' }], [ficha(2), { tipo: 'reacao', texto: 'Reagiu.' }])
  assertEquals(foraDaColecao(r, (i) => (i === 1 ? 'da-foto' : null)).map((x) => [x.colecao_item_id, x.nivel]), [['da-foto', 'forte']])
})

Deno.test('ativo forte sem lista: aviso leve, sem repetir quem já tem motivo', () => {
  const r = fora([ficha(1001, 'a'), { tipo: 'gravidez', texto: 'Evite.' }])
  const out = foraDaColecao(r, () => null, ['a', 'b'])
  assertEquals(out.map((x) => [x.colecao_item_id, x.tipo, x.nivel]), [['a', 'gravidez', 'forte'], ['b', 'forte_sem_lista', 'leve']])
  assertEquals(out[1].texto, FORTE_SEM_LISTA.pt)
})

Deno.test('inglês: motivo traduzido e texto em inglês', () => {
  const r = fora([ficha(1001, 'a'), { tipo: 'gravidez', texto: 'Evite.' }])
  const out = foraDaColecao(r, () => null, ['b'], (t) => (t === 'Evite.' ? 'Avoid.' : null))
  assertEquals(out.map((x) => x.texto), ['Avoid.', FORTE_SEM_LISTA.en])
})
