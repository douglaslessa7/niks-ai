// Etapa 4 (09/dez/2026): rotina montada a partir da estante. Casos reais anonimizados.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { montarFicha, type ContextoCasa, type EntradaFicha, type FichaCasa, type PassoLote } from './casa.ts'
import { classificarEstante, esqueleto, fichaDaEstante, LIMITE_SEM_MARCA, montarDaEstante, PRIORIDADE, type ItemEstante } from './estante.ts'
import { passosDaMinhaRotina } from './lote.ts'
import type { Passo } from './conferencia.ts'
import type { PerfilMotor, Plano } from './plano.ts'
import type { FiltrosPele, ProdutoCatalogo } from './produtos.ts'
import type { AtivoId } from './ativos.ts'

let n = 0
const prod = (categoria: string, ativos: string[], extra: Partial<ProdutoCatalogo> = {}): ProdutoCatalogo => ({
  id: `c${++n}`, marca: 'Catálogo', nome: `Produto ${n}`, categoria, ativos_principais: ativos, tipos_pele: null,
  concerns: [], alergenos: [], intensidade: null, indicado_pele_sensivel: false, seguro_gestante: true, faixa_preco: 1, ...extra,
})
const catalogo = [
  prod('limpeza', ['ceramidas']), prod('hidratante', ['ceramidas']), prod('protetor_solar', ['filtros_uv']),
  prod('serum', ['acido_azelaico'], { nome: 'Azelaico 10' }), prod('tratamento_noturno', ['retinol'], { nome: 'Retinol' }),
  prod('tonico', []), prod('olhos', []),
]
const p = (name: string, ingredient = name, dias: string[] | null = null): Passo => ({ name, ingredient, dias })
const rotina = (pm: { nome: string; ativo: AtivoId; dias?: string[] }[] = [{ nome: 'Sérum de Ácido Azelaico', ativo: 'azelaico' }]): PassoLote[] => [
  { passo: p('Gel de Limpeza Suave'), periodo: 'am', ativo: null },
  { passo: p('Hidratante'), periodo: 'am', ativo: null },
  { passo: p('Protetor Solar', 'Protetor Solar FPS 50'), periodo: 'am', ativo: null },
  { passo: p('Gel de Limpeza Suave'), periodo: 'pm', ativo: null },
  ...pm.map((x) => ({ passo: p(x.nome, x.nome, x.dias ?? null), periodo: 'pm' as const, ativo: x.ativo })),
  { passo: p('Hidratante'), periodo: 'pm', ativo: null },
]
const perfil = (x: Partial<PerfilMotor> = {}): PerfilMotor => ({
  marcadas: ['Manchas'], doScan: [], gravida: false, isotretinoina: false, barreiraComprometida: false, rosacea: false, alergiaCorta: [], ...x,
})
const plano = (ativos: AtivoId[]): Plano => ({
  ativos: ativos.map((a) => ({ ativo: a, dores: ['Manchas'], alternativas: [] })),
  avisos: [], marcadas: ['Manchas'], proibidos: {}, limiteFortes: 2, soBasicos: false, avisosGerais: [],
})
const filtros = (x: Partial<FiltrosPele> = {}): FiltrosPele => ({
  tipoPele: null, gravida: false, sensivel: false, alergenosCortados: [], alergiaAtivos: [], proibidos: [],
  fortesPermitidos: [], orcamento: null, concernsCodigos: ['manchas'], ...x,
})
const ctx = (ativos: AtivoId[] = ['azelaico'], x: Partial<ContextoCasa> = {}): ContextoCasa => ({
  perfil: perfil(), plano: plano(ativos), filtros: filtros(), alergiaDescricao: null, memorias: [],
  fortesPermitidos: ativos.filter((a) => ['salicilico', 'aha', 'retinoide', 'peroxido', 'vitc_pura'].includes(a)),
  ativosDoPlano: ativos, ...x,
})
let k = 1000
const dela = (nome: string, prioridade: number, extra: Partial<EntradaFicha> = {}): FichaCasa => {
  const f = montarFicha({ indice: ++k, colecaoId: `item${k}`, nome, marca: 'Marca', ...extra })
  f.prioridade = prioridade
  f.soBasico = prioridade === PRIORIDADE.scan_dela && !f.temLista
  return f
}
const INCI_HIDRATANTE = ['Aqua', 'Glycerin', 'Ceramide NP', 'Cetearyl Alcohol', 'Dimethicone', 'Phenoxyethanol']
const rodar = (fichas: FichaCasa[], c = ctx(), rot = rotina()) => montarDaEstante(rot, fichas, catalogo, c.filtros, c)
const onde = (r: ReturnType<typeof rodar>, f: FichaCasa) => r.passos.filter((d) => d.casa?.indice === f.indice).map((d) => `${d.periodo}:${d.passo.name}`)
const motivo = (r: ReturnType<typeof rodar>, f: FichaCasa) => r.fora.find((x) => x.ficha.indice === f.indice)?.motivo

