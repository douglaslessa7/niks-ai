// RÉGUA da nota de compatibilidade (0–100), dez/2026. Atrás da chave `nota_regua_config`.
//
// Uma função só para o scan de produto e para a recomendação de produtos: a mesma ficha
// (ficha.ts) e o mesmo perfil dão sempre a mesma nota. A IA continua lendo a foto, o rosto e
// escrevendo os textos; veredito, número e motivos saem daqui.
//
// Como vira o número:
//  1. Bloqueio de segurança → "evitaria", nota fixa pelo motivo (NOTA_BLOQUEIO).
//  2. Sem motivo de ressalva → "pode_usar", 75 + benefício (0–25).
//  3. Com ressalva → "com_ressalva", 62 + 0,4 × benefício − 0,6 × pontos das ressalvas, entre 40 e 70.
// Benefício: tabela fixa DOR_ATIVOS do motor (a preocupação principal pesa mais). Ativo abaixo
// da linha de ~1% da lista, ou produto de enxágue, vale metade.
//
// Decisões do Felipe (09/dez/2026), pesos aprovados como ponto de partida (revisão de
// dermatologista depois):
//  - Fragrância em pele sensível: ressalva (8 pontos; enxágue metade).
//  - Reação sem intensidade escrita: bloqueia só o ingrediente (procurado na lista inteira);
//    mesma família vira ressalva de 12 pontos. "forte" escrito tira a família inteira.
//  - Perfil SEM resposta de gestação: NÃO bloqueia. Retinoide, salicílico, peróxido ou
//    hidroquinona viram "com_ressalva" com o aviso AVISO_GESTACAO_SEM_RESPOSTA. ATENÇÃO: isto
//    DIVERGE da regra 9 do CLAUDE.md ("perfil incompleto conta como gestante"), por decisão do
//    Felipe em 09/dez/2026. Vale só para a régua.
//  - Gestante declarada (grávida, amamentando, tentando): salicílico, inclusive de enxágue,
//    continua "evitaria" até revisão de dermatologista.

import { ATIVOS, type AtivoId } from './ativos.ts'
import { DOR_ATIVOS, type Dor } from './dores.ts'
import { detectarAtivos } from './detectar.ts'
import { GRAVIDEZ, perfilMotor } from './perfil.ts'
import { bloqueioDeSeguranca } from './plano.ts'
import { avaliarProduto, lerReacoes, textoReacao, type Veredito as VereditoReacao } from './reacoes.ts'
import { ehMedicamento, remedioForte, remedioQueEvitaGravidez } from './remedio.ts'
import type { Ficha } from './ficha.ts'

export const REGUA_VERSAO = 4 // 2 = lacunas de 10/dez/2026 (comece devagar, ácido esfoliante do scan, óleo de rosa); 3 = cânfora (11/dez/2026);
// 4 = abrasivo só em limpeza/esfoliante/máscara, ácido e vitamina C pura só antes da linha de ~1%, salicilato de betaína fraco (11/dez/2026)

export const PESOS = {
  trataPrincipal: 18, trataSecundaria: 5, maxSecundarias: 10, basicoAdequado: 4,
  protetorManchas: 12, hidratanteRessecamento: 0.7, // fração do peso da principal
  sensForte: 14, sensFragrancia: 8, sensOleoEssencial: 6, sensAlcool: 6,
  barreiraLeve: 10, tipoOposto: 10, fototipo: 6, inflamacao: 8, contraScan: 10, reacaoFamilia: 12,
  gestacaoSemResposta: 10, medicamento: 10, sensCanfora: 8, gestacaoCanfora: 10,
}

export const NOTA_BLOQUEIO: Record<string, number> = {
  gravidez: 5, alergia: 5, isotretinoina: 10, barreira: 25, rosacea: 25,
}

// Texto aprovado pelo Felipe em 09/dez/2026.
export const AVISO_GESTACAO_SEM_RESPOSTA = 'Se você estiver grávida, tentando engravidar ou amamentando, não use este produto.'
const AVISO_GESTACAO_SEM_RESPOSTA_EN = "If you're pregnant, trying to get pregnant or breastfeeding, don't use this product."

export type CodigoRessalva =
  | 'sensibilidade' | 'sensibilidade_fragrancia' | 'sensibilidade_oleo' | 'sensibilidade_alcool' | 'sensibilidade_canfora'
  | 'barreira_leve' | 'tipo_pele' | 'fototipo' | 'inflamacao' | 'contraindicacao_scan'
  | 'reacao_familia' | 'gestacao_sem_resposta' | 'medicamento' | 'gestacao_canfora'

