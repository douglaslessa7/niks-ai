import { assert, assertEquals } from 'jsr:@std/assert@1'
import { gravarMudanca, type PassoMinha } from './minha-rotina.ts'

// Supabase falso: guarda a chamada da RPC e devolve a resposta dada.
function falso(resposta: unknown) {
  const chamadas: { fn: string; args: any }[] = []
  return {
    chamadas,
    rpc: (fn: string, args: any) => { chamadas.push({ fn, args }); return Promise.resolve({ data: resposta, error: null }) },
  }
}
const passo = (id: number, name: string, rowId: string, extra: Partial<PassoMinha> = {}): PassoMinha =>
  ({ id, name, ingredient: name, instruction: '', _rowId: rowId, ...extra })

const antes = {
  rotina_am: [passo(1, 'Limpeza', 'a1'), passo(2, 'Protetor Solar', 'a2')],
  rotina_pm: [passo(1, 'Limpeza', 'p1'), passo(2, 'Hidratante', 'p2')],
}
const depois = {
  rotina_am: antes.rotina_am,
  rotina_pm: [antes.rotina_pm[0], { id: 2, name: 'Sérum de Retinol', ingredient: 'Retinol 0,3%', instruction: 'À noite.' }, antes.rotina_pm[1]],
}
const mudanca = { period: 'pm' as const, action: 'add', ingredient: 'Retinol 0,3%' }

Deno.test('chat: grava pela aplicar_rotina com a revisão como base e o outro período intacto', async () => {
  const sb = falso({ status: 'aplicada', barrados: [], sem_produto: [] })
  const r = await gravarMudanca(sb, 'u1', antes, depois, mudanca, false, 7)
  assertEquals(sb.chamadas.length, 1)
  const { fn, args } = sb.chamadas[0]
  assertEquals(fn, 'aplicar_rotina')
  assertEquals(args.p_origem, 'chat')
  assertEquals(args.p_base_revisao, 7)
  assertEquals(args.p_se_mudou, 'recusar')
  assertEquals(args.p_passos.slice(0, 2), [{ id: 'a1', periodo: 'am' }, { id: 'a2', periodo: 'am' }])
  assertEquals(args.p_passos.slice(2).map((x: any) => x.id ?? x.nome), ['p1', 'Sérum de Retinol', 'p2'])
  assertEquals(args.p_passos[3].origem, 'chat')
  assertEquals(r.status, 'aplicada')
  assertEquals(r.pedidos.map((p) => p.nome), ['Limpeza', 'Sérum de Retinol', 'Hidratante'])
})

Deno.test('chat: passo barrado pela trava volta separado dos gravados', async () => {
  const sb = falso({ status: 'aplicada', barrados: [{ periodo: 'pm', nome: 'Sérum de Retinol' }], sem_produto: [] })
  const r = await gravarMudanca(sb, 'u1', antes, depois, mudanca, false, 7)
  assertEquals(r.barrados, [{ nome: 'Sérum de Retinol' }])
  assertEquals(r.gravados.map((p) => p.nome), ['Limpeza', 'Hidratante'])
})

Deno.test('chat: rotina mudou no meio → conflito, nada gravado', async () => {
  const sb = falso({ status: 'conflito', revisao: 8 })
  const r = await gravarMudanca(sb, 'u1', antes, depois, mudanca, false, 7)
  assertEquals(r.status, 'conflito')
  assert(r.gravados.length === 0 && r.barrados.length === 0)
})

Deno.test('chat: troca do período herda o produto do passo equivalente', async () => {
  const comProduto = { ...antes, rotina_pm: [passo(1, 'Limpeza', 'p1', { _colecao: 'item1', _aviso: { nivel: 'leve', texto: 'x' } }), passo(2, 'Hidratante', 'p2')] }
  const novo = { rotina_am: antes.rotina_am, rotina_pm: [{ id: 1, name: 'Limpeza', ingredient: 'Gel', instruction: '' }] }
  const sb = falso({ status: 'aplicada', barrados: [], sem_produto: [] })
  await gravarMudanca(sb, 'u1', comProduto, novo, { period: 'pm', action: 'replace_period', ingredient: '' }, false, 3)
  const item = sb.chamadas[0].args.p_passos.find((x: any) => x.periodo === 'pm')
  assertEquals(item.colecao_item_id, 'item1')
  assertEquals(item.aviso_nivel, 'leve')
})
