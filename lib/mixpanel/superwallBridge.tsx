// Ponte Superwall → Mixpanel (paywall e compras feitos NO APP). Quem compra é o próprio Superwall
// (StoreKit). Renovação, conversão do trial, cancelamento e reembolso vêm do servidor do Superwall
// (integração Superwall → Mixpanel, eventos `sw_*`), não daqui.
//
// Montada UMA vez no layout raiz, dentro do `SuperwallProvider`, SEM `handlerId`: um ouvinte sem
// handlerId recebe também os eventos dos `usePlacement` (paywall-soft, AvisoCadeado) — ver
// `isMatchingSubscriber` em expo-superwall/build/src/internal/superwallEventBridge.js (v1.0.9).
// Não mexe em nada do fluxo de compra: só lê e manda ao Mixpanel (e a compra à Adapty, lib/adapty.ts).
import { useSuperwallEvents } from 'expo-superwall';
import type { PaywallInfo, PaywallResult, SuperwallEventInfo } from 'expo-superwall';
import { trackFora } from './MixpanelProvider';
import { forcarPlano } from './perfil';
import { reportarCompraAdapty } from '../adapty';
import { guardarTransacaoDaCompra } from '../transacaoDaCompra';
import { marcarCompraFalhou } from '../compraFalhou';

function propsPaywall(info: PaywallInfo | null | undefined): Record<string, unknown> {
  return {
    placement: info?.presentedByEventWithName ?? null,
    paywall_id: info?.identifier ?? null,
    paywall_name: info?.name ?? null,
    experiment_id: info?.experiment?.id ?? null,
    variant_id: info?.experiment?.variant?.id ?? null,
  };
}

type ProdutoSw = {
  id?: string; productIdentifier?: string; price?: number; period?: string; currencyCode?: string | null;
};

function periodo(period: string | undefined): string | null {
  const p = (period ?? '').toLowerCase();
  if (p.startsWith('year')) return 'anual';
  if (p.startsWith('month')) return 'mensal';
  if (p.startsWith('week')) return 'semanal';
  return p || null;
}

function propsProduto(produto: ProdutoSw | null | undefined): Record<string, unknown> {
  return {
    product_id: produto?.productIdentifier ?? produto?.id ?? null,
    // `periodo`, não `plano`: `plano` é a super property (free/trial/pago/convidada/expirado) e
    // uma propriedade do evento com o mesmo nome a sobrescreveria.
    periodo: periodo(produto?.period),
    preco: typeof produto?.price === 'number' ? produto.price : null,
    moeda: produto?.currencyCode ?? null,
  };
}

function fimDoTrial(produto: { trialPeriodEndDate?: string | null } | null | undefined): number | null {
  const t = produto?.trialPeriodEndDate ? Date.parse(produto.trialPeriodEndDate) : NaN;
  return Number.isFinite(t) ? t : null;
}

function motivoFechou(info: PaywallInfo, result: PaywallResult): string {
  if (result?.type === 'purchased') return 'comprou';
  if (result?.type === 'restored') return 'restaurou';
  if (info?.closeReason === 'manualClose') return 'x';
  if (info?.closeReason === 'forNextPaywall') return 'proximo_paywall';
  return 'fechou';
}

// Erro original da loja na compra (1.69): o log "Transaction Error" do SuperwallKit traz o erro da
// StoreKit; o patch do expo-superwall (`handleLog`) manda o domínio e o código do NSError, que o
// TransactionError do evento perde. Guardado por 10 s para juntar ao `transaction_failed`.
type ErroDaLoja = { loja_dominio: string | null; loja_codigo: number | null; loja_descricao: string | null };
let ultimoErroDaLoja: { em: number; erro: ErroDaLoja } | null = null;
const VALIDADE_ERRO_LOJA_MS = 10_000;
const ESPERA_ERRO_LOJA_MS = 1500;

function aoLog(p: { scope?: unknown; message?: unknown; error?: unknown } & Record<string, unknown>) {
  if (p?.scope !== 'transactions' || p?.message !== 'Transaction Error') return;
  const desc = typeof p.errorDescription === 'string' ? p.errorDescription : typeof p.error === 'string' ? p.error : null;
  ultimoErroDaLoja = {
    em: Date.now(),
    erro: {
      loja_dominio: typeof p.errorDomain === 'string' ? p.errorDomain : null,
      loja_codigo: typeof p.errorCode === 'number' ? p.errorCode : null,
      loja_descricao: desc ? desc.slice(0, 300) : null,
    },
  };
}

