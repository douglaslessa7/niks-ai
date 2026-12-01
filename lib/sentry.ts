// ─────────────────────────────────────────────────────────────────────────────
// Registrador de travamentos (Sentry, 01/dez/2026). O Mixpanel e o `erros_app` só veem erros
// que o JavaScript pega (ErrorBoundary); um travamento NATIVO (câmera, Skia, Hermes) fecha o app
// sem deixar nada. O Sentry grava o travamento no aparelho e manda na próxima abertura.
//
// DESLIGADO até existir a conta: sem `EXPO_PUBLIC_SENTRY_DSN` no .env (ou em build de
// desenvolvimento), `iniciarSentry()` não faz nada. Passo a passo da conta em docs/sentry.md.
//
// Privacidade (regra do projeto: nada de dado pessoal nem foto):
//   • sem usuária (`sendDefaultPii: false`, e o `beforeSend` apaga `user`, IP e cookies);
//   • sem captura de tela, sem hierarquia de telas, sem Session Replay, sem performance;
//   • rastros (breadcrumbs) só de navegação e do sistema — os de console, rede (URLs com
//     tokens) e toques (podem ter texto da tela) saem;
//   • nenhum `setUser`, `setContext` ou anexo em lugar nenhum do app.
// ─────────────────────────────────────────────────────────────────────────────
import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import * as Application from 'expo-application';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
let iniciado = false;

const RASTROS_PERMITIDOS = new Set(['navigation', 'app.lifecycle', 'device.event', 'device.orientation']);

export function iniciarSentry(): void {
  if (iniciado || __DEV__ || !DSN || !DSN.startsWith('https://')) return;
  iniciado = true;
  try {
    Sentry.init({
      dsn: DSN,
      release: Constants.expoConfig?.version ?? Application.nativeApplicationVersion ?? undefined,
      dist: Application.nativeBuildVersion ?? undefined,
      environment: 'production',
      enableNative: true,
      enableNativeCrashHandling: true,
      enableAutoSessionTracking: true, // "% de sessões sem travamento" (só contagem, sem dados)
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      tracesSampleRate: 0,
      maxBreadcrumbs: 30,
      beforeBreadcrumb: (b) => (b.category && RASTROS_PERMITIDOS.has(b.category) ? b : null),
      beforeSend: (evento) => {
        delete evento.user;
        if (evento.request) {
          delete evento.request.cookies;
          delete evento.request.headers;
          delete evento.request.data;
        }
        return evento;
      },
    });
  } catch (e) {
    console.warn('[sentry] não iniciou:', e);
  }
}
