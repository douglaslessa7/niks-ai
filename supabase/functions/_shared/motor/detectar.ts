// Motor da rotina v2 — acha os ativos do vocabulário do motor num TEXTO (nome do passo,
// ingrediente, ativos lidos pela IA num scan). Devolve TODOS os que aparecerem, para a
// conferência pegar um ativo forte que a IA tenha colocado por conta própria (ex.:
// "Gel de Limpeza com Ácido Salicílico").

import type { AtivoId } from './ativos.ts'

const norm = (s: string) => ` ${s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')} `

// Ordem importa só para o que vem antes no texto; todos os que casarem entram.
const REGRAS: [AtivoId, RegExp][] = [
  // Bakuchiol é a alternativa segura ao retinol: "bakuchiol (alternativa ao retinol)" não é retinoide.
  ['retinoide', /(retinol|retinal|retinaldeido|tretinoin|retinoide|retinoid|retinil|retinyl|adapalen|tazaroten|trifaroten|hidroxipinacolona|hydroxypinacolone|granactive|\bhpr\b)/],
  ['salicilico', /(salicil|salicyl|\bbha\b|betaidroxi|\blha\b|beta[- ]hidroxi|beta[- ]hydroxy)/],
  ['aha', /(glicolic|glycolic|mandelic|latic|lactic|lactico|\baha\b|alfa[- ]hidroxi|alpha[- ]hydroxy)/],
  ['pha', /(gluconolact|\bpha\b|lactobion|polihidroxi|polyhydroxy)/],
  ['peroxido', /(peroxido de benzoila|benzoyl peroxide|\bbpo\b)/],
  ['azelaico', /(azelaic|azelaico)/],
  ['niacinamida', /(niacinamid|nicotinamid|vitamina b3|vitamin b3)/],
  ['tranexamico', /(tranexam)/],
  ['alfa_arbutin', /(arbutin)/],
  ['peptideos', /(peptide|peptideo|matrixyl|argirelin)/],
  ['ceramidas', /(ceramid)/],
  ['hialuronico', /(hialuron|hyaluron)/],
  ['cafeina', /(cafeina|caffeine)/],
]

// Filtro solar e fragrância com "salicylate" no nome NÃO são ácido salicílico (09/dez/2026:
// protetores com ethylhexyl salicylate eram barrados na gravidez). Betaine salicylate fica
// (é um BHA). Aplicar sobre texto já normalizado (minúsculo, sem acento).
// Em português (lista de site brasileiro, 09/dez/2026): "salicilato de etil-hexila/etilexila/homomentila"
// e a grafia meio traduzida "etilhexil salicilato".
const SALICILATO_DE_FILTRO = /\b(ethyl ?hexyl|octyl|homo|benzyl|methyl|butyl ?octyl|isoamyl|tridecyl|trolamine|isopropyl) ?salicylat\w*|\b(etil[- ]?hexil|etilexil|octil|homomentil|benzil|metil) ?salicilat\w*|\b(octisalat|homosalat|homossalat|octissalat)\w*|\bsalicilato de (etil[- ]?hexila|etilhexila|etilexila|octila|benzila|metila|isoamila|trolamina|homomentila)\b/g
export const semSalicilatoDeFiltro = (t: string) => t.replace(SALICILATO_DE_FILTRO, ' ')

// Vitamina C: derivado (SAP, MAP, ascorbil glucosídeo, THD, etil ascórbico) não é forte;
// "vitamina C" sem dizer qual conta como PURA (forte) — escolha conservadora.
const VITC = /(vitamina c|vit\.? c\b|vitamin c|ascorb)/
const VITC_DERIVADO = /(ascorbil|ascorbyl|fosfato|phosphate|glucosid|glicosid|\bsap\b|\bmap\b|\bthd\b|tetra-?hexil|tetrahexyl|etil ascorb|ethyl ascorb|3-o-ethyl|3-o-etil|estavel|estabiliz|derivad|stable|derivative)/
// Ácido ascórbico puro escrito (o etil ascórbico é derivado e é visto antes).
const VITC_ETIL = /(etil ascorb|ethyl ascorb|3-o-ethyl|3-o-etil)/
const VITC_PURA = /(\bl-?ascorbic acid|\bascorbic acid|acido l?-?ascorbico)/
// "Ascorbic Acid Polypeptide" (vitamina C ligada a peptídeo) é derivado, não pura (11/dez/2026).
const VITC_PEPTIDEO = /ascorbic acid poly?peptide|acido ascorbico poli?peptideo|polipeptideo de acido ascorbico/

/**
 * Vitamina C por ingrediente (10/dez/2026): cada item da lista é olhado sozinho. Ácido ascórbico em
 * qualquer item → pura, mesmo que outro item seja derivado ou tenha "glucoside"/"phosphate"
 * (decyl glucoside, sodium phosphate). Só "vitamina C", sem forma em nenhum item → pura (escolha conservadora).
 * Texto único com vírgulas é separado nas vírgulas fora de parênteses.
 */
function vitaminaC(textos: string[]): AtivoId | null {
  const itens = textos.flatMap((x) => x.split(/[;,](?![^(]*\))/)).map((x) => x.trim()).filter(Boolean)
  let derivado = false, generica = false
  for (const i of itens) {
    if (!VITC.test(i)) continue
    if (VITC_ETIL.test(i)) derivado = true
    else if (VITC_PURA.test(i) && !VITC_PEPTIDEO.test(i)) return 'vitc_pura'
    else if (VITC_DERIVADO.test(i) || VITC_PEPTIDEO.test(i)) derivado = true
    else generica = true
  }
  // Só "vitamina C" (nome do produto, leitura sem forma) com um derivado escrito em outro item → derivado.
  return derivado ? 'vitc_derivado' : generica ? 'vitc_pura' : null
}

export function detectarAtivos(...textos: (string | null | undefined)[]): AtivoId[] {
  let t = semSalicilatoDeFiltro(norm(textos.filter(Boolean).join(' ')))
  if (t.includes('bakuchiol')) t = t.replace(/(alternativa|substitut\w*|similar|parecid\w*)[^,.;()]*?retin\w*/g, ' ')
  const out = new Set<AtivoId>()
  for (const [id, re] of REGRAS) if (re.test(t)) out.add(id)
  const vc = vitaminaC(textos.filter(Boolean).map((x) => norm(String(x))))
  if (vc) out.add(vc)
  // "Ácido hialurônico" não é ácido esfoliante; "ácido" sozinho não dispara nada.
  return [...out]
}
