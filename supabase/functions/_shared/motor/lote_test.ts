// foraDaColecao: o que o motor deixou de fora por segurança, por item da estante (09/dez/2026).
import { assertEquals } from 'jsr:@std/assert@1'
import { montarFicha, type Motivo, type ResultadoCasa } from './casa.ts'
import { FORTE_SEM_LISTA, foraDaColecao, resultadoDoLote } from './lote.ts'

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

// Nota real no lote (14/dez/2026): só para o que o motor aceitou.
Deno.test('nota da régua: aceito leva a nota; corte de segurança fica em 25 ou menos; remédio sem %', () => {
  const comNota = (indice: number, nota?: number | null) => { const f = ficha(indice); if (nota !== undefined) f.nota = nota; return f }
  const fs = [comNota(1, 85), comNota(2, 10), comNota(3, 70), comNota(4, 62), comNota(5, null), comNota(6), comNota(7)]
  const r = fora(
    [fs[0], { tipo: 'gravidez', texto: 'Evite na gravidez.' }],
    [fs[1], { tipo: 'gravidez', texto: 'Evite na gravidez.' }],
    [fs[2], { tipo: 'medicamento', texto: 'É um medicamento de receita.' }],
    [fs[6], { tipo: 'gravidez', texto: 'Evite na gravidez.' }],
  )
  const out = resultadoDoLote(r, fs, 7).produtos.map((p: any) => [p.veredito, p.compatibilidade])
  assertEquals(out, [['evitaria', 25], ['evitaria', 10], ['com_ressalva', null], ['com_ressalva', 62], ['pode_usar', null], ['pode_usar', 80], ['evitaria', 25]])
})

Deno.test('nota da régua: o veredito do aceito segue a faixa da régua (como no recálculo da estante)', () => {
  const fs = [5, 39, 40, 74, 75, 90].map((n, i) => { const f = ficha(i + 1); f.nota = n; return f })
  const out = resultadoDoLote(fora(), fs, 6).produtos.map((p: any) => p.veredito)
  assertEquals(out, ['evitaria', 'evitaria', 'com_ressalva', 'com_ressalva', 'pode_usar', 'pode_usar'])
})
