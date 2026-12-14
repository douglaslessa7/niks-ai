// Motor da rotina v2 — ROTINA MONTADA A PARTIR DA ESTANTE (etapa 4 do plano da estante,
// aprovada em 09/dez/2026). Só para contas da chave do gravador único (`usa_gravador_unico`).
//
// 1. Quais produtos são DELA (`classificarEstante`), com a build da loja (que não grava a
//    marcação do "Tenho em casa"). Só itens com status "tenho":
//      B (prioridade 0) produto num passo que ELA montou (à mão, chat, scan avulso);
//      A (prioridade 1) foto de lote ou do pós-compra, ou marcado por ela (`marcado_em`);
//      C (prioridade 2) "tenho" vindo de scan DELA, sem marcação — só em estante de até 40
//        itens "tenho" (estante maior é ruído) e, sem lista de ingredientes, só em passo
//        básico (limpeza, tônico, olhos, hidratante, protetor), nunca em tratamento.
//    Fica de fora o "tenho" vindo do catálogo sem marcação (na build da loja, quase sempre é
//    o recomendado posto num passo: ela queria comprar, não tem).
//    Ativo forte sem lista de ingredientes nunca entra (como no paliativo da etapa 1).
// 2. Esqueleto (`montarDaEstante`): a rotina ideal do motor (limpeza, tratamentos do plano
//    com período, ordem e dias, hidratante, protetor) + os passos essenciais que faltarem +
//    tônico e olhos quando ela tiver um (sem ativo forte, sem sugestão do catálogo). Quem decide
//    cada passo é o `decidirCasa` (`casa.ts`): o produto dela que faz o papel entra; senão a
//    sugestão do catálogo ("Quero comprar"); quem fica de fora sai com o motivo.
//    Dois produtos dela no mesmo papel: `escolherEntreDela` (casa.ts) — o ponto que a régua de
//    nota de compatibilidade (outra sessão) vai substituir.
// Segurança: toda a do `casa.ts` (gravidez com perfil incompleto contando como gestante,
// isotretinoína, reações, memória de reação, remédio, fortes do plano, incompatíveis).
// ─────────────────────────────────────────────────────────────────────────────
// deno-lint-ignore-file no-explicit-any
import { ATIVOS } from './ativos.ts'
import type { Passo } from './conferencia.ts'
import { decidirCasa, montarFicha, type ContextoCasa, type FichaCasa, type PassoLote, type ResultadoCasa } from './casa.ts'
import type { FiltrosPele, ProdutoCatalogo } from './produtos.ts'
import { tipoDoPasso, type TipoPasso } from './produtos.ts'
import { chaveProduto, escolherLinha, type LinhaTabela } from '../ingredientes.ts'

/** Índice das fichas da estante: acima de qualquer foto do lote (no máximo 10). */
export const INDICE_ESTANTE = 1000
/** Fichas da estante, no máximo (as de maior prioridade primeiro). */
export const MAX_ESTANTE = 60
/** Estante com mais itens "tenho" do que isso: o "tenho" sem marcação (regra C) não conta. */
export const LIMITE_SEM_MARCA = 40
export const ORIGENS_DELA = ['usuaria', 'chat', 'scan_avulso']

export type RegraDela = 'passo_dela' | 'marcado' | 'scan_dela'
export const PRIORIDADE: Record<RegraDela, number> = { passo_dela: 0, marcado: 1, scan_dela: 2 }

export interface ItemEstante {
  id: string
  nome: string | null
  marca: string | null
  categoria: string | null
  origem: string | null
  marcado_em: string | null
  product_scan_id: string | null
  produto_id?: string | null
  /** % gravado no item (o que o app mostra; régua do scan/lote). Modo 'misto' (14/dez/2026). */
  compatibilidade?: number | null
}

/**
 * Quais itens "tenho" contam como dela, com a regra e a prioridade (puro).
 * `scansDela`: ids de product_scans da própria conta com análise ok.
 */
