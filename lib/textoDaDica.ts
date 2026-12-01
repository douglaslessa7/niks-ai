// Uma dica da rotina como texto, venha como vier. Puro, para testar no Deno.
//
// Por quê (erros_app, 30/nov/2026, 1.66 (3): 6 erros de 4 usuárias na tela Rotina):
// `parseCronograma` fazia `raw.matchAll(...)` e quebrava com "undefined is not a function"
// quando `dicas[4]` não era texto. O caminho de reserva do store (`storeDicas`) passa
// `introduction_schedule` cru — a IA às vezes devolve lista ou objeto em vez de frase.
// Texto passa; lista de textos vira uma frase só; objeto junta os textos dos valores; o resto
// é "sem dica" (a seção some, a tela não cai).

export function textoDaDica(v: unknown): string | null {
  if (typeof v === 'string') return v.trim() ? v : null;
  if (Array.isArray(v)) {
    const partes = v.map((x) => textoDaDica(x)).filter((x): x is string => !!x);
    return partes.length ? partes.join(' ') : null;
  }
  if (v && typeof v === 'object') {
    const partes = Object.values(v as Record<string, unknown>).map((x) => textoDaDica(x)).filter((x): x is string => !!x);
    return partes.length ? partes.join(' ') : null;
  }
  return null;
}