export interface MotivoRegua { codigo: CodigoRessalva; pontos: number; texto: string }

export interface NotaRegua {
  veredito: 'pode_usar' | 'com_ressalva' | 'evitaria'
  nota: number
  beneficio: number
  motivos: MotivoRegua[]
  trata: Dor[]
  bloqueio: { motivo: string; ativo: AtivoId | null; reacao?: VereditoReacao; nome?: string } | null
  protecao: 'usa_sem_reacao' | 'indicado_dermato' | null
  estimada: boolean
  versao: number
  /** Orientação de uso sem virar ressalva (10/dez/2026): retinoide ou ácido esfoliante sem nenhuma ressalva. */
  orientacao?: { codigo: 'comece_devagar'; texto: string } | null
  /** Nota sem o teto de 90 do "comece devagar" (11/dez/2026): a recomendação ordena por ela; o scan mostra `nota`. Só em "pode usar". */
  notaParaOrdem?: number
}

export interface EntradaPerfil {
  /** Linha `users` (ou o onboarding): tipo_pele, concerns, dor_principal, allergy_*, pregnancy_status, isotretinoina. */
  onboarding: any
  /** skin_scans.full_result do último scan, ou null. */
  scan: any
  memorias?: { type?: string; value?: string }[]
}

export interface Historico {
  /** Na estante como "tenho" há ≥ 21 dias, sem ter vindo do próprio scan, sem memória de reação. */
  usaSemReacao?: boolean
  /** Indicado pela dermatologista: parâmetro pronto, sem fonte de dado até a build ter o campo. */
  indicadoDermato?: boolean
}

const n = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
const MEMORIA_SENSIVEL = /sens[ií]vel|sensibilidade|reativ|reag|rea[cç][aã]o|irrit|ard[eê]ncia|alergi/i
const FORTE_ESCRITO = /\bforte\b|\bstrong\b|\bgrave\b|\bsevere\b/i

// Textos dos motivos: aprovados pelo produto em 09/dez/2026.
const TEXTO: Record<Exclude<CodigoRessalva, 'reacao_familia' | 'gestacao_sem_resposta' | 'medicamento'>, [string, string]> = {
  // Cânfora: aprovados pelo Felipe em 11/dez/2026.
  sensibilidade_canfora: ['Tem cânfora, que pode irritar pele sensível.', 'It has camphor, which can irritate sensitive skin.'],
  gestacao_canfora: ['Tem cânfora: na gravidez ou tentando engravidar, use só com orientação médica.', "It has camphor: if you're pregnant or trying to get pregnant, use it only with your doctor's guidance."],
  sensibilidade: ['Tem ativo forte, e sua pele é sensível: comece devagar, 2 a 3 vezes por semana.', 'It has a strong active and your skin is sensitive: start slowly, 2 to 3 times a week.'],
  sensibilidade_fragrancia: ['Tem fragrância, que pode irritar pele sensível.', 'It has fragrance, which can irritate sensitive skin.'],
  sensibilidade_oleo: ['Tem óleo essencial, que pode irritar pele sensível.', 'It has essential oils, which can irritate sensitive skin.'],
  sensibilidade_alcool: ['Tem álcool no começo da fórmula, que pode ressecar e irritar.', 'It has alcohol high in the formula, which can dry and irritate.'],
  barreira_leve: ['Sua barreira está um pouco fragilizada; este produto pode arder agora.', 'Your skin barrier is a bit weakened; this product may sting right now.'],
  tipo_pele: ['A textura dele é pensada para outro tipo de pele.', 'Its texture is made for a different skin type.'],
  fototipo: ['Na sua pele, glicólico e vitamina C pura pedem protetor todo dia para não manchar.', 'On your skin, glycolic acid and pure vitamin C need daily sunscreen to avoid dark spots.'],
  inflamacao: ['Com espinhas inflamadas, esfoliar forte pode piorar.', 'With inflamed breakouts, strong exfoliation can make it worse.'],
  contraindicacao_scan: ['Tem um ingrediente que seu scan pediu para evitar agora.', 'It has an ingredient your scan asked you to avoid for now.'],
}