export function classificarEstante(
  itens: ItemEstante[], nosPassosDela: Set<string>, scansDela: Set<string>, totalTenho: number,
): { item: ItemEstante; regra: RegraDela; prioridade: number }[] {
  const out: { item: ItemEstante; regra: RegraDela; prioridade: number }[] = []
  for (const c of itens) {
    if (!c.nome) continue
    let regra: RegraDela | null = null
    if (nosPassosDela.has(c.id)) regra = 'passo_dela'
    else if (c.marcado_em) regra = 'marcado'
    else if (c.origem === 'scan' && c.product_scan_id && scansDela.has(c.product_scan_id) && totalTenho <= LIMITE_SEM_MARCA) regra = 'scan_dela'
    if (regra) out.push({ item: c, regra, prioridade: PRIORIDADE[regra] })
  }
  // Ordem estável: prioridade, depois a ordem de entrada (mais recentes primeiro, como chegam).
  return out.map((x, i) => ({ x, i })).sort((a, b) => (a.x.prioridade - b.x.prioridade) || (a.i - b.i))
    .map(({ x }) => x).slice(0, MAX_ESTANTE)
}

/** Lista de ingredientes conferida (status ok, 5+ itens) — a mesma regra da tabela do scan. */
export interface ListaConhecida { inci: string[]; concentracoes: { ingrediente: string; valor: string }[] }

/** Ficha de um item da estante (puro). null = ativo forte sem lista (não entra). */
export function fichaDaEstante(
  c: ItemEstante, prioridade: number, indice: number, lista: ListaConhecida | null,
): FichaCasa | null {
  const f = montarFicha({
    indice, colecaoId: c.id, nome: c.nome ?? '', marca: c.marca ?? '', categoria: c.categoria,
    inci: lista?.inci ?? null, concentracoes: lista?.concentracoes ?? [],
  })
  if (!f.temLista && f.seguranca.some((x) => ATIVOS[x].forte)) return null
  // Nota dela (modo 'misto'): o % gravado no item, o mesmo que o app mostra. Sem número = sem nota.
  f.nota = typeof c.compatibilidade === 'number' && Number.isFinite(c.compatibilidade) ? Math.round(c.compatibilidade) : null
  f.prioridade = prioridade
  f.soBasico = prioridade === PRIORIDADE.scan_dela && !f.temLista
  return f
}

async function listaDaTabela(supabase: any, marca: string | null, nome: string | null): Promise<ListaConhecida | null> {
  const k = chaveProduto(marca, nome)
  if (!marca || !nome || !k.marca_norm || !k.nome_norm) return null
  const { data, error } = await supabase.from('produtos_ingredientes')
    .select('chave, marca, nome, nome_norm, nomes_alternativos, inci, fonte, fonte_url, confianca, status, concentracoes, nome_na_fonte:conferencias->>nome_na_fonte')
    .eq('marca_norm', k.marca_norm).limit(400)
  if (error) return null
  const ok = ((data ?? []) as (LinhaTabela & { concentracoes?: any })[])
    .filter((l) => l.status === 'ok' && Array.isArray(l.inci) && l.inci.length >= 5)
  const e = escolherLinha(nome, ok, k.chave)
  if (!e) return null
  const conc = (e.linha as any).concentracoes
  return { inci: e.linha.inci ?? [], concentracoes: Array.isArray(conc) ? conc : [] }
}

type Log = (m: string, c?: Record<string, unknown>) => void

/**
 * Fichas da estante dela (até 60, as de maior prioridade primeiro). Os produtos que já estão
 * nas fotos do lote (`doLote`) não se repetem. Ativo forte sem lista: o id vai para `forteSemLista`.
 * `produtoDe`: colecaoId → produto do catálogo do item (a geração usa no formato de sempre).
 * `mesmo`: o item da estante é o produto da foto do lote? (só o lote passa; sem foto, nunca).
 */
