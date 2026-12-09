// ─────────────────────────────────────────────────────────────────────────────
// Repetir um envio que caiu por rede, antes de mostrar erro (lote do "Montar minha
// rotina", 09/dez/2026: ~3% dos lotes falhavam no upload por rede).
//
// Só repete o que pode ter sido passageiro: sem resposta (rede/tempo esgotado) ou
// erro do servidor (5xx, 408, 429). Erro de pedido (400, 401, 403…) não muda tentando
// de novo e sai na hora. Sem dependência do app: testado em reenvioRede_test.ts.
// ─────────────────────────────────────────────────────────────────────────────

/** Esperas antes da 2ª e da 3ª tentativa (ms). 3 tentativas no total. */
export const ESPERAS_REENVIO_MS = [800, 2000];

function statusDe(e: any): number | null {
  const n = Number(e?.status ?? e?.statusCode);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Vale tentar de novo? (rede, tempo esgotado ou servidor) */
export function ehFalhaPassageira(e: unknown): boolean {
  const err = e as any;
  if (!err) return false;
  const st = statusDe(err);
  if (st !== null) return st >= 500 || st === 408 || st === 429;
  // Sem status HTTP: não chegou resposta (StorageUnknownError, TypeError do fetch…).
  if (err.name === 'StorageUnknownError' || err.name === 'TypeError' || err.name === 'AbortError') return true;
  return /network|rede|timed? ?out|tempo|fetch|conex|connection|offline/i.test(String(err.message ?? err));
}

/**
 * O arquivo já está no bucket? Numa repetição, o envio anterior pode ter chegado e só
 * a resposta se perdeu: o bucket recusa o mesmo caminho de novo (upsert desligado).
 */
export function ehJaExiste(e: unknown): boolean {
  const err = e as any;
  if (!err) return false;
  if (String(err.statusCode) === '409' || String(err.statusCode) === 'Duplicate' || err.status === 409) return true;
  return /already exists|duplicate/i.test(String(err.message ?? ''));
}

/**
 * Roda `enviar` até 3 vezes. Repete só falha passageira; na repetição, "já existe"
 * conta como enviado. Devolve quantas tentativas foram (1 = de primeira).
 */
export async function enviarComReenvio(
  enviar: () => Promise<void>,
  esperas: number[] = ESPERAS_REENVIO_MS,
  dormir: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      await enviar();
      return i + 1;
    } catch (e) {
      if (i > 0 && ehJaExiste(e)) return i + 1;
      if (i >= esperas.length || !ehFalhaPassageira(e)) throw e;
      await dormir(esperas[i]);
    }
  }
}
