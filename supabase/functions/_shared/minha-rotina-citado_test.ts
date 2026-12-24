// Produto citado que ela tem na estante (24/dez/2026).
// Textos de passo tirados das gravações reais do chat (17 a 24/dez), anonimizados: ids de
// passo, de item e de produto são fictícios; marcas e nomes são os de catálogo.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { gravarMudanca, produtoCitado, type PassoMinha } from './minha-rotina.ts'
import { applyProposal, validateProposal } from './protocol-write.ts'
import { confirmacaoAplicada } from './confirmacao-rotina.ts'

type Tabelas = Record<string, any[]>

// Supabase falso: `rpc` grava a chamada; `from` lê das tabelas (filtra por `eq`).
function falso(t: Tabelas, quebra = false) {
  const chamadas: { fn: string; args: any }[] = []
  const from = (tabela: string) => {
    if (quebra) throw new Error('sem rede')
    let rows = [...(t[tabela] ?? [])]
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      eq: (col: string, v: unknown) => { rows = rows.filter((r) => col === 'user_id' || tabela === 'users' || r[col] === v); return q },
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      then: (ok: any, err: any) => Promise.resolve({ data: rows, error: null }).then(ok, err),
    }
    return q
  }
  return { chamadas, from, rpc: (fn: string, args: any) => { chamadas.push({ fn, args }); return Promise.resolve({ data: { status: 'aplicada', barrados: [], sem_produto: [] }, error: null }) } }
}

function passo(id: number, rowId: string, name: string, ingredient: string, col?: string): PassoMinha {
  return {
    id, _rowId: rowId, name, ingredient, instruction: '',
    _colecao: col ?? null, _produto: col ? { colecao_item_id: col, produto_catalogo_id: null, product_scan_id: null } : null,
    _aviso: { nivel: 'nenhum', texto: null },
  }
}
const noite = () => [
  passo(1, 'p1', 'Gel de Limpeza', 'Gel de limpeza', 'col-limpeza'),
  passo(2, 'p2', 'Hidratante', 'Creme hidratante', 'col-hidratante'),
]
const manha = () => [passo(1, 'a1', 'Protetor Solar', 'Protetor solar FPS 50', 'col-fps')]

const estante = (extra: any[] = []) => [
  { id: 'col-limpeza', marca: 'Principia', nome: 'Gel de Limpeza GL-02', status: 'tenho', produto_id: null, product_scan_id: null },
  { id: 'col-hidratante', marca: 'Principia', nome: 'Creme Hidratante', status: 'tenho', produto_id: null, product_scan_id: null },
  { id: 'col-fps', marca: 'Principia', nome: 'Protetor Solar Facial PS-01', status: 'tenho', produto_id: null, product_scan_id: null },
  { id: 'col-ah2', marca: 'Principia', nome: 'Sérum AH-2', status: 'tenho', produto_id: null, product_scan_id: null },
  ...extra,
]

async function aplicar(proposta: Record<string, unknown>, t: Tabelas, antes = { rotina_am: manha(), rotina_pm: noite() }, quebra = false) {
  const v = validateProposal(proposta)
  assert(v.ok, `proposta inválida: ${!v.ok ? v.reason : ''}`)
  const res = applyProposal(antes as any, v.value)
  assert(res.ok, `applyProposal recusou: ${!res.ok ? res.reason : ''}`)
  const sb = falso(t, quebra)
  const r = await gravarMudanca(sb, 'u1', antes, res.next as any, v.value as any, false, 10)
  const passos = sb.chamadas[0].args.p_passos as any[]
  return { r, novos: passos.filter((p) => !p.id) }
}

Deno.test('passo NOVO que cita um produto da estante fica ligado a ele (antes entrava sem produto)', async () => {
  const { novos, r } = await aplicar(
    { action: 'add', period: 'pm', step_name: 'Sérum Ácido Suave', ingredient: 'Sérum de ácido hialurônico Principia AH-2' },
    { colecao_produtos: estante(), users: [{ pregnancy_status: 'not_pregnant', tipo_pele: 'mista' }] },
  )
  assertEquals(novos[0].colecao_item_id, 'col-ah2')
  assertEquals(novos[0].aviso_nivel, 'nenhum')
  assertEquals(r.semProdutoNovo, [])
  assertEquals(r.ligadosCitados, [{ nome: 'Sérum Ácido Suave', produto: 'Principia Sérum AH-2' }])
})

