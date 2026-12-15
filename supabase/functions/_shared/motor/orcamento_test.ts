// Testes do orçamento na escolha do produto (15/dez/2026): entre os aprovados, o que cabe no
// orçamento primeiro, depois a ordem de antes (nota, dores); o preço não muda o tipo do passo.
// deno test --no-lock --config deno.json --allow-env _shared/motor/orcamento_test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { avisoOrcamento, excessoDoOrcamento, peloOrcamento, pelaRegua } from './produtos.ts'

const p = (id: string, categoria: string, faixa_preco: number | null) => ({ id, categoria, faixa_preco })
const ids = (l: { id: string }[]) => l.map((x) => x.id)

Deno.test('excesso: quantas faixas passa do orçamento', () => {
  assertEquals(excessoDoOrcamento({ faixa_preco: 2 }, 1), 1)
  assertEquals(excessoDoOrcamento({ faixa_preco: 1 }, 2), 0)
  assertEquals(excessoDoOrcamento({ faixa_preco: 3 }, null), 0)
  assertEquals(excessoDoOrcamento({ faixa_preco: null }, 1), 0) // sem faixa conta como 1
})

Deno.test('o que cabe vem antes, mesmo com nota menor; empate pela ordem de antes', () => {
  const notas = new Map([['caro', 100], ['barato', 84], ['barato2', 90]])
  const ordem = pelaRegua([p('caro', 'protetor_solar', 2), p('barato', 'protetor_solar', 1), p('barato2', 'protetor_solar', 1)], notas)
  assertEquals(ids(peloOrcamento(ordem, 1)), ['barato2', 'barato', 'caro'])
})

Deno.test('o preço não muda o tipo de produto do passo', () => {
  const ordem = [p('serum_caro', 'serum', 2), p('creme_local', 'tratamento_local', 1), p('serum_barato', 'serum', 1)]
  assertEquals(ids(peloOrcamento(ordem, 1)), ['serum_barato', 'serum_caro', 'creme_local'])
  // Nenhum sérum cabe: segue o sérum acima do orçamento, não o creme mais barato.
  assertEquals(ids(peloOrcamento([p('serum_caro', 'serum', 2), p('creme_local', 'tratamento_local', 1)], 1)), ['serum_caro', 'creme_local'])
})

Deno.test('nenhum cabe: o que passa menos do orçamento', () => {
  assertEquals(ids(peloOrcamento([p('f3', 'serum', 3), p('f2', 'serum', 2)], 1)), ['f2', 'f3'])
})

Deno.test('sem orçamento ou orçamento 3: a lista como veio', () => {
  const ordem = [p('a', 'serum', 3), p('b', 'serum', 1)]
  assertEquals(ids(peloOrcamento(ordem, null)), ['a', 'b'])
  assertEquals(ids(peloOrcamento(ordem, 3)), ['a', 'b'])
})

Deno.test('aviso de orçamento em pt e en', () => {
  assertEquals(avisoOrcamento('Protetor Solar').startsWith('Não achamos um produto para "Protetor Solar"'), true)
  assertEquals(avisoOrcamento('Sunscreen', 'en').includes('Sunscreen'), true)
})
