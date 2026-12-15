// Estado EM MEMÓRIA do fluxo de cupom no paywall de onboarding.
//
// ⚠️ NUNCA persistir nada daqui. Se a usuária fechar o app, voltar depois, ou se
// algo falhar no meio, tudo isto some sozinho e o comportamento volta ao normal
// (fail closed) — o guard de assinatura de (app)/_layout.tsx reapresenta o paywall.
// Um flag que ficasse preso em ligado seria uma brecha para escapar do paywall.

// ── Supressão de USO ÚNICO da reapresentação automática do paywall ───────────
// Só existe para o fechamento causado pelo botão "TENHO CUPOM": quando fechamos o
// paywall do Superwall à mão para mostrar a tela de cupom, o onDismiss do paywall
// tentaria reapresentar. Esta supressão pula ESSA reapresentação, uma única vez.
// É consumida (lida e resetada) na próxima vez que o onDismiss rodar.
let _suppressReapresentar = false;

export function armSuppressReapresentar(): void {
  _suppressReapresentar = true;
}

/** Lê e reseta (uso único). true = a reapresentação deve ser pulada desta vez. */
export function consumeSuppressReapresentar(): boolean {
  const armed = _suppressReapresentar;
  _suppressReapresentar = false;
  return armed;
}

// ── Downsell: UMA vez por sessão ────────────────────────────────────────────
// A usuária que sai do paywall sem assinar ganha UMA segunda chance (placement
// `paywall_downsell`) — seja fechando o paywall no X, seja cancelando a folha de
// pagamento da Apple. Depois disso ela volta ao `paywall_onboarding` de sempre.
//
// ⚠️ EM MEMÓRIA, como todo o resto deste arquivo: é "uma vez por sessão", não
// "uma vez na vida". Persistir isto inverteria o risco — um flag preso em ligado
// deixaria alguém sem a oferta; e, pior, qualquer estado de paywall gravado em
// disco vira brecha para escapar do bloqueio.
//
// Não usamos o placement `transaction_abandon` do Superwall (é pago) — o
// cancelamento da folha da Apple é detectado no onPurchase do
// CustomPurchaseController (userCancelled) e cai aqui.
let _downsellShown = false;

/** true = o downsell ainda não apareceu nesta sessão. */
export function canShowDownsell(): boolean {
  return !_downsellShown;
}

export function markDownsellShown(): void {
  _downsellShown = true;
}

// ── Qual downsell: depende do paywall que ela viu (A/B do paywall_onboarding) ─
// 24/nov/2026: o `paywall_onboarding` roda um A/B entre o "Paywall OG" (268614) e o
// "Paywall OG 149" (296850, anual …anual.149). Quem saiu do OG 149 vai para o
// downsell novo (`paywall_downsell_149` → "Downsell 149", 297078: roleta → 129,90 →
// presente → 99,90); qualquer outro caso, o downsell de sempre.
//
// A comparação é pelo IDENTIFIER do paywall (o `PaywallInfo.identifier` que o
// Superwall entrega no onDismiss e no evento `transactionAbandon`), não pelo nome
// nem pelo id numérico: o identifier é fixado quando o paywall é criado e não muda
// ao renomear (o "Paywall OG" ainda carrega `teste-anual-12990-…` do nome antigo).
// ⚠️ Se o "Paywall OG 149" for DUPLICADO ou recriado, o novo terá outro identifier —
// atualizar aqui, senão as usuárias dele caem no downsell antigo (nunca sem paywall).
export const PAYWALL_OG_149_IDENTIFIER = 'example-paywall-2ac3-2026-11-24';
// 28/nov/2026: o "Novo Convidada" (292376, placement `paywall_convidada`) também vai para o
// `paywall_downsell_149` — a convidada que recusa no onboarding passa pelo mesmo funil do
// padrão. Mesmo aviso do OG 149: paywall duplicado ou recriado = outro identifier.
export const PAYWALL_CONVIDADA_IDENTIFIER = 'example-paywall-f1b2-2026-11-13';
// Android (app novo, 15/dez/2026): o app Android do Superwall tem os próprios paywalls, cópias
// do "Paywall OG 149" e do "Novo Convidada" com OUTRO identifier. Preencher aqui com o
// `identifier` das cópias quando forem criadas no Superwall (não inventar). Enquanto estiverem
// vazios, quem sai desses paywalls no Android vai para o `paywall_downsell` (outro paywall, nunca
// acesso). Os identifiers não se repetem entre os apps, então um conjunto só serve às duas
// plataformas, e o iPhone continua igual.
export const PAYWALL_OG_149_IDENTIFIER_ANDROID: string | null = null;
export const PAYWALL_CONVIDADA_IDENTIFIER_ANDROID: string | null = null;
const PAYWALLS_DOWNSELL_149: ReadonlySet<string> = new Set(
  [PAYWALL_OG_149_IDENTIFIER, PAYWALL_CONVIDADA_IDENTIFIER, PAYWALL_OG_149_IDENTIFIER_ANDROID, PAYWALL_CONVIDADA_IDENTIFIER_ANDROID]
    .filter((id): id is string => !!id),
);

