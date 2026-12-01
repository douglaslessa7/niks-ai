// ─────────────────────────────────────────────────────────────────────────────
// Produtos de casa do pós-compra v2 (30/nov/2026): regra do SERVIDOR para os +20 NIKS Points
// por produto. Puro (sem rede) — testado em produtosCasa_test.ts.
//
//   • `identificar-produto-casa` (antes da conta, na hora da foto): decide ok / repetido /
//     nao_skincare / nao_reconhecido e só guarda em `pos_compra_produtos` o que pontua.
//   • `cartas` → `boas_vindas` (depois da conta): recebe os ids, fica só com os válidos
//     (desta conta ou ainda sem dona, até 7 dias, skincare) e UM por produto, até 7, e o banco
//     (`boas_vindas_com_produtos`) credita e marca os ids como usados — um id nunca vale duas vezes.
// "Mesmo produto" = cópia da regra de _shared/scanCutout.ts (a do lote e da estante; o app usa
// lib/productMatch.ts). Copiada e não importada: o scanCutout puxa o imagescript (pesado).
// Mudou lá, mude aqui.
// ─────────────────────────────────────────────────────────────────────────────

/** Teto de produtos pontuados (= limite de fotos do lote no app). */
export const PRODUTOS_CASA_MAX = 7
export const VALIDADE_PRODUTO_CASA_MS = 7 * 24 * 60 * 60 * 1000

export function norm(s?: string | null): string {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim()
}
function tokens(s: string): Set<string> {
  return new Set(s.split(' ').filter((t) => t.length > 1))
}
function sameBrand(a: string, b: string): boolean {
  if (!a || !b) return false
  return a === b || a.includes(b) || b.includes(a)
}
function sameName(a: string, b: string): boolean {
  if (!a || !b) return false
  if (a === b) return true
  const A = tokens(a), B = tokens(b)
  if (A.size < 2 || B.size < 2) return false
  let inter = 0
  A.forEach((t) => { if (B.has(t)) inter++ })
  return inter / (A.size + B.size - inter) >= 0.85
}

type MarcaNome = { marca?: string | null; nome?: string | null }
export function mesmoProduto(a: MarcaNome, b: MarcaNome): boolean {
  return sameBrand(norm(a.marca), norm(b.marca)) && sameName(norm(a.nome), norm(b.nome))
}

export function ehSkincare(categoria?: string | null, corpo?: boolean | null): boolean {
  return !!categoria && categoria !== 'outro' && corpo !== true
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Ids vindos do app: só UUIDs, sem repetir, no máximo `max`. null = não veio a lista. */
export function idsDoCorpo(v: unknown, max = 20): string[] | null {
  if (!Array.isArray(v)) return null
  const ids: string[] = []
  for (const x of v) {
    if (typeof x === 'string' && UUID.test(x) && !ids.includes(x.toLowerCase())) ids.push(x.toLowerCase())
    if (ids.length >= max) break
  }
  return ids
}

export type IdentProduto = { marca: string | null; nome: string | null; categoria: string; corpo: boolean }
export type DecisaoIdent =
  | { status: 'nao_reconhecido' }
  | { status: 'nao_skincare' | 'repetido' | 'ok'; marca: string; nome: string; categoria: string; corpo: boolean }

/** Na hora da foto. `ja` = linhas dos produtos já aceitos neste aparelho (ids que o app mandou). */
export function decidirIdentificacao(ident: IdentProduto | null, ja: MarcaNome[]): DecisaoIdent {
  if (!ident || !ident.marca?.trim() || !ident.nome?.trim()) return { status: 'nao_reconhecido' }
  const base = { marca: ident.marca.trim(), nome: ident.nome.trim(), categoria: ident.categoria, corpo: ident.corpo }
  if (ja.some((j) => mesmoProduto(j, base))) return { status: 'repetido', ...base }
  if (!ehSkincare(ident.categoria, ident.corpo)) return { status: 'nao_skincare', ...base }
  return { status: 'ok', ...base }
}

export type LinhaProdutoCasa = {
  id: string; marca: string; nome: string; categoria: string; corpo: boolean
  criado_em: string; resgatado_por: string | null
}

/** No crédito: os ids que valem ponto para esta conta, um por produto, até 7 (o mais antigo de
 *  cada produto fica). Ids de outra conta, vencidos ou que não são skincare não entram. */
export function distintosPontuaveis(linhas: LinhaProdutoCasa[], uid: string, agoraMs: number): string[] {
  const validas = linhas
    .filter((l) => (l.resgatado_por == null || l.resgatado_por === uid)
      && agoraMs - Date.parse(l.criado_em) <= VALIDADE_PRODUTO_CASA_MS
      && Date.parse(l.criado_em) <= agoraMs + 60_000
      && ehSkincare(l.categoria, l.corpo))
    .sort((a, b) => Date.parse(a.criado_em) - Date.parse(b.criado_em))
  const ficam: LinhaProdutoCasa[] = []
  for (const l of validas) {
    if (!ficam.some((f) => mesmoProduto(f, l))) ficam.push(l)
    if (ficam.length >= PRODUTOS_CASA_MAX) break
  }
  return ficam.map((l) => l.id)
}