// ── Regra de quem é dela (item 2) ─────────────────────────────────────────────────

const item = (id: string, x: Partial<ItemEstante> = {}): ItemEstante => ({
  id, nome: `Produto ${id}`, marca: 'Marca', categoria: 'hidratante', origem: 'scan', marcado_em: null, product_scan_id: `s-${id}`, ...x,
})

Deno.test('regra A + B + C: passo dela > marcado > scan dela; catálogo sem marca (D) fica de fora', () => {
  const itens = [
    item('c', {}),                                                   // C: scan dela sem marca
    item('d', { origem: 'catalogo', product_scan_id: null }),        // D: catálogo sem marca
    item('a', { marcado_em: '2026-12-08T10:00:00Z' }),               // A: foto de lote
    item('b', { origem: 'catalogo', product_scan_id: null }),        // B: num passo dela
    item('x', { product_scan_id: 's-de-outra' }),                    // scan que não é dela
  ]
  const r = classificarEstante(itens, new Set(['b']), new Set(['s-c', 's-a']), itens.length)
  assertEquals(r.map((x) => `${x.item.id}:${x.regra}`), ['b:passo_dela', 'a:marcado', 'c:scan_dela'])
})

Deno.test(`estante com mais de ${LIMITE_SEM_MARCA} itens "tenho": o scan sem marcação não conta`, () => {
  const itens = [item('a', { marcado_em: '2026-12-08T10:00:00Z' }), item('c')]
  assertEquals(classificarEstante(itens, new Set(), new Set(['s-c']), LIMITE_SEM_MARCA + 1).map((x) => x.item.id), ['a'])
  assertEquals(classificarEstante(itens, new Set(), new Set(['s-c']), LIMITE_SEM_MARCA).map((x) => x.item.id), ['a', 'c'])
})

Deno.test('ativo forte sem lista nunca entra; scan sem marcação e sem lista só em passo básico', () => {
  assertEquals(fichaDaEstante(item('r', { nome: 'Retinol 1% Serum', categoria: 'serum' }), 0, 1001, null), null)
  const c = fichaDaEstante(item('h', { nome: 'Hidratante Facial', categoria: 'hidratante' }), PRIORIDADE.scan_dela, 1002, null)!
  assertEquals([c.prioridade, c.soBasico], [2, true])
  const comLista = fichaDaEstante(item('h2', { nome: 'Hidratante Facial', categoria: 'hidratante' }), PRIORIDADE.scan_dela, 1003, { inci: INCI_HIDRATANTE, concentracoes: [] })!
  assertEquals(comLista.soBasico, false)
})

// ── Casos reais ───────────────────────────────────────────────────────────────────

Deno.test('caso Azelan: scan sem marcação e sem lista não vira o tratamento; a sugestão do catálogo fica', () => {
  const azelan = dela('Azelan ácido azelaico 200 mg/g', PRIORIDADE.scan_dela, { categoria: 'tratamento' })
  const r = rodar([azelan])
  assertEquals(onde(r, azelan), [])
  assertEquals(r.passos.find((d) => d.ativo === 'azelaico')!.principal?.nome, 'Azelaico 10')
  // O mesmo produto fotografado no lote (prioridade A) entra no passo.
  const foto = dela('Azelan ácido azelaico 200 mg/g', PRIORIDADE.marcado, { categoria: 'tratamento' })
  assertEquals(onde(rodar([foto]), foto), ['pm:Sérum de Ácido Azelaico'])
})