/** O placement de downsell que corresponde ao paywall de onde ela saiu. */
export function downsellPlacementPara(paywallIdentifier?: string | null): string {
  return paywallIdentifier && PAYWALLS_DOWNSELL_149.has(paywallIdentifier) ? 'paywall_downsell_149' : 'paywall_downsell';
}

/** Placement de downsell (qualquer um dos dois). */
export const ehDownsell = (placement: string | null | undefined) =>
  placement === 'paywall_downsell' || placement === 'paywall_downsell_149';

/**
 * O placement a registrar quando a usuária sai do paywall SEM assinar.
 * Primeira saída da sessão → o downsell do paywall que ela viu (e marca o flag);
 * daí em diante, o normal. O flag é um só para os dois downsells.
 */
export function nextPaywallPlacement(paywallIdentifier?: string | null): string {
  if (canShowDownsell()) {
    markDownsellShown();
    return downsellPlacementPara(paywallIdentifier);
  }
  return 'paywall_onboarding';
}

// ── Ponte: quem detecta o cancelamento NÃO é quem sabe registrar placement ──
// O cancelamento da folha da Apple é visto no CustomPurchaseController (módulo,
// em `app/_layout.tsx`), que não tem acesso ao `registerPlacement` do
// `usePlacement` — e é esse hook que carrega os callbacks de fail closed
// (onSkip/onError → paywall_onboarding). Por isso o controller apenas PEDE o
// downsell; quem registra é a `paywall-soft`, que está inscrita aqui.
// Sem inscrito (paywall-soft desmontada), o pedido é descartado — e o guard de
// assinatura de (app)/_layout.tsx continua sendo a rede de segurança.
// O pedido leva o placement do downsell (`downsellPlacementPara`); sem ele (o bloco
// inativo do controller, que não sabe qual paywall estava aberto), o de sempre.
type DownsellListener = (placement: string) => void;
let _downsellListener: DownsellListener | null = null;

export function subscribeDownsellRequest(listener: DownsellListener): () => void {
  _downsellListener = listener;
  return () => {
    if (_downsellListener === listener) _downsellListener = null;
  };
}

export function requestDownsell(placement: string = 'paywall_downsell'): void {
  _downsellListener?.(placement);
}

// ── Qual placement o paywall-soft registra ao reganhar o foco ────────────────
// Setado pela tela de cupom antes de voltar: 'paywall_cupom' (cupom válido, mostra
// o plano com desconto) ou 'paywall_onboarding' (voltar/descartar, paywall normal).
// null → paywall-soft registra o padrão ('paywall_onboarding').
let _nextPlacement: string | null = null;

export function setNextPlacement(placement: string): void {
  _nextPlacement = placement;
}

/** Lê e reseta. null se nada pendente. */
export function consumeNextPlacement(): string | null {
  const p = _nextPlacement;
  _nextPlacement = null;
  return p;
}

