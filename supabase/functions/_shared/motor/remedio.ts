// Remédio de receita (tretinoína, adapaleno, peróxido de benzoíla, hidroquinona, antibiótico
// tópico), reconhecido também só pelo nome comercial: sem a lista de ingredientes, o detector
// de ativos não vê o retinoide nem o peróxido. Usado pelo lote (casa.ts) e pela conferência do
// scan (analisar-produto/conferir.ts), dez/2026.
//
// Todas as funções recebem texto já normalizado (minúsculas, sem acento).
// "Pró-Adapaleno" (adapalenato de oleíla) é cosmético: o "pro" antes não é remédio.

export const MEDICAMENTO = /((?<!pro[- ]?)\badapalene\b|(?<!pro[- ]?)\badapaleno\b|tretino|isotretino|benzoyl peroxide|peroxido de benzoila|hydroquinone|hidroquinona|clindamic|eritromic|erythromyc|\bepiduo\b|\bvitacid\b|\bdifferin\b|\badacne\b|\bderiva\b|retin-a\b|\bvitanol\b|\bbenzac ac\b|\bacnase\b|\bsolugel\b|\bclindoxyl\b|\bdalacin\b|\bclinagel\b|\bstieva\b)/

const REMEDIO_RETINOIDE = /(tretino|isotretino|(?<!pro[- ]?)\badapalen|\bepiduo\b|\bvitacid\b|\bdifferin\b|\badacne\b|\bderiva\b|retin-a\b|\bvitanol\b|\bstieva\b)/
const REMEDIO_PEROXIDO = /(benzoyl peroxide|peroxido de benzoila|\bepiduo\b|\bbenzac ac\b|\bacnase\b|\bsolugel\b|\bclindoxyl\b)/
const REMEDIO_HIDROQUINONA = /(hydroquinone|hidroquinona)/

export const ehMedicamento = (texto: string) => MEDICAMENTO.test(texto)

/** Remédio com retinoide ou peróxido (o que não entra com isotretinoína): o nome do ativo, ou null. */
export function remedioForte(texto: string, en = false): string | null {
  if (!ehMedicamento(texto)) return null
  if (REMEDIO_RETINOIDE.test(texto)) return en ? 'a retinoid (tretinoin or adapalene)' : 'retinoide (tretinoína ou adapaleno)'
  if (REMEDIO_PEROXIDO.test(texto)) return en ? 'benzoyl peroxide' : 'peróxido de benzoíla'
  return null
}

/** Remédio que se evita na gravidez, amamentação e tentativa: o nome do ativo, ou null. */
export function remedioQueEvitaGravidez(texto: string, en = false): string | null {
  if (!ehMedicamento(texto)) return null
  return remedioForte(texto, en) ?? (REMEDIO_HIDROQUINONA.test(texto) ? (en ? 'hydroquinone' : 'hidroquinona') : null)
}
