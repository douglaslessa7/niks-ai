// fichasDaEstante: produto que ELA pôs num passo dela conta como marcado (09/dez/2026).
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { fichasDaEstante } from './v2.ts'

const PRODUTO_DELA = '11111111-1111-4111-8111-111111111111'

/** Cliente falso: guarda as chamadas e devolve os dados por tabela. */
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

Deno.test('produto num passo dela entra como marcado; o ativo forte sem lista sai e é anotado', async () => {
  const { cliente, chamadas } = falso({
    minha_rotina_passos: [{ colecao_item_id: PRODUTO_DELA }, { colecao_item_id: PRODUTO_DELA }],
    colecao_produtos: [
      { id: PRODUTO_DELA, nome: 'Hydro Boost Water Gel', marca: 'Neutrogena', categoria: 'hidratante' },
      { id: 'forte', nome: 'Retinol 1% Serum', marca: 'Marca', categoria: 'serum' },
    ],
    produtos_ingredientes: [],
  })
  const forte: string[] = []
  const fichas = await fichasDaEstante(cliente, 'conta', [], () => {}, forte)
  const passos = chamadas.filter((c) => c.tabela === 'minha_rotina_passos')
  assert(passos.some((c) => c.metodo === 'in' && JSON.stringify(c.args) === JSON.stringify(['origem', ['usuaria', 'chat', 'scan_avulso']])))
  const ou = chamadas.find((c) => c.tabela === 'colecao_produtos' && c.metodo === 'or')
  assertEquals(ou?.args[0], `marcado_em.not.is.null,id.in.(${PRODUTO_DELA})`)
  assert(chamadas.some((c) => c.tabela === 'colecao_produtos' && c.metodo === 'eq' && c.args[0] === 'status' && c.args[1] === 'tenho'))
  assertEquals(fichas.map((f) => f.colecaoId), [PRODUTO_DELA])
  assertEquals(forte, ['forte'])
})

Deno.test('sem passo dela com produto: só os marcados', async () => {
  const { cliente, chamadas } = falso({ minha_rotina_passos: [], colecao_produtos: [] })
  await fichasDaEstante(cliente, 'conta', [], () => {})
  assertEquals(chamadas.find((c) => c.tabela === 'colecao_produtos' && c.metodo === 'or')?.args[0], 'marcado_em.not.is.null')
})
