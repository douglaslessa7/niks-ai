// Testes da estabilidade dos produtos e do perfil incompleto — reproduzem o caso de suporte
// (30/nov/2026). Rodar: cd supabase/functions && deno test --no-lock --config deno.json _shared/motor/
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { escolherProdutos, listaDoCatalogo, type FiltrosPele, type ProdutoCatalogo } from './produtos.ts'
import { manterEstaveis, registroDaTroca, type PassoRecomendado } from './estabilidade.ts'
import { perfilIncompleto, perfilMotor } from './perfil.ts'
import { montarPlano } from './plano.ts'
import type { Passo } from './conferencia.ts'

let n = 0
const prod = (categoria: string, ativos: string[], extra: Partial<ProdutoCatalogo> = {}): ProdutoCatalogo => ({
  id: `p${++n}`, marca: 'M', nome: `P${n}`, categoria, ativos_principais: ativos, tipos_pele: ['oleosa', 'mista'],
  concerns: [], alergenos: [], intensidade: 'moderado', indicado_pele_sensivel: true, seguro_gestante: true,
  faixa_preco: 1, ...extra,
})
const passo = (name: string, ingredient: string): Passo => ({ name, ingredient })
const filtros = (f: Partial<FiltrosPele> = {}): FiltrosPele => ({
  tipoPele: 'mista', gravida: false, sensivel: false, alergenosCortados: [], alergiaAtivos: [],
  proibidos: [], fortesPermitidos: ['retinoide', 'azelaico'], orcamento: null, concernsCodigos: [], ...f,
})

const limpezaA = prod('limpeza', ['glicerina'], { nome: 'Limpeza A' })
const limpezaB = prod('limpeza', ['ceramidas'], { nome: 'Limpeza B' })
const hidrA = prod('hidratante', ['ceramidas'], { nome: 'Hidratante A' })
const hidrB = prod('hidratante', ['pantenol'], { nome: 'Hidratante B' })
const retinol = prod('tratamento_noturno', ['retinol'], { nome: 'Retinol', seguro_gestante: false })
const azelaico = prod('serum', ['acido_azelaico'], { nome: 'Azelaico' })
const catalogo = [limpezaA, limpezaB, hidrA, hidrB, retinol, azelaico]
const porId = new Map(catalogo.map((p) => [p.id, p]))

const rotina = (pm: 'retinoide' | 'azelaico') => [
  { passo: passo('Gel de Limpeza Suave', 'Gel de limpeza'), periodo: 'am' as const, ativo: null },
  { passo: passo('Hidratante Leve', 'Hidratante leve'), periodo: 'am' as const, ativo: null },
  { passo: passo('Gel de Limpeza Suave', 'Gel de limpeza'), periodo: 'pm' as const, ativo: null },
  { passo: passo(pm === 'retinoide' ? 'Sérum de Retinol' : 'Sérum de Ácido Azelaico', 'x'), periodo: 'pm' as const, ativo: pm },
  { passo: passo('Hidratante Leve', 'Hidratante leve'), periodo: 'pm' as const, ativo: null },
]
const rec = (escolhas: ReturnType<typeof escolherProdutos>['escolhas']): PassoRecomendado[] =>
  escolhas.map((e) => ({ passo: e.passo.name, produtos: [e.principal, ...e.alternativas].filter(Boolean).map((p, i) => ({ produto_id: p!.id, principal: i === 0 })) }))

Deno.test('perfil incompleto (sem gravidez e sem queixas) conta como gestante', () => {
  assert(perfilIncompleto({ pregnancy_status: null, concerns: [] }))
  assert(!perfilIncompleto({ pregnancy_status: 'none', concerns: [] }))
  // 14/dez/2026: com queixas e sem gravidez também é incompleto (regra do banco, migration 20261231310000).
  assert(perfilIncompleto({ pregnancy_status: null, concerns: ['Acne/espinhas'] }))
  assert(perfilIncompleto({ pregnancy_status: '', concerns: ['Rugas'] }))
  assert(perfilMotor({}, { pregnancy_status: null, concerns: [] }).gravida)
})

Deno.test('caso de 30/nov às 02:31: perfil vazio + rugas no scan NÃO gera retinoide', () => {
  const scan = { envelhecimento: { present: true, lines_type: 'linhas_dinamicas', firmness_loss: 'moderada' }, skin_type_detected: 'mista' }
  const vazio = { pregnancy_status: null, concerns: [] }
  const plano = montarPlano(perfilMotor(scan, vazio), { temProduto: () => true })
  assert(!plano.ativos.some((a) => a.ativo === 'retinoide'), JSON.stringify(plano.ativos))
  // Com o perfil completo e sem gravidez, o retinoide para rugas continua possível.
  const completo = montarPlano(perfilMotor(scan, { pregnancy_status: 'none', concerns: ['Rugas'] }), { temProduto: () => true })
  assert(completo.ativos.some((a) => a.ativo === 'retinoide'))
})

