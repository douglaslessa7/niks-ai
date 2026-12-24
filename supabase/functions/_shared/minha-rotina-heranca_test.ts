// Herança do produto na troca de passo pelo chat (24/dez/2026).
// Casos tirados de uma conta real (22/dez), anonimizados: ids de passo e de produto são
// fictícios; marcas e nomes de passo são os de catálogo. O caminho é o de produção:
// validateProposal → applyProposal → gravarMudanca (com um supabase falso no lugar da RPC).
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { gravarMudanca, type PassoMinha } from './minha-rotina.ts'
import { applyProposal, validateProposal } from './protocol-write.ts'
import { confirmacaoAplicada } from './confirmacao-rotina.ts'

function falso(resposta: unknown = { status: 'aplicada', barrados: [], sem_produto: [] }) {
  const chamadas: { fn: string; args: any }[] = []
  return { chamadas, rpc: (fn: string, args: any) => { chamadas.push({ fn, args }); return Promise.resolve({ data: resposta, error: null }) } }
}

// Passo como `lerMinhaRotina` devolve: com `_produto` (qualquer origem), `_marca` e `_aviso`.
function passo(id: number, rowId: string, name: string, ingredient: string, prod?: { col?: string; cat?: string; scan?: string; marca?: string; aviso?: string }): PassoMinha {
  const ref = prod ? { colecao_item_id: prod.col ?? null, produto_catalogo_id: prod.cat ?? null, product_scan_id: prod.scan ?? null } : null
  return {
    id, _rowId: rowId, name, ingredient: prod?.marca ? `${ingredient} · produto: ${prod.marca}` : ingredient, instruction: '',
    _colecao: prod?.col ?? null, _produto: ref, _marca: prod?.marca ?? null,
    _aviso: { nivel: prod?.aviso ? 'leve' : 'nenhum', texto: prod?.aviso ?? null },
  }
}

// Rotina da noite antes (como a da conta real às 21:45, com produtos ligados).
const noite = () => [
  passo(1, 'p1', 'Gel de Limpeza', 'Gel de limpeza', { scan: 'scan-limpeza', marca: 'La Roche-Posay' }),
  passo(2, 'p2', 'Retinol em Squalane', 'Sérum de retinol 0,5% em Squalane', { col: 'col-retinol', marca: 'The Ordinary', aviso: 'Use 3x por semana.' }),
  passo(3, 'p3', 'Hidratante com Ceramidas', 'Creme hidratante com ceramidas', { cat: 'cat-ceramidas', marca: 'Illiyoon' }),
]
const manha = () => [
  passo(1, 'a1', 'Gel de Limpeza', 'Gel de limpeza', { col: 'col-limpeza-am', marca: 'La Roche-Posay' }),
  passo(2, 'a2', 'Protetor Solar', 'Protetor solar FPS 50', { col: 'col-fps', marca: 'Some By Mi' }),
]

async function aplicar(proposta: Record<string, unknown>, antes = { rotina_am: manha(), rotina_pm: noite() }, resposta?: unknown) {
  const v = validateProposal(proposta)
  assert(v.ok, `proposta inválida: ${!v.ok ? v.reason : ''}`)
  const res = applyProposal(antes as any, v.value)
  assert(res.ok, `applyProposal recusou: ${!res.ok ? res.reason : ''}`)
  const sb = falso(resposta)
  const r = await gravarMudanca(sb, 'u1', antes, res.next as any, v.value as any, false, 10)
  const passos = sb.chamadas[0].args.p_passos as any[]
  const per = (v.value as any).period
  return { r, passos, doPeriodo: passos.filter((p) => p.periodo === per), doOutro: passos.filter((p) => p.periodo !== per), novos: passos.filter((p) => p.periodo === per && !p.id) }
}

Deno.test('troca de UM passo do mesmo tipo herda o produto e o aviso (antes nascia sem produto)', async () => {
  const { novos, r } = await aplicar({ action: 'replace', period: 'pm', target_id: 'p2', step_name: 'Sérum de Retinol', ingredient: 'Sérum de retinol 0,5% (The Ordinary)' })
  assertEquals(novos.length, 1)
  assertEquals(novos[0].colecao_item_id, 'col-retinol')
  assertEquals(novos[0].aviso_nivel, 'leve')
  assertEquals(novos[0].aviso_texto, 'Use 3x por semana.')
  assertEquals(r.semProdutoNovo, [])
})

