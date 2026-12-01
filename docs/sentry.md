# Registrador de travamentos nativos: Sentry

**O problema.** O Mixpanel e o `erros_app` só veem erros que o JavaScript captura (ErrorBoundary). Um travamento **nativo** (câmera, Skia, Hermes) fecha o app sem deixar rastro. Na investigação do pós-compra, 5 de 25 compradoras tiveram o app reiniciado do zero no meio do fluxo, quase sempre perto das câmeras, e não dá para saber se foi travamento.

**A escolha.** O Sentry tem config plugin oficial para Expo (`@sentry/react-native`). Ele grava o travamento no aparelho e envia na abertura seguinte. Não exige mudar o código nativo à mão.

## Estado no branch `pos-compra-retomada`

- `@sentry/react-native` ~7.11 instalado pelo `npx expo install`; plugin `@sentry/react-native` no `app.json`.
- `lib/sentry.ts` → `iniciarSentry()`, chamado no topo do `app/_layout.tsx`.
- **Fica desligado até existir a conta.** Sem `EXPO_PUBLIC_SENTRY_DSN` no `.env`, ou em build de desenvolvimento, não faz nada.
- **Privacidade:**
  - sem usuária (`sendDefaultPii: false`; o `beforeSend` apaga `user`, IP, cookies, headers e corpo);
  - sem captura de tela, sem hierarquia de telas, sem Session Replay, sem performance (`tracesSampleRate: 0`);
  - breadcrumbs só de navegação e do sistema. Saem os de console, de rede (URLs podem ter tokens) e de toques (podem ter texto da tela).
  - Nenhum `setUser`, `setContext` ou anexo no app.

## Custo

Plano **Developer: gratuito**, 1 usuário, cerca de **5 mil erros por mês** (página de preços do Sentry em 01/dez/2026; a documentação não fecha o número do plano gratuito, então confira na hora de criar a conta). Travamentos nativos são poucos por natureza, e 5 mil por mês sobram para o volume atual. Passou da cota, os eventos excedentes são descartados até o mês seguinte. Não há cobrança automática sem cartão cadastrado.

## Passo a passo para criar a conta (feito por você)

1. **Conta:** em https://sentry.io/signup/, crie a conta com o e-mail do NIKS e escolha o plano **Developer** (gratuito).
2. **Organização:** um nome curto, por exemplo `niks`.
3. **Projeto:** *Create Project* → plataforma **React Native** → nome `niks-ios`. Ignore o assistente de instalação, que já está feito no branch.
4. **DSN:** em *Settings → Projects → niks-ios → Client Keys (DSN)*, copie a DSN (`https://…@….ingest.sentry.io/…`). Ela não é segredo, mas fica no `.env`, como as outras chaves:
   ```
   EXPO_PUBLIC_SENTRY_DSN=https://…
   ```
5. **Privacidade no painel:** em *Settings → Projects → niks-ios → Security & Privacy*, ligue **Data Scrubber** e **Use Default Scrubbers**, e ligue **Prevent Storing of IP Addresses**.
6. **Símbolos dos travamentos (opcional, recomendado):** transformam endereços de memória em nomes de função.
   - Em *Settings → Auth Tokens*, crie um token de organização.
   - No build (nunca no repositório): `SENTRY_AUTH_TOKEN=…`, `SENTRY_ORG=niks`, `SENTRY_PROJECT=niks-ios` no `ios/.xcode.env.local`.
   - **Enquanto não houver token:** `export SENTRY_DISABLE_AUTO_UPLOAD=true` no mesmo arquivo. Sem isso, a etapa de envio de símbolos do Archive tenta usar o Sentry e pode falhar.
7. **Nativo:** o plugin precisa entrar no projeto iOS. Rode `npx expo prebuild -p ios` **sem `--clean`** (ver `docs/operacao.md` sobre a capability de In-App Purchase) e depois `pod install`. Isso só no dia do build da versão que levar o Sentry.

## Como confirmar

Numa build de teste (Release, com a DSN):
- force um travamento nativo de teste, só nessa build: `Sentry.nativeCrash()` num botão temporário;
- reabra o app e confira o evento no painel, sem usuária, IP nem captura de tela.

Depois, no painel, acompanhe **Crash Free Sessions** por versão e compare com os reinícios no meio do pós-compra (`pos_compra_retomado` com `origem: abertura`).