Deno.test('tônico dela fora da rotina ideal ganha o passo de tônico, de manhã e à noite, depois da limpeza', () => {
  const tonico = dela('Tônico Calmante Sem Álcool', PRIORIDADE.scan_dela, { categoria: 'tonico' })
  const r = rodar([tonico])
  assertEquals(onde(r, tonico), ['am:Tônico', 'pm:Tônico'])
  const am = r.passos.filter((d) => d.periodo === 'am').map((d) => d.passo.name)
  assertEquals(am, ['Gel de Limpeza Suave', 'Tônico', 'Hidratante', 'Protetor Solar'])
  // Fora da rotina ideal: vai sem passo_ideal (passo extra).
  const minha = passosDaMinhaRotina(r, () => 'id')
  assertEquals(minha.filter((x) => x.nome === 'Tônico').map((x) => x.passo_ideal), [null, null])
})

Deno.test('tônico com ácido forte não entra no passo opcional; sem tônico dela não há passo de tônico', () => {
  const acido = dela('Tônico Glicólico 7%', PRIORIDADE.marcado, { categoria: 'tonico' })
  const r = rodar([acido])
  assertEquals(onde(r, acido), [])
  assert(!r.passos.some((d) => d.passo.name === 'Tônico'))
  assert(!rodar([]).passos.some((d) => d.passo.name === 'Tônico' || /Olhos/.test(d.passo.name)))
})

Deno.test('creme de olhos dela entra antes do hidratante, sem sugestão do catálogo', () => {
  const olhos = dela('Eye Cream Cafeína', PRIORIDADE.passo_dela, { categoria: 'olhos' })
  const r = rodar([olhos])
  assertEquals(onde(r, olhos), ['am:Creme para a Área dos Olhos', 'pm:Creme para a Área dos Olhos'])
  const pm = r.passos.filter((d) => d.periodo === 'pm').map((d) => d.passo.name)
  assertEquals(pm.indexOf('Creme para a Área dos Olhos') + 1, pm.indexOf('Hidratante'))
})

Deno.test('dois hidratantes dela: o do passo dela vence; o outro sai com "Você já usa o … para isso."', () => {
  const doPasso = dela('Hidratante Leve', PRIORIDADE.passo_dela, { categoria: 'hidratante' })
  const scan = dela('Hidratante Facial', PRIORIDADE.scan_dela, { categoria: 'hidratante' })
  const r = rodar([scan, doPasso])
  assertEquals(onde(r, doPasso), ['am:Hidratante', 'pm:Hidratante'])
  assertEquals(motivo(r, scan)?.texto, 'Você já usa o Marca Hidratante Leve para isso.')
})

Deno.test('marcado (foto) e scan sem marcação no mesmo papel: o scan não tira o lugar do marcado', () => {
  const foto = dela('Gel de Limpeza Purificante', PRIORIDADE.marcado, { categoria: 'limpeza' })
  const scan = dela('Gel de Limpeza Facial', PRIORIDADE.scan_dela, { categoria: 'limpeza' })
  const r = rodar([scan, foto])
  assertEquals(onde(r, foto), ['am:Gel de Limpeza Suave', 'pm:Gel de Limpeza Suave'])
  assertEquals(onde(r, scan), [])
})

Deno.test('estabilidade: o hidratante dela que já está no passo fica, mesmo com outro de prioridade maior', () => {
  const atual = dela('Hidratante Facial', PRIORIDADE.scan_dela, { categoria: 'hidratante' })
  atual.emUso = ['hidratante']
  const foto = dela('Hidratante Gel Novo', PRIORIDADE.marcado, { categoria: 'hidratante' })
  const r = rodar([foto, atual])
  assertEquals(onde(r, atual), ['am:Hidratante', 'pm:Hidratante'])
  assertEquals(motivo(r, foto)?.texto, 'Você já usa o Marca Hidratante Facial para isso.')
})