Deno.test('casamento: marca + o que distingue o produto; nome inteiro desempata; o resto não liga', () => {
  const e = [
    { id: 'gl01', marca: 'Principia', nome: 'GL-01 Gel de Limpeza' },
    { id: 'gl02', marca: 'Principia', nome: 'Gel de Limpeza GL-02' },
    { id: 'ps01', marca: 'Principia', nome: 'Protetor Solar Facial PS-01' },
    { id: 'tol-gel', marca: 'La Roche-Posay', nome: 'Toleriane Gel de Limpeza Suave' },
    { id: 'tol-creme', marca: 'La Roche-Posay', nome: 'Toleriane Creme de Limpeza' },
    { id: 'hb1', marca: 'Neutrogena', nome: 'Hydro Boost Water Gel' },
    { id: 'hb2', marca: 'Neutrogena', nome: 'Hydro Boost Water Gel Hidratante' },
    { id: 'simple', marca: 'SIMPLE', nome: 'Gel de Limpeza Suave' },
    { id: 'azelan', marca: 'Bayer', nome: 'Azelan 200 mg/g' },
    { id: 'althea', marca: 'Dr.Althea', nome: '345 Relief Cream' },
  ]
  const id = (t: string) => produtoCitado(t, e)?.id ?? null
  assertEquals(id('Gel de Limpeza Suave Gel de limpeza suave Principia GL-02'), 'gl02')       // código do produto
  assertEquals(id('Gel de limpeza suave La Roche-Posay Toleriane Gel de Limpeza Suave'), 'tol-gel') // nome inteiro desempata
  assertEquals(id('Gel de Limpeza Suave Gel de limpeza suave (Simple)'), 'simple')            // marca + nome inteiro
  assertEquals(id('Hidratante Calmante Hidratante calmante Dr. Althea 345 Relief Cream'), 'althea') // "Dr. Althea" = "Dr.Althea"
  assertEquals(id('Gel de limpeza Principia'), null)                    // só a marca, 3 itens dela
  assertEquals(id('Hidratante em gel com ácido hialurônico (Neutrogena Hydro Boost)'), null) // empate entre dois itens
  assertEquals(id('Creme de ácido azelaico 20% (Azelan)'), null)        // só o nome, sem a marca do item
  assertEquals(id('Gel de limpeza suave La Roche-Posay Effaclar'), null) // marca dela, produto que ela não tem
})

Deno.test('não liga: item que acabou ou que ela quer comprar, e item que já está noutro passo do período', async () => {
  const acabou = await aplicar(
    { action: 'add', period: 'pm', step_name: 'Sérum Ácido Suave', ingredient: 'Principia AH-2' },
    { colecao_produtos: estante().map((c) => (c.id === 'col-ah2' ? { ...c, status: 'acabou' } : c)), users: [{}] },
  )
  assertEquals(acabou.novos[0].colecao_item_id, null)
  assertEquals(acabou.r.semProdutoNovo, [{ nome: 'Sérum Ácido Suave' }])
  // O gel GL-02 já é o produto do passo 1 da noite (que fica): o passo novo não pega o mesmo.
  const repetido = await aplicar(
    { action: 'add', period: 'pm', step_name: 'Dupla Limpeza', ingredient: 'Gel de limpeza Principia GL-02' },
    { colecao_produtos: estante(), users: [{}] },
  )
  assertEquals(repetido.novos[0].colecao_item_id, null)
})

Deno.test('aviso: grava o mesmo do app; aviso FORTE (gestante + retinol) não liga e avisa', async () => {
  const cat = { id: 'prod-retinol', nome: 'Retinol 0.5% in Squalane', categoria: 'serum', ativos_principais: ['retinol'], seguro_gestante: false, tipos_pele: ['oleosa'] }
  const item = { id: 'col-retinol', marca: 'The Ordinary', nome: 'Retinol 0.5% in Squalane', status: 'tenho', produto_id: 'prod-retinol', product_scan_id: null }
  const proposta = { action: 'add', period: 'pm', step_name: 'Retinol em Squalane', ingredient: 'Sérum de retinol 0,5% em Squalane (The Ordinary)' }
  const gestante = await aplicar(proposta, { colecao_produtos: estante([item]), produtos: [cat], users: [{ pregnancy_status: 'pregnant', tipo_pele: 'oleosa' }] })
  assertEquals(gestante.novos[0].colecao_item_id, null)
  assertEquals(gestante.r.semProdutoNovo, [{ nome: 'Retinol em Squalane' }])
  // Fora da gestação, liga; o tipo de pele diferente do produto vira o aviso leve do app.
  const seca = await aplicar(proposta, { colecao_produtos: estante([item]), produtos: [cat], users: [{ pregnancy_status: 'not_pregnant', tipo_pele: 'seca' }] })
  assertEquals(seca.novos[0].colecao_item_id, 'col-retinol')
  assertEquals([seca.novos[0].aviso_nivel, seca.novos[0].aviso_texto], ['leve', 'Feito pra outro tipo de pele.'])
})

