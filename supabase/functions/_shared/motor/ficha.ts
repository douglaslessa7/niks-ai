// Ficha do produto para a RÉGUA da nota (dez/2026, atrás da chave `nota_regua_config`).
//
// Lê o produto a partir da LISTA de ingredientes (INCI) quando ela existe, ou dos ativos
// lidos pela IA / códigos do catálogo quando não existe (nota "estimada"). É só código:
// a mesma lista dá sempre a mesma ficha.
//
// Linha de ~1%: o primeiro conservante, fragrância ou item que sempre entra abaixo de 1%
// (espessante, quelante, ajuste de pH). Ativo depois dela vale meio benefício na régua.
// Ácido lático/glicólico/málico/tartárico depois da linha é ajuste de pH, não esfoliante.

import { ativosDosCodigos, type AtivoId } from './ativos.ts'
import { detectarAtivos } from './detectar.ts'

const n = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()

export type Categoria = 'protetor' | 'limpeza' | 'hidratante' | 'serum' | 'tonico' | 'esfoliante' | 'olhos' | 'mascara' | 'outro'

export interface Ficha {
  ativos: AtivoId[]
  /** Ativos antes da linha de ~1% (concentração de tratamento). */
  ativosAltos: AtivoId[]
  fragrancia: boolean
  /** Fragrância antes da linha de ~1% (o 1º conservante, espessante ou quelante da lista). Sem lista ou sem essa linha: false. */
  fragranciaAlta: boolean
  oleoEssencial: boolean
  alcoolAlto: boolean
  pesado: boolean
  argila: boolean
  abrasivo: boolean
  hidroquinona: boolean
  kojico: boolean
  categoria: Categoria
  enxague: boolean
  /** Itens da lista, normalizados (sem os ácidos de ajuste de pH). Vazio sem lista. */
  itens: string[]
  /** Texto para procurar o ingrediente exato de uma reação (a lista, ou os ativos lidos). */
  texto: string
  /** true = sem lista: ficha pelos ativos lidos pela IA ou pelo catálogo. */
  estimada: boolean
  /** Nome do produto (para reconhecer remédio de receita pelo nome comercial: Vitacid, Epiduo...). */
  nome: string
}

/** Categoria pelo nome do produto (e a categoria do catálogo ou da IA, se houver). */
export function categoriaDoNome(nome: string, cat?: string | null): Categoria {
  const t = n(`${nome} ${cat ?? ''}`)
  if (/protetor|fps|spf|\bsun\b|solar|\buv\b|protetor_solar/.test(t)) return 'protetor'
  if (/olho|\beye\b|olheira/.test(t)) return 'olhos'
  if (/limpeza|cleans|wash|sabonete|espuma|foam|micelar|demaquil|syndet/.test(t)) return 'limpeza'
  if (/peeling|esfolia|exfol|\bpeel\b/.test(t) && !/creme|hidrat/.test(t)) return 'esfoliante'
  if (/mascara|\bmask\b/.test(t)) return 'mascara'
  if (/tonico|toner|essencia|essence/.test(t)) return 'tonico'
  if (/hidrat|creme|cream|moist|emulsao|lotion|locao|gel creme|balm|barrier|cica|epidrat|\bb5\b|repair|reparador|oclusivo/.test(t)) return 'hidratante'
  if (/serum|ampoule|ampola|booster|concentrad|shot|tratamento|vitamina c|niacinamid|retino|acido|adapal/.test(t)) return 'serum'
  return 'outro'
}

const FRAGRANCIA = /^(parfum|fragrance|perfume|aroma|fragrancia)\b|\bparfum\b|\bfragrance\b|\bfragrancia\b/
const OLEO_ESSENCIAL = /(lavandula|lavender|bergamia|limonum|aurantium|mentha|peppermint|eucalyptus|rosmarinus|rosemary|melaleuca|tea tree|cymbopogon|lemongrass|ylang|pelargonium|cinnamomum|eugenia caryophyllus).*(oil|extract)/
const ALCOOL = /^(alcohol denat\.?|alcohol|sd alcohol.*|ethanol|alcool|alcool etilico)$/
const PESADO = /^(petrolatum|paraffinum liquidum|mineral oil|butyrospermum parkii|shea butter|cocos nucifera|coconut oil|lanolin|cera alba|beeswax|theobroma cacao)/
const ARGILA = /^(kaolin|bentonite|montmorillonite|illite|caolim)/
const ABRASIVO = /(walnut shell|juglans regia shell|apricot seed|prunus armeniaca seed powder|pumice|perlite|jojoba esters|polyethylene)$/
const ABAIXO_DE_1 = /^(phenoxyethanol|methylparaben|propylparaben|sodium benzoate|potassium sorbate|ethylhexylglycerin|chlorphenesin|benzyl alcohol|caprylyl glycol|xanthan gum|carbomer|disodium edta|tetrasodium edta|trisodium ethylenediamine disuccinate|hydroxyethylcellulose|sodium hydroxide|tromethamine|triethanolamine|adenosine|allantoin|tocopherol|sodium citrate|citric acid)$/
const AJUSTE_PH = /^(lactic|glycolic|malic|tartaric) acid$/