async function erroDaLojaRecente(): Promise<ErroDaLoja> {
  const vazio: ErroDaLoja = { loja_dominio: null, loja_codigo: null, loja_descricao: null };
  const recente = () => (ultimoErroDaLoja && Date.now() - ultimoErroDaLoja.em <= VALIDADE_ERRO_LOJA_MS ? ultimoErroDaLoja.erro : null);
  const inicio = Date.now();
  while (!recente() && Date.now() - inicio < ESPERA_ERRO_LOJA_MS) await new Promise((r) => setTimeout(r, 250));
  const e = recente();
  ultimoErroDaLoja = null;
  return e ?? vazio;
}

function aoEvento(e: SuperwallEventInfo) {
  const ev = e?.event as any;
  if (!ev?.event) return;
  try {
    switch (ev.event) {
      case 'paywallOpen':
        // Uma vez por abertura real do paywall (inclusive downsell, cupom e convidada).
        trackFora('paywall_viewed', { screen: 'superwall', ...propsPaywall(ev.paywallInfo) });
        break;
      case 'transactionStart':
        trackFora('transaction_started', { ...propsPaywall(ev.paywallInfo), ...propsProduto(ev.product) });
        break;
      case 'transactionComplete': {
        // Numa compra COM trial o SuperwallKit manda `transactionComplete` (type
        // FREE_TRIAL_START) e, logo depois, `freeTrialStart` — a mesma compra vira
        // `purchase_completed` (com_trial: true) e `trial_started`. Compra paga =
        // `purchase_completed` com `com_trial: false` (type SUBSCRIPTION_START).
        // ⚠️ No SK2 o SDK marca FREE_TRIAL_START para QUALQUER oferta de introdução
        // (`transaction.offer != nil`), não só teste grátis — hoje os produtos não têm outra.
        const comTrial = ev.type === 'FREE_TRIAL_START';
        trackFora('purchase_completed', {
          fonte: 'superwall', tipo: ev.type ?? null, com_trial: comTrial,
          ...propsPaywall(ev.paywallInfo), ...propsProduto(ev.product),
        });
        forcarPlano(comTrial ? 'trial' : 'pago', fimDoTrial(ev.product)); // na hora, antes do status do Superwall virar
        // O id da transação: a `confirmar-compra` acha a compra por ele quando o webhook vem
        // com o id anônimo antigo (reassinatura, reinstalação — lib/transacaoDaCompra.ts).
        guardarTransacaoDaCompra(ev.transaction?.storeTransactionId);
        // Adapty (modo observador): só informa a compra; o Superwall já a finalizou.
        reportarCompraAdapty(ev.transaction?.storeTransactionId);
        break;
      }
      case 'freeTrialStart':
        trackFora('trial_started', { ...propsPaywall(ev.paywallInfo), ...propsProduto(ev.product) });
        forcarPlano('trial', fimDoTrial(ev.product));
        break;
      case 'transactionAbandon':
        trackFora('transaction_abandoned', { ...propsPaywall(ev.paywallInfo), ...propsProduto(ev.product) });
        break;
      case 'transactionFail':
        {
          // `codigo`: caso do TransactionError do SuperwallKit 4.14 — 0 = pendente (aprovação
          // dos pais / ação na conta Apple; a compra pode concluir depois), 1 = falha da StoreKit.
          // `erro_detalhe`: o motivo real (patch do expo-superwall, a partir da build com ele).
          const erro = String(ev.error ?? '');
          const m = /TransactionError[^0-9]*(\d)/.exec(erro);
          const codigo = m ? Number(m[1]) : null;
          const detalhe = (ev as { errorDetail?: unknown }).errorDetail;
          const props = {
            ...propsPaywall(ev.paywallInfo),
            erro: erro.slice(0, 200),
            codigo,
            tipo_falha: codigo === 0 ? 'pendente' : codigo === 1 ? 'falha' : null,
            erro_detalhe: typeof detalhe === 'string' ? detalhe.slice(0, 300) : null,
          };
          // O erro da loja (domínio e código) vem pelo log "Transaction Error" do SDK, que pode
          // chegar logo antes ou logo depois deste evento: espera até 1,5 s por ele.
          void erroDaLojaRecente().then((loja) => trackFora('transaction_failed', { ...props, ...loja }));
          // A Apple pode aprovar depois (pendente, banco): reconfere por 10 min (lib/compraFalhou.ts).
          marcarCompraFalhou(codigo);
        }
        break;
      case 'transactionRestore':
        trackFora('purchase_restored', { fonte: 'superwall', restore_type: ev.restoreType ?? null, ...propsPaywall(ev.paywallInfo) });
        break;
    }
  } catch {}
}

export function SuperwallMixpanelBridge() {
  useSuperwallEvents({
    onSuperwallEvent: aoEvento,
    onLog: (p) => { try { aoLog(p as any); } catch {} },
    onPaywallDismiss: (info, result) => {
      try {
        trackFora('paywall_closed', { motivo: motivoFechou(info, result), close_reason: info?.closeReason ?? null, ...propsPaywall(info) });
      } catch {}
    },
  });
  return null;
}