Deno.test('estabilidade: o atual só perde para outro dela que trate a preocupação principal (e ele não)', () => {
  const atual = dela('Sérum Hidratante Ácido Hialurônico', PRIORIDADE.marcado, { categoria: 'serum' })
  atual.emUso = ['tratamento']
  const novo = dela('Sérum Ácido Azelaico 10%', PRIORIDADE.scan_dela, {
    categoria: 'serum', inci: ['Aqua', 'Azelaic Acid', 'Glycerin', 'Propanediol', 'Xanthan Gum', 'Phenoxyethanol'],
  })
  const c = ctx(['azelaico', 'hialuronico' as AtivoId])
  const rot = rotina([{ nome: 'Sérum de Ácido Azelaico', ativo: 'azelaico' }])
  const r = rodar([atual, novo], c, rot)
  assertEquals(onde(r, novo), ['pm:Sérum de Ácido Azelaico'])
})

const INCI_AZ = ['Aqua', 'Azelaic Acid', 'Glycerin', 'Propanediol', 'Xanthan Gum', 'Phenoxyethanol']
Deno.test('sérum dela sem passo, mesmo ativo do tratamento com dias: entra nos outros dias (alternados)', () => {
  const a = dela('Sérum Ácido Azelaico 10%', PRIORIDADE.marcado, { categoria: 'serum', inci: INCI_AZ })
  const b = dela('Azelaic Acid Booster 5%', PRIORIDADE.marcado, { categoria: 'serum', inci: INCI_AZ })
  const r = rodar([a, b], ctx(), rotina([{ nome: 'Sérum de Ácido Azelaico', ativo: 'azelaico', dias: ['Seg', 'Qua', 'Sex'] }]))
  const ondeB = r.passos.filter((d) => d.casa?.indice === b.indice)
  assertEquals(ondeB.map((d) => [d.periodo, d.passo.dias]), [['pm', ['Ter', 'Qui', 'Sáb', 'Dom']]])
  assertEquals(onde(r, a), ['pm:Sérum de Ácido Azelaico'])
})

Deno.test('sérum dela sem passo, mesmo ativo de um tratamento de todo dia: não tira dias do plano', () => {
  const a = dela('Sérum Ácido Azelaico 10%', PRIORIDADE.marcado, { categoria: 'serum', inci: INCI_AZ })
  const b = dela('Azelaic Acid Booster 5%', PRIORIDADE.marcado, { categoria: 'serum', inci: INCI_AZ })
  const r = rodar([a, b])
  assertEquals(onde(r, b), [])
  assertEquals(r.passos.find((d) => d.ativo === 'azelaico')!.passo.dias, null)
})

const INCI_GLICOLICO = ['Aqua', 'Glycolic Acid', 'Glycerin', 'Sodium Hydroxide', 'Xanthan Gum', 'Phenoxyethanol']
const INCI_MASCARA = ['Aqua', 'Kaolin', 'Glycerin', 'Bentonite', 'Phenoxyethanol']
const diasDe = (r: ReturnType<typeof rodar>, f: FichaCasa) => r.passos.filter((d) => d.casa?.indice === f.indice).map((d) => d.passo.dias)

Deno.test('micelar e óleo de limpeza dela: um entra como pré-limpeza da noite; o outro sai com "Você já usa…"', () => {
  const oleo = dela('Óleo de Limpeza', PRIORIDADE.marcado, { categoria: 'limpeza_oleosa' })
  const mic = dela('Água Micelar', PRIORIDADE.scan_dela, { categoria: 'micelar' })
  const r = rodar([mic, oleo])
  assertEquals(onde(r, oleo), ['pm:Óleo de Limpeza'])
  const pm = r.passos.filter((d) => d.periodo === 'pm').map((d) => d.passo.name)
  assertEquals(pm.indexOf('Óleo de Limpeza') + 1, pm.indexOf('Gel de Limpeza Suave'))
  assertEquals(motivo(r, mic)?.texto, 'Você já usa o Marca Óleo de Limpeza para isso.')
})