Deno.test('troca do mesmo tipo herda também produto do CATÁLOGO e ESCANEADO (antes só da estante)', async () => {
  const cat = await aplicar({ action: 'replace', period: 'pm', target_id: 'p3', step_name: 'Hidratante Leve', ingredient: 'Hidratante leve com ceramidas' })
  assertEquals([cat.novos[0].produto_catalogo_id, cat.novos[0].colecao_item_id, cat.novos[0].product_scan_id], ['cat-ceramidas', null, null])
  const scan = await aplicar({ action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Gel de Limpeza Suave', ingredient: 'Gel de limpeza suave' })
  assertEquals([scan.novos[0].product_scan_id, scan.novos[0].colecao_item_id], ['scan-limpeza', null])
})

Deno.test('troca do mesmo tipo citando OUTRA marca não herda (não liga o produto errado) e avisa', async () => {
  const { novos, r } = await aplicar({ action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Gel de Limpeza', ingredient: 'Gel de limpeza Effaclar Concentrado (Bioderma)' })
  assertEquals([novos[0].colecao_item_id, novos[0].produto_catalogo_id, novos[0].product_scan_id], [null, null, null])
  assertEquals(novos[0].aviso_nivel, 'nenhum')
  assertEquals(r.semProdutoNovo, [{ nome: 'Gel de Limpeza' }])
})

Deno.test('mesma marca escrita diferente, marca fora do parêntese, ou nome do produto no parêntese: herda', async () => {
  const comNome = (marca: string, nome: string) => ({
    rotina_am: manha(),
    rotina_pm: [passo(1, 'p1', 'Bálsamo de Limpeza', 'Bálsamo de limpeza', { col: 'col-balsamo', marca }), ...noite().slice(1)]
      .map((p) => p._rowId === 'p1' ? { ...p, _produtoNome: nome } : p),
  })
  const pontuacao = await aplicar({ action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Bálsamo de Limpeza', ingredient: 'Bálsamo de limpeza Pore Refresh (Dr. Althea)' }, comNome('Dr.Althea', 'Pore Refresh Cleansing Balm'))
  assertEquals(pontuacao.novos[0].colecao_item_id, 'col-balsamo')
  const fora = await aplicar({ action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Bálsamo de Limpeza', ingredient: 'Bálsamo Dr. Althea de limpeza (óleo de jojoba)' }, comNome('Dr.Althea', 'X'))
  assertEquals(fora.novos[0].colecao_item_id, 'col-balsamo')
  const nome = await aplicar({ action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Bálsamo de Limpeza', ingredient: 'Bálsamo de limpeza (Pore Refresh)' }, comNome('Dr.Althea', 'Pore Refresh Cleansing Balm'))
  assertEquals(nome.novos[0].colecao_item_id, 'col-balsamo')
})

Deno.test('troca por passo de TIPO DIFERENTE não herda e avisa', async () => {
  const { novos, r } = await aplicar({ action: 'replace', period: 'pm', target_id: 'p2', step_name: 'Sérum de Centella', ingredient: 'Sérum de centella asiática (SKIN1004)' })
  assertEquals(novos[0].colecao_item_id, null)
  assertEquals(r.semProdutoNovo, [{ nome: 'Sérum de Centella' }])
})

Deno.test('passo NOVO (add) entra sem produto, como antes, e agora a confirmação avisa', async () => {
  const { novos, doPeriodo, r } = await aplicar({ action: 'add', period: 'pm', step_name: 'Bálsamo de Limpeza', ingredient: 'Bálsamo de limpeza Pore Refresh (Dr. Althea)' })
  assertEquals(novos.length, 1)
  assertEquals([novos[0].colecao_item_id, novos[0].produto_catalogo_id, novos[0].product_scan_id], [null, null, null])
  // Os três passos que ficam vão só por id (o banco não toca no produto deles).
  assertEquals(doPeriodo.filter((p) => p.id).map((p) => Object.keys(p).sort().join(',')), ['id,periodo', 'id,periodo', 'id,periodo'])
  assertEquals(r.semProdutoNovo, [{ nome: 'Bálsamo de Limpeza' }])
})

Deno.test('REMOÇÃO: nada é criado, nada herda, nada a avisar', async () => {
  const { novos, doPeriodo, r } = await aplicar({ action: 'remove', period: 'pm', target_id: 'p2', step_name: 'Retinol em Squalane', ingredient: 'Sérum de retinol 0,5% em Squalane' })
  assertEquals(novos.length, 0)
  assertEquals(doPeriodo, [{ id: 'p1', periodo: 'pm' }, { id: 'p3', periodo: 'pm' }])
  assertEquals(r.semProdutoNovo, [])
})

Deno.test('troca do PERÍODO: cada novo herda do equivalente que sai; outra marca e tipo novo ficam sem produto', async () => {
  const { novos, doOutro, r } = await aplicar({
    action: 'replace_period', period: 'am', steps: [
      { step_name: 'Gel de Limpeza', ingredient: 'Gel de limpeza Effaclar (La Roche-Posay)' },
      { step_name: 'Niacinamida + Zinco', ingredient: 'Sérum de niacinamida 10% + zinco 1% (The Ordinary)' },
      { step_name: 'Protetor Solar FPS 50', ingredient: 'Protetor solar FPS 50 (Bioré)' },
    ],
  })
  const porNome = Object.fromEntries(novos.map((p) => [p.nome, p.colecao_item_id]))
  assertEquals(porNome['Gel de Limpeza'], 'col-limpeza-am') // mesma marca citada
  assertEquals(porNome['Niacinamida + Zinco'], null) // tipo que não existia
  assertEquals(porNome['Protetor Solar FPS 50'], null) // outra marca citada
  assertEquals(r.semProdutoNovo?.map((x) => x.nome).sort(), ['Niacinamida + Zinco', 'Protetor Solar FPS 50'])
  // O outro período vai intacto, só por id.
  assertEquals(doOutro, [{ id: 'p1', periodo: 'pm' }, { id: 'p2', periodo: 'pm' }, { id: 'p3', periodo: 'pm' }])
})

Deno.test('um produto não é herdado por dois passos', async () => {
  const antes = { rotina_am: [passo(1, 'a1', 'Gel de Limpeza', 'Gel de limpeza', { col: 'col-l' }), passo(2, 'a2', 'Protetor Solar', 'Protetor solar', { col: 'col-fps' })], rotina_pm: noite() }
  const { novos } = await aplicar({
    action: 'replace_period', period: 'am', steps: [
      { step_name: 'Gel de Limpeza', ingredient: 'Gel de limpeza' },
      { step_name: 'Espuma de Limpeza', ingredient: 'Espuma de limpeza' },
      { step_name: 'Protetor Solar', ingredient: 'Protetor solar' },
    ],
  }, antes).catch(() => ({ novos: [] as any[] }))
  const ids = novos.map((p) => p.colecao_item_id).filter(Boolean)
  assertEquals(new Set(ids).size, ids.length)
})

Deno.test('passo herdado que a trava barra não entra no aviso de "sem produto" novo', async () => {
  const { r } = await aplicar(
    { action: 'replace', period: 'pm', target_id: 'p2', step_name: 'Sérum de Centella', ingredient: 'Sérum de centella' },
    undefined,
    { status: 'aplicada', barrados: [{ periodo: 'pm', nome: 'Sérum de Centella' }], sem_produto: [] },
  )
  assertEquals(r.barrados, [{ nome: 'Sérum de Centella' }])
  assertEquals(r.semProdutoNovo, [])
})

Deno.test('rotina igual (nada mudou): sem aviso', async () => {
  const { r } = await aplicar({ action: 'add', period: 'pm', step_name: 'Sérum de Centella', ingredient: 'Sérum de centella' }, undefined, { status: 'igual' })
  assertEquals(r.semProdutoNovo, [])
})

Deno.test('confirmação: avisa o passo novo sem produto (singular, plural, inglês) e não repete o que a trava tirou', () => {
  assertEquals(confirmacaoAplicada('pm', { passos_sem_produto_novo: [{ nome: 'Bálsamo de Limpeza' }] }),
    'Atualizei sua rotina da noite. O passo "Bálsamo de Limpeza" ainda está sem produto. Para escolher um da sua estante, toque no passo e em "Escolher".')
  assertEquals(confirmacaoAplicada('am', { passos_sem_produto_novo: [{ nome: 'A' }, { nome: 'B' }] }),
    'Atualizei sua rotina da manhã. Os passos "A" e "B" ainda estão sem produto. Para escolher um da sua estante, toque em cada passo e em "Escolher".')
  assertEquals(confirmacaoAplicada('pm', { passos_sem_produto_novo: [{ nome: 'A' }] }, true),
    `I updated your evening routine. The step "A" doesn't have a product yet. To pick one from your shelf, tap the step and then "Choose".`)
  const ambos = confirmacaoAplicada('pm', { passos_sem_produto: [{ nome: 'Retinol' }], passos_sem_produto_novo: [{ nome: 'Retinol' }] })
  assert(ambos.includes('por segurança') && !ambos.includes('ainda está sem produto'))
  // Sem nada a avisar, continua a confirmação de sempre.
  assertEquals(confirmacaoAplicada('am', { passos_sem_produto_novo: [] }), 'Pronto, sua rotina da manhã foi atualizada ✓')
})