const enxagueDe = (c: Categoria) => c === 'limpeza' || c === 'mascara'

/** Ficha a partir da lista de ingredientes (INCI). */
export function fichaDaLista(inci: string[], nome: string, categoria?: string | null): Ficha {
  const todos = (inci ?? []).map(n).filter(Boolean)
  const linha = todos.findIndex((i) => ABAIXO_DE_1.test(i) || FRAGRANCIA.test(i))
  const corte = linha < 0 ? todos.length : linha
  const itens = todos.filter((i, k) => !(k >= corte && AJUSTE_PH.test(i)))
  const top5 = todos.slice(0, 5)
  // Fragrância "alta" (09/dez/2026): antes do 1º item que só vai abaixo de 1% (a própria fragrância não conta como linha).
  // Nome com tradução entre parênteses ("Phenoxyethanol (Fenoxietanol)") também marca a linha.
  const linhaSemFragrancia = todos.findIndex((i) => ABAIXO_DE_1.test(i) || ABAIXO_DE_1.test(i.replace(/\s*\(.*?\)/g, '').trim()))
  const posFragrancia = todos.findIndex((i) => FRAGRANCIA.test(i))
  const cat = categoriaDoNome(nome, categoria)
  return {
    ativos: detectarAtivos(...itens),
    ativosAltos: detectarAtivos(...itens.slice(0, corte)), // os itens de pH tirados ficam todos depois da linha
    fragrancia: posFragrancia >= 0,
    fragranciaAlta: posFragrancia >= 0 && linhaSemFragrancia >= 0 && posFragrancia < linhaSemFragrancia,
    oleoEssencial: todos.some((i) => OLEO_ESSENCIAL.test(i) && !/hydrogenated|seed oil$/.test(i)),
    alcoolAlto: top5.some((i) => ALCOOL.test(i)),
    pesado: top5.some((i) => PESADO.test(i)),
    argila: top5.some((i) => ARGILA.test(i)),
    abrasivo: todos.some((i) => ABRASIVO.test(i)),
    hidroquinona: todos.some((i) => /hydroquinon|hidroquinon/.test(i)),
    // Kójico só o ácido, entre os 5 primeiros (o dipalmitato é derivado suave).
    kojico: top5.some((i) => /^kojic acid$|^acido kojico$/.test(i)),
    categoria: cat, enxague: enxagueDe(cat), itens, texto: itens.join(', '), estimada: false, nome,
  }
}

/**
 * Sem lista (nota "estimada"): ativos lidos pela IA (textos de `ativos_detectados`) ou códigos
 * do catálogo (`ativos_principais`), e as etiquetas de alérgeno do catálogo, se houver.
 * Sem concentração, todo ativo conta como alto.
 */
export function fichaEstimada(p: {
  nome: string; categoria?: string | null; textos?: string[] | null; codigos?: string[] | null; alergenos?: string[] | null
}): Ficha {
  const textos = (p.textos ?? []).map(String)
  const ativos = [...new Set<AtivoId>([...detectarAtivos(...textos, p.nome), ...ativosDosCodigos(p.codigos ?? [])])]
  const alerg = (p.alergenos ?? []).map(n)
  const t = n(textos.join(' '))
  const cat = categoriaDoNome(p.nome, p.categoria)
  return {
    ativos, ativosAltos: ativos,
    fragrancia: alerg.includes('fragrancia') || /fragran|parfum|perfume/.test(t),
    fragranciaAlta: false, // sem lista não dá para saber a posição
    oleoEssencial: alerg.includes('oleos_essenciais') || /oleo essencial|essential oil/.test(t),
    alcoolAlto: alerg.includes('alcool'),
    pesado: false, argila: false, abrasivo: false,
    hidroquinona: /hidroquinon|hydroquinon/.test(t),
    kojico: false,
    categoria: cat, enxague: enxagueDe(cat), itens: [], texto: n([...textos, ...(p.codigos ?? []).map((c) => String(c).replace(/_/g, ' ')), p.nome].join(', ')), estimada: true, nome: p.nome,
  }
}