Deno.test('esfoliante com ácido dela: 1 noite por semana, sem outro forte nessa noite, fora do limite de 2 fortes', () => {
  const esf = dela('Esfoliante Glicólico', PRIORIDADE.marcado, { categoria: 'esfoliante', inci: INCI_GLICOLICO })
  const rot = rotina([{ nome: 'Retinol', ativo: 'retinoide', dias: ['Seg', 'Qua', 'Sex'] }, { nome: 'Sérum de Niacinamida', ativo: 'niacinamida' }])
  const c = ctx(['retinoide', 'niacinamida'])
  const r = rodar([esf], c, rot)
  assertEquals(onde(r, esf), ['pm:Esfoliante'])
  const [dias] = diasDe(r, esf)
  assertEquals(dias?.length, 1)
  assert(!['Seg', 'Qua', 'Sex'].includes(dias![0]), `caiu na noite do retinol: ${dias}`)
  assertEquals(r.passos.find((d) => d.casa?.indice === esf.indice)?.semanal, true)
})

Deno.test('esfoliante com AHA e azelaico todo dia à noite (não combinam): fica fora', () => {
  const esf = dela('Esfoliante Glicólico', PRIORIDADE.marcado, { categoria: 'esfoliante', inci: INCI_GLICOLICO })
  const r = rodar([esf])
  assertEquals(onde(r, esf), [])
})

Deno.test('esfoliante: retinol todas as noites → fica fora, com o motivo', () => {
  const esf = dela('Esfoliante Glicólico', PRIORIDADE.marcado, { categoria: 'esfoliante', inci: INCI_GLICOLICO })
  const r = rodar([esf], ctx(['retinoide']), rotina([{ nome: 'Retinol', ativo: 'retinoide' }]))
  assertEquals(onde(r, esf), [])
  assertEquals(motivo(r, esf)?.texto, 'Todas as noites da sua rotina já têm um ativo forte, e somar mais um pode irritar.')
})

Deno.test('esfoliante fica fora: gestante com ácido, barreira, pele sensível, acne inflamada, sem lista', () => {
  const esf = () => dela('Esfoliante Glicólico', PRIORIDADE.marcado, { categoria: 'esfoliante', inci: INCI_GLICOLICO })
  const casos: [Partial<ContextoCasa>, string][] = [
    [{ perfil: perfil({ gravida: true }) }, 'gravidez'],
    [{ perfil: perfil({ barreiraComprometida: true }) }, 'barreira'],
    [{ filtros: filtros({ sensivel: true }) }, 'sensivel'],
    [{ acneInflamada: true }, 'sensivel'],
  ]
  for (const [x, tipo] of casos) {
    const f = esf()
    const r = rodar([f], ctx(['azelaico'], x))
    assertEquals(onde(r, f), [], tipo)
    assertEquals(motivo(r, f)?.tipo, tipo)
  }
  const semLista = dela('Esfoliante Facial', PRIORIDADE.marcado, { categoria: 'esfoliante' })
  const r = rodar([semLista])
  assertEquals(onde(r, semLista), [])
  assertEquals(motivo(r, semLista)?.tipo, 'sem_passo')
})

Deno.test('máscara dela: 1 noite por semana, noite diferente do esfoliante; a 2ª máscara sai com "Você já usa…"', () => {
  const esf = dela('Esfoliante Glicólico', PRIORIDADE.marcado, { categoria: 'esfoliante', inci: INCI_GLICOLICO })
  const masc = dela('Máscara de Argila', PRIORIDADE.marcado, { categoria: 'mascara', inci: INCI_MASCARA })
  const outra = dela('Water Sleeping Mask', PRIORIDADE.scan_dela, { categoria: 'mascara' })
  const r = rodar([esf, masc, outra], ctx(['niacinamida']), rotina([{ nome: 'Sérum de Niacinamida', ativo: 'niacinamida' }]))
  assertEquals(onde(r, masc), ['pm:Máscara'])
  const [dm] = diasDe(r, masc)
  const [de] = diasDe(r, esf)
  assertEquals(dm?.length, 1)
  assert(dm![0] !== de![0])
  assertEquals(motivo(r, outra)?.texto, 'Você já usa o Marca Máscara de Argila para isso.')
})