Deno.test('o item CITADO ganha do herdado quando os dois são da estante; herdado do catálogo fica', async () => {
  // Troca do gel GL-02 por um passo que cita o GL-01 (os dois na estante): fica o GL-01.
  const gl01 = { id: 'col-gl01', marca: 'Principia', nome: 'GL-01 Gel de Limpeza', status: 'tenho', produto_id: null, product_scan_id: null }
  const troca = await aplicar(
    { action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Gel de Limpeza Suave', ingredient: 'Gel de limpeza Principia GL-01' },
    { colecao_produtos: estante([gl01]), users: [{}] },
  )
  assertEquals(troca.novos[0].colecao_item_id, 'col-gl01')
  assertEquals(troca.r.ligadosCitados, [{ nome: 'Gel de Limpeza Suave', produto: 'Principia GL-01 Gel de Limpeza' }])
  // Herdado do catálogo: não troca pelo citado.
  const cat = { ...noite()[0], _colecao: null, _produto: { colecao_item_id: null, produto_catalogo_id: 'cat-gel', product_scan_id: null } }
  const doCatalogo = await aplicar(
    { action: 'replace', period: 'pm', target_id: 'p1', step_name: 'Gel de Limpeza Suave', ingredient: 'Gel de limpeza Principia GL-01' },
    { colecao_produtos: estante([gl01]), users: [{}] },
    { rotina_am: manha(), rotina_pm: [cat as PassoMinha, noite()[1]] },
  )
  assertEquals([doCatalogo.novos[0].produto_catalogo_id, doCatalogo.novos[0].colecao_item_id], ['cat-gel', null])
})

Deno.test('confirmação diz o produto que o servidor usou (texto aprovado em 24/dez)', () => {
  const l = [{ nome: 'Sérum Ácido Suave', produto: 'Principia Sérum AH-2' }]
  assertEquals(confirmacaoAplicada('pm', { passos_ligados_citados: l }), 'Atualizei sua rotina da noite. Usei o seu Principia Sérum AH-2 no passo "Sérum Ácido Suave".')
  assertEquals(confirmacaoAplicada('am', { passos_ligados_citados: l }, true), 'I updated your morning routine. I used your Principia Sérum AH-2 for the "Sérum Ácido Suave" step.')
  // A trava tirou o produto depois: vale só o aviso da trava.
  assert(!confirmacaoAplicada('pm', { passos_ligados_citados: l, passos_sem_produto: [{ nome: 'Sérum Ácido Suave' }] }).includes('Usei'))
})

Deno.test('o produto herdado fica quando o texto não cita outro item; a instrução não conta; erro de leitura não liga nada', async () => {
  // Troca do hidratante: herda o do passo que sai ("(Principia)" sozinho não cita item).
  const herda = await aplicar(
    { action: 'replace', period: 'pm', target_id: 'p2', step_name: 'Hidratante Leve', ingredient: 'Hidratante leve (Principia)' },
    { colecao_produtos: estante(), users: [{}] },
  )
  assertEquals(herda.novos[0].colecao_item_id, 'col-hidratante')
  assertEquals(herda.r.ligadosCitados, [])
  // "Depois use o AH-2 da Principia" está na instrução, não no passo: não liga.
  const instr = await aplicar(
    { action: 'add', period: 'pm', step_name: 'Tônico', ingredient: 'Tônico calmante', instruction: 'Depois use o Principia AH-2.' },
    { colecao_produtos: estante(), users: [{}] },
  )
  assertEquals(instr.novos[0].colecao_item_id, null)
  const quebrou = await aplicar(
    { action: 'add', period: 'pm', step_name: 'Sérum Ácido Suave', ingredient: 'Principia AH-2' },
    { colecao_produtos: estante() }, undefined, true,
  )
  assertEquals(quebrou.novos[0].colecao_item_id, null)
  assertEquals(quebrou.r.semProdutoNovo, [{ nome: 'Sérum Ácido Suave' }])
})