export async function carregarEstante(
  supabase: any, userId: string, doLote: FichaCasa[], log: Log, forteSemLista: string[] = [],
  produtoDe: Map<string, string | null> = new Map(),
  mesmo: (c: ItemEstante, f: FichaCasa) => boolean = () => false,
  /** Item vindo do catálogo sem % gravado: a nota do catálogo (a mesma que o app mostra). */
  notaDoCatalogo: (produtoId: string) => number | null = () => null,
): Promise<FichaCasa[]> {
  const [{ data: dela, error: eDela }, { data: itens, error }] = await Promise.all([
    supabase.from('minha_rotina_passos').select('colecao_item_id, origem, nome, ingrediente')
      .eq('user_id', userId).not('colecao_item_id', 'is', null),
    supabase.from('colecao_produtos').select('id, nome, marca, categoria, origem, marcado_em, product_scan_id, produto_id, compatibilidade')
      .eq('user_id', userId).eq('status', 'tenho').order('created_at', { ascending: false }),
  ])
  if (eDela) log('ESTANTE_PASSOS_DELA_ERRO', { erro: eDela.message })
  if (error) { log('ESTANTE_ERRO', { erro: error.message }); return [] }
  const lista = (itens ?? []) as ItemEstante[]
  const passosHoje = (dela ?? []) as { colecao_item_id: string; origem: string | null; nome: string | null; ingrediente: string | null }[]
  const nosPassosDela = new Set(passosHoje.filter((x) => ORIGENS_DELA.includes(x.origem ?? '')).map((x) => x.colecao_item_id))
  // Estabilidade: em que tipo de passo cada produto já está na Minha rotina de hoje.
  const emUso = new Map<string, TipoPasso[]>()
  for (const x of passosHoje) {
    const tipo = tipoDoPasso({ name: x.nome ?? '', ingredient: x.ingrediente ?? '' })
    emUso.set(x.colecao_item_id, [...new Set([...(emUso.get(x.colecao_item_id) ?? []), tipo])])
  }
  const scanIds = [...new Set(lista.filter((c) => c.origem === 'scan' && c.product_scan_id && !c.marcado_em && !nosPassosDela.has(c.id)).map((c) => c.product_scan_id!))]
  const scansDela = new Set<string>()
  for (let i = 0; i < scanIds.length; i += 100) {
    const { data: sc, error: eSc } = await supabase.from('product_scans').select('id, status:resultado->>status')
      .eq('user_id', userId).in('id', scanIds.slice(i, i + 100))
    if (eSc) { log('ESTANTE_SCANS_ERRO', { erro: eSc.message }); break }
    for (const s of (sc ?? []) as { id: string; status: string | null }[]) if (!s.status || s.status === 'ok') scansDela.add(s.id)
  }
  // A foto do lote de um produto que já está na rotina herda o "em uso".
  for (const f of doLote) {
    const c = lista.find((c) => mesmo(c, f))
    if (c && emUso.has(c.id)) f.emUso = emUso.get(c.id)
  }
  const dela2 = classificarEstante(lista, nosPassosDela, scansDela, lista.length)
    .filter(({ item: c }) => !doLote.some((f) => mesmo(c, f)))
  let semForte = 0
  const fichas = await Promise.all(dela2.map(async ({ item: c, prioridade }, k) => {
    produtoDe.set(c.id, c.produto_id ?? null)
    const l = await listaDaTabela(supabase, c.marca, c.nome).catch(() => null)
    const f = fichaDaEstante(c, prioridade, INDICE_ESTANTE + k + 1, l)
    if (f && f.nota == null && c.produto_id) f.nota = notaDoCatalogo(c.produto_id)
    if (!f) { semForte++; forteSemLista.push(c.id) } else if (emUso.has(c.id)) f.emUso = emUso.get(c.id)
    return f
  }))
  const ok = fichas.filter((f): f is FichaCasa => !!f)
  const por = (r: RegraDela) => dela2.filter((x) => x.regra === r).length
  log('ESTANTE', {
    tenho: lista.length, passo_dela: por('passo_dela'), marcado: por('marcado'), scan_dela: por('scan_dela'),
    fichas: ok.length, com_lista: ok.filter((f) => f.temLista).length, so_basico: ok.filter((f) => f.soBasico).length, forte_sem_lista: semForte,
  })
  return ok
}

/**
 * O produto que ELA pôs num passo dela (regra B) passa a contar como marcado (`marcado_em`):
 * quando o motor leva o produto para o passo dele, o passo dela sai (`rotina_com_preservados`),
 * e sem a marca o produto deixaria de ser "dela" na montagem seguinte.
 */
export async function marcarPassosDela(supabase: any, userId: string, fichas: FichaCasa[], log: Log): Promise<void> {
  const ids = fichas.filter((f) => f.prioridade === PRIORIDADE.passo_dela && f.colecaoId).map((f) => f.colecaoId!)
  if (!ids.length) return
  const { error } = await supabase.from('colecao_produtos').update({ marcado_em: new Date().toISOString() })
    .eq('user_id', userId).is('marcado_em', null).in('id', ids)
  if (error) log('ESTANTE_MARCAR_ERRO', { erro: error.message })
}