// Texto aprovado pelo Felipe em 10/dez/2026: retinoide ou ácido esfoliante sem nenhuma ressalva.
export const TEXTO_COMECE_DEVAGAR: [string, string] = ['Tem ativo forte: comece devagar, 2 a 3 vezes por semana.', 'It has a strong active: start slowly, 2 to 3 times a week.']
export const NOTA_MAXIMA_ATIVO_FORTE = 90
// Ácido esfoliante que conta para "comece devagar" e para a contraindicação de ácido do scan (11/dez/2026): AHA ou
// salicílico ANTES da linha de ~1% (depois dela é traço ou ajuste de pH). Salicilato de betaína sozinho é salicílico
// fraco: vale para o benefício, não para estas duas regras. Retinoide conta em qualquer posição (age abaixo de 1%).
// Ativo forte nas ressalvas (pele sensível, barreira): ácido e vitamina C pura só antes da linha de ~1%; retinoide e
// peróxido em qualquer posição (11/dez/2026).
const SO_ANTES_DA_LINHA: AtivoId[] = ['aha', 'salicilico', 'vitc_pura']
const forteConta = (f: Ficha, a: AtivoId) => ATIVOS[a].forte && (!SO_ANTES_DA_LINHA.includes(a) || f.ativosAltos.includes(a))
const acidoAlto = (f: Ficha) => f.ativosAltos.includes('aha') || (f.ativosAltos.includes('salicilico') && !f.salicilicoFraco)

// Item da lista de contraindicações do scan (texto livre, em português) → como achar no produto.
// Fragrância pedida pelo scan de rosto ("produtos_com_alta_fragrancia"): conta só para pele sensível ou
// com reação declarada E com a fragrância antes da linha de ~1% (decisão de 09/dez/2026).
const CONTRA_FRAGRANCIA = /fragr|perfum|parfum/
const CONTRA_IRRITANTE: [RegExp, (f: Ficha) => boolean][] = [
  [/oleo(s)? essenci|essential oil/, (f) => f.oleoEssencial],
  [/alcool|alcohol/, (f) => f.alcoolAlto],
  [/hidroquinon|hydroquinon/, (f) => f.hidroquinona],
  [/abrasiv|esfoliantes? fisicos?|esfoliacao fisica|scrub/, (f) => f.abrasivo],
  // Scan contraindica ácido esfoliante ("acidos_esfoliantes_alta_concentracao", "..._sem_supervisao") e o
  // produto tem AHA ou BHA: a concentração não é conhecida, então vira ressalva (10/dez/2026).
  [/acidos?[ _]esfoliantes?/, (f) => acidoAlto(f)],
]

/** O produto tem algum item da lista de contraindicações do scan? (só o que dá para achar nele) */
export function contraDoScanNoProduto(contra: unknown, f: Ficha, sensivel = false): string | null {
  // O scan grava códigos com sublinhado ("esfoliantes_fisicos"): vira espaço antes de comparar (10/dez/2026).
  const itens = (Array.isArray(contra) ? contra : typeof contra === 'string' ? contra.split(/[,;]/) : []).map((c) => n(String(c ?? '').replace(/_/g, ' '))).filter(Boolean)
  for (const c of itens) {
    if (CONTRA_FRAGRANCIA.test(c)) { if (sensivel && f.fragranciaAlta) return c; continue }
    const ativos = detectarAtivos(c)
    if (ativos.some((a) => f.ativos.includes(a))) return c
    if (CONTRA_IRRITANTE.some(([re, tem]) => re.test(c) && tem(f))) return c
    if (f.itens.length && c.length >= 5 && f.itens.some((i) => i === c || i.includes(c))) return c
  }
  return null
}

const ehSensivel = (onb: any, scan: any, memorias: { type?: string; value?: string }[]) =>
  ['sensitive', 'reaction'].includes(String(onb?.allergy_type ?? '')) || scan?.rosacea?.present === true ||
  memorias.some((m) => ['sensitivity', 'product_reaction', 'allergy'].includes(String(m?.type ?? '')) || MEMORIA_SENSIVEL.test(String(m?.value ?? '')))