Deno.test('mesma rotina gerada de novo: os produtos de antes ficam (nada muda para ela)', () => {
  const f = filtros()
  const antes = escolherProdutos(rotina('azelaico'), catalogo, [], f)
  // Catálogo agora ordenaria outro produto primeiro (ex.: entrou um mais bem ranqueado).
  const catalogoNovo = [limpezaB, limpezaA, hidrB, hidrA, retinol, azelaico]
  const agora = escolherProdutos(rotina('azelaico'), catalogoNovo, [], f)
  assertEquals(agora.escolhas[0].principal?.id, limpezaB.id) // sem a regra, trocaria
  const mud = manterEstaveis(agora.escolhas, rec(antes.escolhas), (e) => listaDoCatalogo(e.passo, e.ativo, catalogoNovo, f), porId)
  assertEquals(mud, [])
  assertEquals(agora.escolhas.map((e) => e.principal?.id), antes.escolhas.map((e) => e.principal?.id))
  assertEquals(registroDaTroca(mud, 'perfil'), null)
})

Deno.test('caso de 30/nov às 03:00: o ativo mudou → só o passo de tratamento troca, com o motivo', () => {
  const f = filtros()
  const antes = escolherProdutos(rotina('retinoide'), catalogo, [], f)
  const agora = escolherProdutos(rotina('azelaico'), [limpezaB, limpezaA, hidrB, hidrA, retinol, azelaico], [], f)
  const mud = manterEstaveis(agora.escolhas, rec(antes.escolhas), (e) => listaDoCatalogo(e.passo, e.ativo, catalogo, f), porId)
  assertEquals(mud.length, 1, JSON.stringify(mud))
  assertEquals(mud[0].motivo, 'ativo_mudou')
  assertEquals(mud[0].antes?.id, retinol.id)
  assertEquals(mud[0].depois?.id, azelaico.id)
  // Limpeza e hidratante continuam os mesmos de antes.
  assertEquals(agora.escolhas.find((e) => e.passo.name === 'Gel de Limpeza Suave')?.principal?.id, limpezaA.id)
  assertEquals(agora.escolhas.find((e) => e.passo.name === 'Hidratante Leve')?.principal?.id, hidrA.id)
  const t = registroDaTroca(mud, 'novo_scan')!
  assertEquals(t.gatilho, 'novo_scan')
})

Deno.test('produto de antes que não serve mais para o perfil troca, com motivo nao_serve_mais', () => {
  const antes = escolherProdutos(rotina('azelaico'), catalogo, [], filtros())
  // Agora ela marcou pele sensível e o Hidratante A não é para pele sensível.
  const hidrASens = { ...hidrA, indicado_pele_sensivel: false }
  const cat = [limpezaA, limpezaB, hidrASens, hidrB, retinol, azelaico]
  const f = filtros({ sensivel: true })
  const agora = escolherProdutos(rotina('azelaico'), cat, [], f)
  const mud = manterEstaveis(agora.escolhas, rec(antes.escolhas), (e) => listaDoCatalogo(e.passo, e.ativo, cat, f), new Map(cat.map((p) => [p.id, p])))
  const h = mud.find((m) => m.passo === 'Hidratante Leve')
  assertEquals(h?.motivo, 'nao_serve_mais', JSON.stringify(mud))
  assertEquals(h?.depois?.id, hidrB.id)
})

// Modo da rotina (14/dez/2026): o produto dela que o modo `zero`/`misto` tirou do passo não volta
// pela estabilidade (voltaria como se fosse a escolha da NIKS), e a troca não é registrada.
Deno.test('modo zero/misto: o produto da estante dela, principal da última vez, não volta pela estabilidade', () => {
  const dela = prod('hidratante', ['ceramidas'], { id: 'dela', nome: 'Creme dela' })
  const niks = prod('hidratante', ['ceramidas'], { id: 'niks', nome: 'Creme NIKS' })
  const porId = new Map([[dela.id, dela], [niks.id, niks]])
  const anterior: PassoRecomendado[] = [{ passo: 'Hidratante', periodo: 'am+pm', produtos: [{ produto_id: 'dela', principal: true }] }]
  const escolha = () => [
    { passo: passo('Hidratante', 'Hidratante'), periodo: 'am' as const, ativo: null, casa: null, principal: niks, alternativas: [dela], foraDoOrcamento: false },
    { passo: passo('Hidratante', 'Hidratante'), periodo: 'pm' as const, ativo: null, casa: null, principal: niks, alternativas: [dela], foraDoOrcamento: false },
  ]
  // Sem modo (ou `casa`): como antes, o de antes volta.
  const antes = escolha()
  assertEquals(manterEstaveis(antes as any, anterior, () => [niks, dela], porId), [])
  assertEquals(antes.map((e) => e.principal.id), ['dela', 'dela'])
  // `zero`/`misto`: fica a escolha de agora, sem registro de troca.
  const agora = escolha()
  assertEquals(manterEstaveis(agora as any, anterior, () => [niks, dela], porId, new Set(['dela'])), [])
  assertEquals(agora.map((e) => e.principal.id), ['niks', 'niks'])
})
