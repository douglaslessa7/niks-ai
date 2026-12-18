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
// - Sem IP e sem IDFA (a Adapty aqui é só receita).
// - Só iOS. Sem `EXPO_PUBLIC_ADAPTY_IOS_KEY` (chave PÚBLICA do SDK, no `.env`, fora do git)
//   ou sem o módulo nativo (build antiga, Expo Go): não faz nada.
// - Nunca lança e nunca atrasa o app: tudo em segundo plano, com teto.
// - Sem integração Adapty → Mixpanel (o Mixpanel continua recebendo do app).
// - Falha (erro ou sem resposta no teto) vira o evento `adapty_falhou` no Mixpanel, no máximo
//   um por etapa por abertura (lib/adaptyFalha.ts, 1.72). Só avisa: não tenta de novo nem
//   segura nada.
// ─────────────────────────────────────────────────────────────────────────────
import { Platform } from 'react-native';
import { chaveAdaptyValida, criarAvisoFalha, type EtapaAdapty } from './adaptyFalha';

const TETO_MS = 15_000;

const chave = (): string => (process.env.EXPO_PUBLIC_ADAPTY_IOS_KEY ?? '').trim();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sdk = any;

let ativacao: Promise<Sdk | null> | null = null;

// O MixpanelProvider importa este arquivo (identificarAdapty): carregado só na hora do aviso,
// para não fechar um ciclo de import na abertura.
const avisar = criarAvisoFalha((evento, props) => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('./mixpanel/MixpanelProvider') as typeof import('./mixpanel/MixpanelProvider')).trackFora(evento, props);
});

/**
 * Espera a chamada da Adapty até o teto. Erro ou sem resposta: devolve null e avisa o
 * Mixpanel. Recebe uma função para que um erro lançado na hora também vire falha avisada.
 */
function comTeto<T>(etapa: EtapaAdapty, chamar: () => Promise<T>): Promise<T | null> {
  const inicio = Date.now();
  return new Promise((resolve) => {
    const t = setTimeout(() => { avisar(etapa, 'tempo', undefined, Date.now() - inicio); resolve(null); }, TETO_MS);
    Promise.resolve().then(chamar).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); avisar(etapa, 'erro', e, Date.now() - inicio); resolve(null); },
    );
  });
}

/** Ativa uma vez (no layout raiz). As outras funções esperam por ela. Nunca lança. */
export function iniciarAdapty(): Promise<Sdk | null> {
  if (ativacao) return ativacao;
  ativacao = (async () => {
    const apiKey = chave();
    if (Platform.OS !== 'ios' || !apiKey) return null;
    // Chave fora do formato: o SDK derruba o app em Debug (assert nativo). Não chama; avisa.
    if (!chaveAdaptyValida(apiKey)) { avisar('ativar', 'chave_invalida'); return null; }
    let adapty: Sdk;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      adapty = require('react-native-adapty').adapty;
    } catch (e) {
      avisar('carregar', 'modulo_ausente', e); // build sem o módulo nativo
      return null;
    }
    try {
      const ok = await comTeto('ativar', () =>
        adapty.activate(apiKey, {
          observerMode: true,
          activateUi: false,
          ipAddressCollectionDisabled: true,
          ios: { idfaCollectionDisabled: true },
          logLevel: __DEV__ ? 'warn' : 'error',
          __ignoreActivationOnFastRefresh: __DEV__,
        }).then(() => true),
      );
      return ok ? adapty : null;
    } catch (e) {
      avisar('ativar', 'erro', e);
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
    const ok = await comTeto('identificar', () => adapty.identify(userId).then(() => true));
    if (!ok) ultimoId = null;
  })();
}

/** Logout / apagar conta: a próxima pessoa no aparelho começa num perfil anônimo novo. */
export function sairAdapty(): void {
  ultimoId = null;
  void (async () => {
    const adapty = await iniciarAdapty();
    if (adapty) await comTeto('sair', () => adapty.logout());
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
    const ok = await comTeto('reportar_compra', () => adapty.reportTransaction(id).then(() => true));
    if (!ok) informadas.delete(id);
  })();
}