export function notaRegua(f: Ficha, e: EntradaPerfil, h: Historico = {}, idioma: 'pt' | 'en' = 'pt'): NotaRegua {
  const en = idioma === 'en'
  const onb = e.onboarding ?? {}
  const scan = e.scan ?? null
  const memorias = e.memorias ?? []
  const status = String(onb.pregnancy_status ?? '').trim()
  const gestanteDeclarada = GRAVIDEZ.includes(status)
  const semRespostaGestacao = !status
  const perfil = perfilMotor(scan, onb, memorias)
  // Gestação só pelo que ela respondeu (o motor conta perfil incompleto como gestante; a régua não).
  perfil.gravida = gestanteDeclarada
  perfil.alergiaCorta = [] // reação: pela regra abaixo, por ingrediente
  const base = { beneficio: 0, motivos: [] as MotivoRegua[], trata: [] as Dor[], protecao: null, estimada: f.estimada, versao: REGUA_VERSAO }

  // ── 1. Bloqueios ─────────────────────────────────────────────────────────
  let bloqueio: NotaRegua['bloqueio'] = null
  for (const a of f.ativos) {
    const m = bloqueioDeSeguranca(a, perfil, () => true)
    if (!m || m === 'sem_produto' || m === 'alergia') continue
    // Vitamina C pura de traço (depois da linha de ~1%) não dispara isotretinoína (11/dez/2026). As outras travas
    // (gestação, isotretinoína com ácido, barreira, rosácea) seguem olhando a lista inteira.
    if (m === 'isotretinoina' && (!ATIVOS[a].forte || (a === 'vitc_pura' && !f.ativosAltos.includes(a)))) continue
    bloqueio = { motivo: m, ativo: a }; break
  }
  if (!bloqueio && gestanteDeclarada && (f.hidroquinona || f.kojico)) bloqueio = { motivo: 'gravidez', ativo: null }
  // Remédio de receita (igual à conferência do scan e ao lote; inclui hidroquinona, decisão de 09/dez/2026):
  // gestante declarada → evitaria; isotretinoína com retinoide/peróxido → evitaria; senão "com ressalva".
  const textoRemedio = ` ${n(`${f.nome ?? ''} ${f.texto}`)} `
  const remedio = ehMedicamento(textoRemedio) || f.hidroquinona
  if (!bloqueio && gestanteDeclarada) { const r = remedioQueEvitaGravidez(textoRemedio, en); if (r) bloqueio = { motivo: 'gravidez', ativo: null, nome: r } }
  if (!bloqueio && perfil.isotretinoina) { const r = remedioForte(textoRemedio, en); if (r) bloqueio = { motivo: 'isotretinoina', ativo: null, nome: r } }
  // Reação: sem "forte" escrito, vale como leve (só o ingrediente; a família vira ressalva).
  const descr = String(onb.allergy_description ?? '')
  const forte = FORTE_ESCRITO.test(descr)
  const reacoes = lerReacoes(descr).map((r) => (forte ? r : { ...r, intensidade: 'leve' as const, revisarDermato: false }))
  const reacao = avaliarProduto({ ativos: f.ativos, texto: f.texto }, reacoes)
  if (!bloqueio && reacao?.tipo === 'bloqueia') bloqueio = { motivo: 'alergia', ativo: f.ativos[0] ?? null, reacao }
  // Indicado pela dermatologista: barreira e rosácea viram aviso; gravidez, isotretinoína e reação continuam.
  if (bloqueio && h.indicadoDermato && (bloqueio.motivo === 'barreira' || bloqueio.motivo === 'rosacea')) bloqueio = null
  if (bloqueio) return { ...base, veredito: 'evitaria', nota: NOTA_BLOQUEIO[bloqueio.motivo] ?? 15, bloqueio }

  // ── 2. Benefício ─────────────────────────────────────────────────────────
  const principal: Dor | null = perfil.marcadas[0] ?? perfil.doScan[0] ?? null
  const secundarias = [...new Set([...perfil.marcadas.slice(1), ...perfil.doScan])].filter((d) => d !== principal)
  const fator = (a: AtivoId) => (f.ativosAltos.includes(a) ? 1 : 0.5) * (f.enxague ? 0.5 : 1)
  const forca = (d: Dor) => Math.max(0, ...f.ativos.filter((a) => DOR_ATIVOS[d]?.includes(a)).map(fator))
  const trata: Dor[] = []
  let beneficio = 0
  if (principal && forca(principal) > 0) { beneficio += PESOS.trataPrincipal * forca(principal); trata.push(principal) }
  let sec = 0
  for (const d of secundarias) if (forca(d) > 0) { sec += PESOS.trataSecundaria * forca(d); trata.push(d) }
  beneficio += Math.min(PESOS.maxSecundarias, sec)
  // Hidratante trata ressecamento por natureza (não só pelo ativo da tabela).
  if ((f.categoria === 'hidratante' || f.categoria === 'olhos') && !trata.includes('Ressecamento')) {
    if (principal === 'Ressecamento') { beneficio += PESOS.trataPrincipal * PESOS.hidratanteRessecamento; trata.push('Ressecamento') }
    else if (secundarias.includes('Ressecamento')) { beneficio += PESOS.trataSecundaria; trata.push('Ressecamento') }
  }
  // Protetor quando a principal é manchas (prevenção é tratamento).
  if (f.categoria === 'protetor' && principal === 'Manchas' && !trata.includes('Manchas')) { beneficio += PESOS.protetorManchas; trata.push('Manchas') }
  const tipo = n(onb.tipo_pele || scan?.skin_type_detected || '')
  const oposto = !f.enxague && ((f.pesado && /oleos|mista/.test(tipo)) || ((f.argila || f.alcoolAlto) && /seca/.test(tipo)))
  if (['limpeza', 'hidratante', 'protetor'].includes(f.categoria) && !oposto) beneficio += PESOS.basicoAdequado
  beneficio = Math.min(25, Math.round(beneficio))

  // ── 3. Ressalvas (só com o dado dela) ────────────────────────────────────
  const motivos: MotivoRegua[] = []
  const add = (codigo: Exclude<CodigoRessalva, 'reacao_familia' | 'gestacao_sem_resposta' | 'medicamento'>, pontos: number) =>
    motivos.push({ codigo, pontos, texto: TEXTO[codigo][en ? 1 : 0] })
  const k = f.enxague ? 0.5 : 1
  const sensivel = ehSensivel(onb, scan, memorias)
  const fortes = f.ativos.filter((a) => forteConta(f, a))
  if (sensivel && fortes.length) add('sensibilidade', PESOS.sensForte * k)
  if (sensivel && f.fragrancia) add('sensibilidade_fragrancia', PESOS.sensFragrancia * k)
  if (sensivel && f.oleoEssencial) add('sensibilidade_oleo', PESOS.sensOleoEssencial * k)
  if (sensivel && f.alcoolAlto) add('sensibilidade_alcool', PESOS.sensAlcool * k)
  // Cânfora (decisão do Felipe em 11/dez/2026): "com ressalva", nunca "evitaria". Lactante fica de fora.
  // No enxágue, igual ao óleo essencial: só tira pontos (abaixo, `soNota`).
  if (sensivel && f.canfora) add('sensibilidade_canfora', PESOS.sensCanfora * k)
  if (f.canfora && (status === 'pregnant' || status === 'trying')) add('gestacao_canfora', PESOS.gestacaoCanfora * k)
  const barreiraLeve = scan?.barrier_status === 'levemente_comprometida' || scan?.skin_hydration === 'desidratada'
  if (barreiraLeve && (fortes.length || f.alcoolAlto || (f.fragrancia && !f.enxague))) add('barreira_leve', PESOS.barreiraLeve * k)
  if (oposto) add('tipo_pele', PESOS.tipoOposto)
  if (['IV', 'V', 'VI'].includes(String(scan?.skin_phototype ?? '')) && (f.ativosAltos.includes('vitc_pura') || f.ativosAltos.includes('aha'))) add('fototipo', PESOS.fototipo)
  if (/moderad|grave|sever/i.test(String(scan?.acne?.severity ?? '')) && (f.abrasivo || (!f.enxague && f.ativosAltos.includes('aha')))) add('inflamacao', PESOS.inflamacao)
  if (contraDoScanNoProduto(scan?.contraindicacoes, f, sensivel)) add('contraindicacao_scan', PESOS.contraScan)
  if (reacao?.tipo === 'ressalva') motivos.push({ codigo: 'reacao_familia', pontos: PESOS.reacaoFamilia, texto: textoReacao(reacao, en) })
  if (remedio) motivos.push({ codigo: 'medicamento', pontos: PESOS.medicamento, texto: en ? 'Use it as your dermatologist prescribed.' : 'Use como seu dermatologista orientou.' })
  // Sem resposta de gestação (diverge da regra 9 do CLAUDE.md, decisão do Felipe em 09/dez/2026).
  if (semRespostaGestacao && (f.ativos.some((a) => ['retinoide', 'salicilico', 'peroxido'].includes(a)) || f.hidroquinona)) {
    motivos.push({ codigo: 'gestacao_sem_resposta', pontos: PESOS.gestacaoSemResposta, texto: en ? AVISO_GESTACAO_SEM_RESPOSTA_EN : AVISO_GESTACAO_SEM_RESPOSTA })
  }

  // ── 4. Histórico: já usa sem reação / indicado pela dermatologista ──────
  let protecao: NotaRegua['protecao'] = null
  if (h.indicadoDermato || h.usaSemReacao) {
    const tolerados = motivos.filter((m) => /^sensibilidade|^tipo_pele$|^fototipo$|^barreira_leve$/.test(m.codigo))
    if (tolerados.length) protecao = h.indicadoDermato ? 'indicado_dermato' : 'usa_sem_reacao'
    for (const m of tolerados) motivos.splice(motivos.indexOf(m), 1)
  }

  // Óleo essencial (10/dez/2026) e cânfora (11/dez/2026) em produto de ENXÁGUE: tiram pontos, mas não viram ressalva nem mudam o veredito.
  const SO_NOTA_NO_ENXAGUE: CodigoRessalva[] = ['sensibilidade_oleo', 'sensibilidade_canfora', 'gestacao_canfora']
  const soNota = f.enxague ? motivos.filter((m) => SO_NOTA_NO_ENXAGUE.includes(m.codigo)) : []
  for (const m of soNota) motivos.splice(motivos.indexOf(m), 1)
  const desconto = soNota.reduce((s, m) => s + m.pontos, 0)

  if (!motivos.length) {
    let nota = 75 + beneficio - Math.round(desconto)
    if (h.indicadoDermato) nota = Math.max(nota, 85)
    else if (h.usaSemReacao) nota = Math.max(nota, 80)
    // Retinoide ou ácido esfoliante sem ressalva, em produto que fica na pele, para quem ainda não usa:
    // "comece devagar" e nota até 90 (10/dez/2026). Quem já usa sem reação ou foi indicada não recebe.
    const forteSemRessalva = !f.enxague && !h.indicadoDermato && !h.usaSemReacao && (f.ativos.includes('retinoide') || acidoAlto(f))
    const notaParaOrdem = Math.min(100, Math.max(75, nota))
    if (forteSemRessalva) nota = Math.min(nota, NOTA_MAXIMA_ATIVO_FORTE)
    const orientacao = forteSemRessalva ? { codigo: 'comece_devagar' as const, texto: TEXTO_COMECE_DEVAGAR[en ? 1 : 0] } : null
    return { ...base, veredito: 'pode_usar', nota: Math.min(100, Math.max(75, nota)), notaParaOrdem, beneficio, motivos, trata, bloqueio: null, protecao, orientacao }
  }
  const tirar = motivos.reduce((s, m) => s + m.pontos, 0) + desconto
  const nota = Math.round(Math.min(70, Math.max(40, 62 + beneficio * 0.4 - tirar * 0.6)))
  return { ...base, veredito: 'com_ressalva', nota, beneficio, motivos, trata, bloqueio: null, protecao }
}