// ── Decisões do paywall do onboarding (`(onboarding)/paywall-soft.tsx`) ──────
// 28/nov/2026: o que fazer em cada callback do Superwall sai daqui; a tela só executa
// (apresentar, ir ao pós-compra, ir ao cadastro). Fora o flag do downsell e a supressão
// deste arquivo, não há estado. Testadas em `lib/paywallFlow.test.ts`
// (`deno test --unstable-sloppy-imports lib/`).

/** O que a tela faz quando um paywall fecha (`onDismiss`). */
export type AcaoAoFechar =
  /** Fechamento causado por nós (cupom, folha da Apple): não faz nada. */
  | { tipo: 'ignorar' }
  /** Comprou ou restaurou: confirma e segue o pós-compra. Nunca abre downsell. */
  | { tipo: 'pos_compra'; compra: 'purchased' | 'restored' }
  | { tipo: 'apresentar'; placement: string }
  /** Convidada sem pagar: cria a conta e entra só no grupo. */
  | { tipo: 'cadastro_convidada'; etapa: 'paywall' | 'downsell' }
  /** A página do paywall não carregou (`webViewFailedToLoad`): conta como "não apareceu". */
  | { tipo: 'nao_apareceu' };

/**
 * O Superwall fechou o paywall porque a página dele não carregou (`PaywallInfo.closeReason`).
 * Varredura de 01/dez/2026: 17 usuárias em loop (até 643 reaberturas seguidas, nenhuma compra
 * depois). Antes, esse fechamento era tratado como um "X" e o paywall reabria na hora.
 */
export function falhouAoCarregar(closeReason?: string | null): boolean {
  return closeReason === 'webViewFailedToLoad';
}

export function decidirAoFechar(p: {
  /** `PaywallResult.type` (`purchased` | `restored` | `declined`), ou nada. */
  resultado?: string | null;
  /** `PaywallInfo.closeReason` (`manualClose`, `systemLogic`, `webViewFailedToLoad`…). */
  closeReason?: string | null;
  /** `PaywallInfo.identifier` do paywall que fechou. */
  paywallVisto?: string | null;
  /** Onboarding com código de grupo guardado e sem conta. */
  convidada: boolean;
  /** A convidada já pediu um downsell nesta tela. */
  convidadaViuDownsell: boolean;
}): AcaoAoFechar {
  // Compra e restauração PRIMEIRO, antes até da supressão (1.67 (3)): uma compra nunca pode ser
  // ignorada. Se a supressão ficou armada sem o `onDismiss` que ela esperava (o `dismiss()` do
  // cupom ou da folha da Apple falhou em silêncio), ela é descartada aqui. Antes, a supressão
  // vinha primeiro e o fechamento seguinte, MESMO sendo uma compra, virava "ignorar": ela pagava
  // e ficava no carregamento. Nunca abrem downsell.
  if (p.resultado === 'purchased' || p.resultado === 'restored') {
    consumeSuppressReapresentar();
    return { tipo: 'pos_compra', compra: p.resultado };
  }
  // A página não carregou: ela não viu nada, então não é recusa. Não gasta o downsell e não
  // reabre na hora; a tela conta a falha (`registrarFalha`) e, na 3ª seguida, mostra "Tentar
  // de novo". Uma supressão armada sem o `onDismiss` dela é descartada (como na compra).
  if (falhouAoCarregar(p.closeReason)) {
    consumeSuppressReapresentar();
    return { tipo: 'nao_apareceu' };
  }
  // Supressão (uso único): o fechamento é nosso (cupom, folha da Apple), não dela.
  if (consumeSuppressReapresentar()) return { tipo: 'ignorar' };
  if (p.convidada) {
    // Fechou o downsell, de qualquer jeito (X, arrastar, sem resultado): cadastro de
    // convidada. Nunca volta ao `paywall_convidada`.
    if (p.convidadaViuDownsell) return { tipo: 'cadastro_convidada', etapa: 'downsell' };
    // 1º fechamento sem pagar: o downsell do paywall que ela viu (Novo Convidada → 149).
    if (canShowDownsell()) {
      markDownsellShown();
      return { tipo: 'apresentar', placement: downsellPlacementPara(p.paywallVisto) };
    }
    // Downsell já usado nesta sessão (por outro caminho): como antes dele existir.
    if (p.resultado === 'declined') return { tipo: 'cadastro_convidada', etapa: 'paywall' };
    return { tipo: 'apresentar', placement: 'paywall_convidada' };
  }
  // Usuária normal: igual a antes — 1ª saída, o downsell do paywall visto; depois, o normal.
  return { tipo: 'apresentar', placement: nextPaywallPlacement(p.paywallVisto) };
}

