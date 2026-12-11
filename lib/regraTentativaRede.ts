// Quantas vezes tentar de novo uma chamada que falhou (1.69, scan de pele do onboarding).
// "Network request failed" no `scan_failed` (contexto onboarding_rapida): a internet cai por
// alguns segundos e as 2 tentativas com 2 s de intervalo caíam juntas. Agora, erro de REDE tenta
// até 4 vezes, esperando 2 s, 4 s e 8 s (~14 s a mais, com a barra de progresso andando: ela não
// percebe). Outro erro (HTTP, resposta fora do formato) continua com 2 tentativas.
// Sem React Native: testado em `lib/regraTentativaRede_test.ts` (Deno).

export const MAX_TENTATIVAS_REDE = 4;
export const MAX_TENTATIVAS_OUTRO = 2;

/** O fetch do React Native rejeita com TypeError "Network request failed" quando não há rede. */
export function ehErroDeRede(e: unknown): boolean {
  const msg = String((e as { message?: unknown })?.message ?? e ?? '');
  return /network request failed|network connection was lost|internet connection appears to be offline|timed out/i.test(msg);
}

/** Espera (ms) antes da próxima tentativa, ou `null` = desistir. `tentativa` é a que acabou de falhar (1, 2…). */
export function esperaAntesDeTentarDeNovo(tentativa: number, erroDeRede: boolean): number | null {
  const max = erroDeRede ? MAX_TENTATIVAS_REDE : MAX_TENTATIVAS_OUTRO;
  if (tentativa >= max) return null;
  return erroDeRede ? 2000 * 2 ** (tentativa - 1) : 2000;
}