// ── Já usa sem reação ───────────────────────────────────────────────────────
export const DIAS_SEM_REACAO = 21

/**
 * Ela usa o produto sem reação? Item da estante "tenho" do mesmo produto (`mesmo`), criado ou
 * marcado há ≥ 21 dias, que não veio do próprio scan, e nenhuma memória de reação que cite a
 * marca ou o nome. Função pura: quem chama traz os itens e as memórias.
 */
export function usaSemReacao(
  itens: { origem?: string | null; status?: string | null; created_at?: string | null; marcado_em?: string | null }[],
  memorias: { type?: string; value?: string }[],
  marca: string | null | undefined, nome: string | null | undefined, agora = Date.now(),
): boolean {
  const limite = agora - DIAS_SEM_REACAO * 86_400_000
  const ok = itens.some((i) => i.status === 'tenho' && !/scan/.test(String(i.origem ?? '')) &&
    Date.parse(String(i.marcado_em ?? i.created_at ?? '')) <= limite)
  if (!ok) return false
  const termos = [n(marca), n(nome)].filter((t) => t.length >= 4)
  return !memorias.some((m) => (['product_reaction', 'allergy'].includes(String(m?.type ?? '')) || /rea[cç][aã]o|reag|irrit|ard/i.test(String(m?.value ?? ''))) &&
    termos.some((t) => n(m?.value).includes(t)))
}
