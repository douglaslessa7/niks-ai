// Compra que o aparelho não confirma (correção 2b, 26/nov/2026): o Superwall devolveu "comprou",
// mas nem ele nem o RevenueCat confirmam no aparelho. Em vez de desistir na hora, "Estamos
// confirmando seu pagamento" pergunta ao servidor (o webhook da loja chega em ~10 s, função
// `confirmar-compra`) a cada 3 s, por até 30 s. Nunca libera por tempo: só por confirmação.
//
// FONTE ÚNICA da regra e do laço, usada pelo paywall do onboarding (`paywall-soft`) e pelo
// cadeado da convidada (`components/trava/AvisoCadeado`, 1.67 (3)). Sem React Native: as
// consultas entram como parâmetro, para o teste Deno (`lib/esperaCompra_test.ts`).

export const ESPERA_CONFIRMACAO_MS = 30000;
export const INTERVALO_CONFIRMACAO_MS = 3000;

/** O que a tela mostra: nada, "Estamos confirmando" ou "Ainda não recebemos a confirmação". */
export type Confirmando = null | 'esperando' | 'falhou';

/**
 * Depois do portão (`confirmarPremiumDetalhado`) dizer NÃO: vale esperar o servidor?
 * Só numa COMPRA (restaurar não gera webhook novo), sem falha de transferência e sem a
 * compra estar ligada a outra conta (aí o servidor nunca confirmaria para esta).
 */
export function deveEsperarServidor(p: {
  tipo: 'purchased' | 'restored';
  transferenciaFalhou: boolean;
  outraConta: boolean;
}): boolean {
  return p.tipo === 'purchased' && !p.transferenciaFalhou && !p.outraConta;
}

export type RespostaServidor = { confirmado: boolean; assinante?: boolean } | null;
export type ResultadoEspera = {
  ok: boolean;
  fonte: 'portao_na_espera' | 'servidor' | null;
  ms: number;
  consultas: number;
  servidorRespondeu: boolean;
};

/**
 * A cada `intervaloMs`, por até `esperaMs`: o servidor (com conta, ele também liga a compra) e o
 * portão de sempre (o Superwall pode ficar ativo nesse meio-tempo). Para quando a tela sai
 * (`viva()` = false). `agora`/`dormir` existem só para o teste não esperar de verdade.
 */
export async function esperarConfirmacao(deps: {
  servidor: () => Promise<RespostaServidor>;
  portao: () => Promise<{ confirmado: boolean }>;
  viva: () => boolean;
  esperaMs?: number;
  intervaloMs?: number;
  agora?: () => number;
  dormir?: (ms: number) => Promise<void>;
}): Promise<ResultadoEspera> {
  const esperaMs = deps.esperaMs ?? ESPERA_CONFIRMACAO_MS;
  const intervaloMs = deps.intervaloMs ?? INTERVALO_CONFIRMACAO_MS;
  const agora = deps.agora ?? (() => Date.now());
  const dormir = deps.dormir ?? ((ms: number) => new Promise<void>((res) => setTimeout(res, ms)));
  const inicio = agora();
  let consultas = 0;
  let servidorRespondeu = false;
  while (agora() - inicio < esperaMs && deps.viva()) {
    consultas++;
    const [srv, portao] = await Promise.all([
      deps.servidor().catch(() => null),
      deps.portao().catch(() => ({ confirmado: false })),
    ]);
    if (srv) servidorRespondeu = true;
    if (portao.confirmado) return { ok: true, fonte: 'portao_na_espera', ms: agora() - inicio, consultas, servidorRespondeu };
    // Sem conta: a compra saiu deste aparelho há pouco. Com conta: ela já é assinante.
    if (srv?.confirmado && (srv.assinante === undefined || srv.assinante)) {
      return { ok: true, fonte: 'servidor', ms: agora() - inicio, consultas, servidorRespondeu };
    }
    const resta = esperaMs - (agora() - inicio);
    if (resta <= 0) break;
    await dormir(Math.min(intervaloMs, resta));
  }
  return { ok: false, fonte: null, ms: agora() - inicio, consultas, servidorRespondeu };
}
