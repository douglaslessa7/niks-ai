// carregarEstante (etapa 4, 09/dez/2026): regra A + B + C lendo o banco (cliente falso).
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { carregarEstante } from '../_shared/motor/estante.ts'

const PRODUTO_DELA = '11111111-1111-4111-8111-111111111111'

/** Cliente falso: guarda as chamadas e devolve os dados por tabela (sem aplicar filtros). */
function falso(dados: Record<string, unknown[]>) {
  const chamadas: { tabela: string; metodo: string; args: unknown[] }[] = []
  const from = (tabela: string) => {
    const q: any = new Proxy({}, {
      get(_, metodo: string) {
        if (metodo === 'then') return (ok: (v: unknown) => void) => ok({ data: dados[tabela] ?? [], error: null })
        return (...args: unknown[]) => { chamadas.push({ tabela, metodo, args }); return q }
      },
    })
    return q
  }
  return { cliente: { from }, chamadas }
}

Deno.test('passo dela, marcado e scan dela entram (nessa ordem); catálogo sem marca e forte sem lista ficam de fora', async () => {
  const { cliente, chamadas } = falso({
    minha_rotina_passos: [{ colecao_item_id: PRODUTO_DELA, origem: 'usuaria', nome: 'Hidratante', ingrediente: 'Hidratante' }, { colecao_item_id: 'scan', origem: 'ideal', nome: 'Gel de Limpeza', ingrediente: 'Gel de limpeza' }],
    colecao_produtos: [
      { id: 'scan', nome: 'Gel de Limpeza Facial', marca: 'Marca', categoria: 'limpeza', origem: 'scan', marcado_em: null, product_scan_id: 's1' },
      { id: 'catalogo', nome: 'Hidratante Recomendado', marca: 'Marca', categoria: 'hidratante', origem: 'catalogo', marcado_em: null, product_scan_id: null },
      { id: 'forte', nome: 'Retinol 1% Serum', marca: 'Marca', categoria: 'serum', origem: 'scan', marcado_em: '2026-12-08T10:00:00Z', product_scan_id: 's2' },
      { id: PRODUTO_DELA, nome: 'Hydro Boost Water Gel', marca: 'Neutrogena', categoria: 'hidratante', origem: 'catalogo', marcado_em: null, product_scan_id: null },
    ],
    product_scans: [{ id: 's1', status: 'ok' }],
    produtos_ingredientes: [],
  })
  const forte: string[] = []
  const fichas = await carregarEstante(cliente, 'conta', [], () => {}, forte)
  assert(chamadas.some((c) => c.tabela === 'minha_rotina_passos' && c.metodo === 'not' && c.args[0] === 'colecao_item_id'))
  assert(chamadas.some((c) => c.tabela === 'colecao_produtos' && c.metodo === 'eq' && c.args[0] === 'status' && c.args[1] === 'tenho'))
  assert(chamadas.some((c) => c.tabela === 'product_scans' && c.metodo === 'eq' && c.args[0] === 'user_id' && c.args[1] === 'conta'))
  assertEquals(fichas.map((f) => [f.colecaoId, f.prioridade, !!f.soBasico]), [[PRODUTO_DELA, 0, false], ['scan', 2, true]])
  assertEquals(forte, ['forte'])
  // Estabilidade: em que tipo de passo cada um já está hoje.
  assertEquals(fichas.map((f) => f.emUso), [['hidratante'], ['limpeza']])
})

Deno.test('o produto que já está nas fotos do lote não se repete', async () => {
  const { cliente } = falso({
    minha_rotina_passos: [],
    colecao_produtos: [{ id: 'a', nome: 'Hydro Boost Water Gel', marca: 'Neutrogena', categoria: 'hidratante', origem: 'scan', marcado_em: '2026-12-08T10:00:00Z', product_scan_id: 's' }],
    product_scans: [],
  })
  const foto = { indice: 1, nome: 'Hydro Boost Water Gel', marca: 'Neutrogena' } as any
  const mesmo = (c: { nome: string | null }, f: { nome: string }) => c.nome === f.nome
  assertEquals((await carregarEstante(cliente, 'conta', [foto], () => {}, [], new Map(), mesmo)).length, 0)
  assertEquals((await carregarEstante(cliente, 'conta', [foto], () => {})).length, 1)
})
