// ─────────────────────────────────────────────────────────────────────────────
// Adapty em MODO OBSERVADOR (dez/2026): só para a Adapty ver a receita.
//
// - Não compra, não mostra paywall/flow, não decide acesso e não finaliza transação: quem
//   faz tudo isso continua sendo o Superwall (e o portão, lib/subscriptionGate.ts).
// - `observerMode: true` + `activateUi: false`: o SDK não escuta a StoreKit sozinho; cada
//   compra feita pelo Superwall é informada UMA vez por `reportarCompraAdapty`
//   (lib/mixpanel/superwallBridge.tsx, evento `transactionComplete`).
// - Identidade: o mesmo id do Supabase usado no Mixpanel e no Superwall (`identificarAdapty`,
//   chamado no identify do MixpanelProvider); `sairAdapty` no logout/apagar conta.
// - Sem IP, sem IDFA e sem o ID de publicidade do Android (a Adapty aqui é só receita).
// - iOS e Android, com a mesma chave PÚBLICA do SDK (`EXPO_PUBLIC_ADAPTY_IOS_KEY`, no `.env`,
//   fora do git): a chave é do app da Adapty, que vale para as duas lojas. No Android a receita
//   só aparece depois que o app Android for cadastrado no painel da Adapty (pacote e conta de
//   serviço do Google Play). Sem a chave ou sem o módulo nativo (build antiga, Expo Go): não faz nada.
// - Nunca lança e nunca atrasa o app: tudo em segundo plano, com teto.
// - Sem integração Adapty → Mixpanel (o Mixpanel continua recebendo do app).
// ─────────────────────────────────────────────────────────────────────────────
import { Platform } from 'react-native';

const TETO_MS = 15_000;

const chave = (): string => {
  const v = process.env.EXPO_PUBLIC_ADAPTY_IOS_KEY ?? '';
  return v.startsWith('public_') ? v : '';
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sdk = any;

let ativacao: Promise<Sdk | null> | null = null;

function comTeto<T>(p: Promise<T>): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), TETO_MS);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

/** Ativa uma vez (no layout raiz). As outras funções esperam por ela. Nunca lança. */
export function iniciarAdapty(): Promise<Sdk | null> {
  if (ativacao) return ativacao;
  ativacao = (async () => {
    const apiKey = chave();
    if ((Platform.OS !== 'ios' && Platform.OS !== 'android') || !apiKey) return null;
    let adapty: Sdk;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      adapty = require('react-native-adapty').adapty;
    } catch {
      return null; // build sem o módulo nativo
    }
    try {
      const ok = await comTeto(
        adapty.activate(apiKey, {
          observerMode: true,
          activateUi: false,
          ipAddressCollectionDisabled: true,
          ios: { idfaCollectionDisabled: true },
          android: { adIdCollectionDisabled: true },
          logLevel: __DEV__ ? 'warn' : 'error',
          __ignoreActivationOnFastRefresh: __DEV__,
        }).then(() => true),
      );
      return ok ? adapty : null;
    } catch {
      return null;
    }
  })();
  return ativacao;
}

let ultimoId: string | null = null;

/** Mesmo id do Supabase. Não repete o mesmo id. Nunca lança. */
export function identificarAdapty(userId: string): void {
  if (!userId || userId === ultimoId) return;
  ultimoId = userId;
  void (async () => {
    const adapty = await iniciarAdapty();
    if (!adapty) { ultimoId = null; return; }
    const ok = await comTeto(adapty.identify(userId).then(() => true));
    if (!ok) ultimoId = null;
  })();
}

/** Logout / apagar conta: a próxima pessoa no aparelho começa num perfil anônimo novo. */
export function sairAdapty(): void {
  ultimoId = null;
  void (async () => {
    const adapty = await iniciarAdapty();
    if (adapty) await comTeto(adapty.logout());
  })();
}

const informadas = new Set<string>();

/**
 * Informa à Adapty uma compra concluída pelo Superwall. Uma vez por transação (por sessão do
 * app; a Adapty também recebe as notificações da Apple pelo servidor). Nunca lança.
 */
export function reportarCompraAdapty(transactionId: string | null | undefined): void {
  const id = (transactionId ?? '').trim();
  if (!id || informadas.has(id)) return;
  informadas.add(id);
  void (async () => {
    const adapty = await iniciarAdapty();
    if (!adapty) { informadas.delete(id); return; }
    const ok = await comTeto(adapty.reportTransaction(id).then(() => true));
    if (!ok) informadas.delete(id);
  })();
}