/**
 * Acne inflamada no scan (esfoliante fica fora): lesões vermelhas ou com pus (pápulas,
 * pústulas, nódulos, cistos), padrão inflamatório ou acne moderada/grave (IGA 3 ou 4).
 */
export function acneInflamada(scan: any): boolean {
  const a = scan?.acne
  if (!a || a.present !== true) return false
  const tipo = String(a.lesion_type ?? '').toLowerCase()
  const padrao = String(a.pattern ?? '').toLowerCase()
  const sc = Number(a.severity_score)
  return /papul|pustul|nodul|cist/.test(tipo) || /inflamat/.test(padrao) || (Number.isFinite(sc) && sc >= 3) ||
    /moderad|grave/.test(String(a.severity ?? '').toLowerCase())
}

// ── Esqueleto ────────────────────────────────────────────────────────────────────────

// Textos dos passos que o esqueleto acrescenta (OK do Felipe pendente: CONFIRMAR COM FELIPE).
export const PASSO_TONICO: Omit<Passo, 'id'> = {
  name: 'Tônico',
  ingredient: 'Tônico',
  instruction: 'Depois da limpeza, aplique o tônico no rosto todo, antes dos outros produtos.',
  steps: ['Coloque algumas gotas nas mãos ou num algodão.', 'Passe no rosto todo, sem esfregar.', 'Espere secar antes do próximo passo.'],
  color: '#E8F4FD', waitTime: null, ativo: null, dias: null,
}
export const PASSO_OLHOS: Omit<Passo, 'id'> = {
  name: 'Creme para a Área dos Olhos',
  ingredient: 'Creme para os olhos',
  instruction: 'Aplique ao redor dos olhos, antes do hidratante.',
  steps: ['Pegue uma quantidade do tamanho de um grão de arroz.', 'Aplique com batidinhas leves do dedo anelar ao redor dos olhos.', 'Espere absorver antes do hidratante.'],
  color: '#F3E8FD', waitTime: null, ativo: null, dias: null,
}
// Essenciais que a rotina ideal do motor sempre tem; só entram se faltarem (rede de segurança).
export const PASSO_BASICO: Record<'limpeza' | 'hidratante' | 'protetor', Omit<Passo, 'id'>> = {
  limpeza: {
    name: 'Limpeza', ingredient: 'Gel de limpeza suave',
    instruction: 'Lave o rosto com o gel de limpeza e água em temperatura ambiente.',
    steps: ['Molhe o rosto.', 'Massageie o gel de limpeza por 30 segundos.', 'Enxágue e seque com cuidado.'],
    color: '#E8F4FD', waitTime: null, ativo: null, dias: null,
  },
  hidratante: {
    name: 'Hidratante', ingredient: 'Hidratante',
    instruction: 'Aplique o hidratante no rosto todo para proteger a barreira da pele.',
    steps: ['Pegue uma quantidade do tamanho de uma ervilha.', 'Espalhe no rosto todo.', 'Espere absorver antes do próximo passo.'],
    color: '#E8FDF0', waitTime: null, ativo: null, dias: null,
  },
  protetor: {
    name: 'Protetor Solar', ingredient: 'Protetor solar FPS 30 ou mais',
    instruction: 'Último passo da manhã, todos os dias, mesmo em casa.',
    steps: ['Aplique a quantidade de dois dedos.', 'Espalhe no rosto e no pescoço.', 'Reaplique a cada 2 horas se ficar no sol.'],
    color: '#FFF4E0', waitTime: null, ativo: null, dias: null,
  },
}

const ESSENCIAIS: { periodo: 'am' | 'pm'; tipo: 'limpeza' | 'hidratante' | 'protetor' }[] = [
  { periodo: 'am', tipo: 'limpeza' }, { periodo: 'am', tipo: 'hidratante' }, { periodo: 'am', tipo: 'protetor' },
  { periodo: 'pm', tipo: 'limpeza' }, { periodo: 'pm', tipo: 'hidratante' },
]

