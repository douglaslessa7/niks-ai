// Plano (anual / mensal) pelo id do produto da loja. Puro (sem React Native), testado em
// lib/paywallFlow_test.ts. Usado pela boas-vindas "Você entrou" (`(onboarding)/bv-entrou.tsx`).
//
// 28/nov/2026: os ids não seguem um padrão só — `br.com.niksai.app.anual.149`,
// `br.com.niksai.app.mensal.v2`, `br.com.niksai.app.anual.99`, mas também
// `com.niksai.anual129` (sem o ponto depois de "anual"). Antes, só `.anual.`/`.mensal.` contavam
// e o anual 129,90 ficava sem plano na tela.

export type Plano = 'anual' | 'mensal' | null;

/** `null` = id desconhecido (nunca um plano chutado). */
export function planoDoProduto(id: string | null | undefined): Plano {
  if (!id) return null;
  // Um segmento do id que COMEÇA com "anual"/"mensal" (ex.: `anual`, `anual129`, `mensal`).
  if (/(^|\.)anual/i.test(id)) return 'anual';
  if (/(^|\.)mensal/i.test(id)) return 'mensal';
  return null;
}
