// Compra que deu "falhou" e a Apple aprovou depois (caso real de 09/dez/2026, 1.69).
// A folha da Apple devolveu "falhou" (aprovação no app do banco com o NIKS em segundo plano) e a
// Apple aprovou ~20 s depois. O app nunca conferiu de novo: ela ficou ~9 h com cadeado.
// Regra: depois de um `transactionFail`, por até 10 min, o app confere a compra de novo sempre
// que volta para a frente, e também 20 s e 60 s depois da falha (ela pode nem sair do app).
// Sem React Native: testada em `lib/regraCompraFalhou_test.ts` (Deno).

export const JANELA_RECONFERIR_MS = 10 * 60 * 1000;
/** Conferências com o app aberto, contadas a partir da falha. */
export const RECONFERIR_APOS_MS = [20_000, 60_000];

/** Ainda vale reconferir? Só dentro dos 10 min depois da última falha. */
export function dentroDaJanela(falhouEm: number | null, agora: number): boolean {
  return falhouEm !== null && agora >= falhouEm && agora - falhouEm <= JANELA_RECONFERIR_MS;
}

/**
 * A conferência libera? O mesmo critério da espera "Estamos confirmando" (lib/esperaCompra.ts):
 * o portão confirmou (Superwall ativo ou servidor), ou o servidor achou a compra deste aparelho
 * (com conta: e ela é assinante). Nunca libera por tempo.
 */
export function compraAprovada(
  portao: { confirmado: boolean } | null,
  servidor: { confirmado: boolean; assinante?: boolean } | null,
): 'portao' | 'servidor' | null {
  if (portao?.confirmado) return 'portao';
  if (servidor?.confirmado && (servidor.assinante === undefined || servidor.assinante)) return 'servidor';
  return null;
}