/**
 * O esqueleto: a rotina ideal + essenciais que faltarem + tônico e olhos opcionais (só quando
 * existe produto dela dessa categoria). Devolve os passos e o conjunto dos opcionais.
 */
export function esqueleto(passos: PassoLote[], fichas: FichaCasa[]): { passos: PassoLote[]; opcionais: Set<Passo>; acrescentados: string[] } {
  const out = [...passos]
  const opcionais = new Set<Passo>()
  const acrescentados: string[] = []
  const doTurno = (per: 'am' | 'pm') => out.filter((p) => p.periodo === per)
  const tem = (per: 'am' | 'pm', tipo: string) => doTurno(per).some((p) => tipoDoPasso(p.passo) === tipo)
  const inserir = (p: PassoLote, depoisDe: string[], antesDe: string[]) => {
    const idx = out.map((x, i) => ({ x, i })).filter(({ x }) => x.periodo === p.periodo)
    const antes = idx.find(({ x }) => antesDe.includes(tipoDoPasso(x.passo)))
    const depois = [...idx].reverse().find(({ x }) => depoisDe.includes(tipoDoPasso(x.passo)))
    const i = antes ? antes.i : depois ? depois.i + 1 : (idx.length ? idx[idx.length - 1].i + 1 : out.length)
    out.splice(i, 0, p)
  }

  // Essenciais (a rede de segurança: a rotina ideal do motor já tem todos).
  for (const e of ESSENCIAIS) {
    if (tem(e.periodo, e.tipo)) continue
    const passo = { ...PASSO_BASICO[e.tipo] } as Passo
    if (e.tipo === 'limpeza') inserir({ passo, periodo: e.periodo, ativo: null }, [], ['tonico', 'tratamento', 'olhos', 'hidratante', 'protetor'])
    else if (e.tipo === 'hidratante') inserir({ passo, periodo: e.periodo, ativo: null }, ['limpeza', 'tonico', 'tratamento', 'olhos'], ['protetor'])
    else inserir({ passo, periodo: e.periodo, ativo: null }, ['limpeza', 'tonico', 'tratamento', 'olhos', 'hidratante'], [])
    acrescentados.push(`${e.periodo}:${e.tipo}`)
  }

  // Opcionais: tônico depois da limpeza; olhos antes do hidratante/protetor.
  const temTonico = fichas.some((f) => f.categoria === 'tonico')
  const temOlhos = fichas.some((f) => f.categoria === 'olhos')
  for (const per of ['am', 'pm'] as const) {
    if (temTonico && !tem(per, 'tonico')) {
      const passo = { ...PASSO_TONICO } as Passo
      opcionais.add(passo)
      inserir({ passo, periodo: per, ativo: null }, ['limpeza'], ['tratamento', 'olhos', 'hidratante', 'protetor'])
    }
    if (temOlhos && !tem(per, 'olhos')) {
      const passo = { ...PASSO_OLHOS } as Passo
      opcionais.add(passo)
      inserir({ passo, periodo: per, ativo: null }, ['limpeza', 'tonico', 'tratamento'], ['hidratante', 'protetor'])
    }
  }
  return { passos: out, opcionais, acrescentados }
}

/**
 * A rotina a partir da estante: esqueleto + `decidirCasa` com as regras da estante. Passo
 * opcional que ficou sem produto dela sai; o que ficou vira passo extra (fora da rotina ideal).
 */
export function montarDaEstante(
  passos: PassoLote[], fichas: FichaCasa[], catalogo: ProdutoCatalogo[], filtros: FiltrosPele, ctx: ContextoCasa,
): ResultadoCasa & { acrescentados: string[] } {
  const e = esqueleto(passos, fichas)
  const r = decidirCasa(e.passos, fichas, catalogo, filtros, { ...ctx, estante: true, opcionais: e.opcionais })
  const passosFinais = r.passos.filter((d) => !(e.opcionais.has(d.passo) && !d.casa))
  for (const d of passosFinais) if (e.opcionais.has(d.passo)) { d.extra = true; d.principal = null; d.alternativas = []; d.semProduto = null }
  const conferencia = r.conferencia.filter((c) => !/^sem produto: "(Tônico|Creme para a Área dos Olhos)"/.test(c))
  return { ...r, passos: passosFinais, conferencia, acrescentados: e.acrescentados }
}