/**
 * Cancelou a folha de pagamento da Apple (`transactionAbandon`). Devolve o downsell a pedir
 * (já marca o flag e arma a supressão do `onDismiss` que o `dismiss()` vai causar) ou `null`:
 * downsell já usado — inclusive cancelar DENTRO do downsell —, ela segue no paywall aberto.
 * Igual para a convidada e para a usuária normal.
 */
export function decidirAbandonoDaCompra(paywallVisto?: string | null): string | null {
  if (!canShowDownsell()) return null;
  const placement = downsellPlacementPara(paywallVisto);
  markDownsellShown();
  armSuppressReapresentar();
  return placement;
}

/**
 * O paywall pedido não apareceu (`onSkip`, `onError`, `register` que lança). Convidada que já
 * pediu o downsell vai ao cadastro de convidada (ela já recusou o paywall dela): sem ciclo e
 * sem voltar ao `paywall_convidada`. O resto, o "pede de novo" de sempre.
 */
export function decidirPaywallNaoApareceu(p: { convidada: boolean; convidadaViuDownsell: boolean }): 'cadastro_convidada' | 'tentar_de_novo' {
  return p.convidada && p.convidadaViuDownsell ? 'cadastro_convidada' : 'tentar_de_novo';
}

/** Falhas seguidas do paywall (não apareceu ou não carregou) antes de "Tentar de novo". */
export const MAX_FALHAS_SEGUIDAS = 3;

/**
 * Mais uma falha seguida do paywall. `parar`: chegou a MAX_FALHAS_SEGUIDAS → a tela mostra
 * "Não conseguimos carregar agora / Tentar de novo" e não pede mais sozinha.
 */
export function registrarFalha(falhas: number): { falhas: number; parar: boolean } {
  const n = falhas + 1;
  return { falhas: n, parar: n >= MAX_FALHAS_SEGUIDAS };
}

/**
 * O paywall apareceu (`onPresent`). Zera as falhas, MENOS quando a abertura anterior fechou
 * por não carregar: o `onPresent` vem antes da falha de carregamento, e zerar ali fazia o
 * contador nunca chegar ao limite (o loop de 01/dez/2026).
 */
export function falhasAoApresentar(falhas: number, anteriorFalhouAoCarregar: boolean): number {
  return anteriorFalhouAoCarregar ? falhas : 0;
}

/**
 * Placement "de referência" da tela (abertura, "Tentar de novo", volta do cupom, compra sem
 * confirmação). Convidada que já viu o downsell fica nele: nunca volta ao `paywall_convidada`.
 */
export function placementDeReferencia(p: { convidada: boolean; downsellDaConvidada: string | null }): string {
  if (!p.convidada) return 'paywall_onboarding';
  return p.downsellDaConvidada ?? 'paywall_convidada';
}

/**
 * 1ª tela depois da compra confirmada SEM conta (`tipo: 'pos_compra'`): o pós-compra v2
 * (lib/posCompraV2.ts). Igual para a usuária normal e para a convidada que pagou no
 * `paywall_convidada` ou no downsell — não há desvio por convite no pós-compra.
 */
export const INICIO_DO_POS_COMPRA = '/(onboarding)/pc-boas-vindas';

/** SÓ para testes: volta todo o estado em memória deste arquivo ao inicial. */
export function _zerarEstadoParaTestes(): void {
  _suppressReapresentar = false;
  _downsellShown = false;
  _downsellListener = null;
  _nextPlacement = null;
}