Deno.test('máscara de lábios não vira o passo de máscara; máscara sem ácido entra mesmo com o ativo dela no plano', () => {
  const lip = dela('Lip Sleeping Mask', PRIORIDADE.marcado, { categoria: 'mascara', inci: INCI_MASCARA })
  const masc = dela('Máscara Niacinamida', PRIORIDADE.marcado, { categoria: 'mascara', inci: ['Aqua', 'Niacinamide', 'Kaolin', 'Glycerin', 'Phenoxyethanol'] })
  const r = rodar([lip, masc], ctx(['niacinamida']), rotina([{ nome: 'Sérum de Niacinamida', ativo: 'niacinamida' }]))
  assertEquals(onde(r, lip), [])
  assertEquals(motivo(r, lip)?.tipo, 'sem_passo')
  assertEquals(onde(r, masc), ['pm:Máscara'])
})

Deno.test('segundo creme de olhos: fora, com "Você já usa o … para isso."', () => {
  const a = dela('Eye Cream', PRIORIDADE.passo_dela, { categoria: 'olhos' })
  const b = dela('Olhos Antiolheiras', PRIORIDADE.marcado, { categoria: 'olhos' })
  const r = rodar([a, b])
  assertEquals(onde(r, a).length, 2)
  assertEquals(motivo(r, b)?.texto, 'Você já usa o Marca Eye Cream para isso.')
})

Deno.test('gestante: retinol da estante (com lista) sai por segurança, com o motivo', () => {
  const retinol = dela('Sérum Retinol 0,3%', PRIORIDADE.passo_dela, {
    categoria: 'serum', inci: ['Aqua', 'Squalane', 'Retinol', 'Glycerin', 'Tocopherol', 'Phenoxyethanol'],
  })
  const c = ctx(['azelaico'], { perfil: perfil({ gravida: true }), filtros: filtros({ gravida: true }) })
  const r = rodar([retinol], c)
  assertEquals(onde(r, retinol), [])
  assertEquals(motivo(r, retinol)?.tipo, 'gravidez')
})

Deno.test('etapa essencial sem produto dela: sugestão do catálogo; rotina sem protetor ganha o protetor', () => {
  const semProtetor = rotina().filter((x) => !/Protetor/.test(x.passo.name))
  const r = rodar([], ctx(), semProtetor)
  const prot = r.passos.find((d) => d.periodo === 'am' && d.passo.name === 'Protetor Solar')!
  assertEquals(prot.principal?.categoria, 'protetor_solar')
  assertEquals(r.acrescentados, ['am:protetor'])
  assertEquals(r.passos.filter((d) => d.periodo === 'am').at(-1)!.passo.name, 'Protetor Solar')
})

Deno.test('rotina toda com produtos dela: nenhum passo com sugestão de compra', () => {
  const fichas = [
    dela('Gel de Limpeza', PRIORIDADE.marcado, { categoria: 'limpeza' }),
    dela('Hidratante Gel', PRIORIDADE.marcado, { categoria: 'hidratante' }),
    dela('Protetor Solar FPS 50', PRIORIDADE.marcado, { categoria: 'protetor' }),
    dela('Sérum Ácido Azelaico 10%', PRIORIDADE.marcado, { categoria: 'serum' }),
  ]
  const r = rodar(fichas)
  assert(r.passos.every((d) => d.casa), JSON.stringify(r.passos.map((d) => [d.passo.name, d.casa?.nome ?? null])))
})

Deno.test('esqueleto: a rotina ideal completa não ganha passo sem produto dela', () => {
  const e = esqueleto(rotina(), [])
  assertEquals(e.passos.length, rotina().length)
  assertEquals(e.opcionais.size, 0)
})
