# NIKS

App de skincare para iPhone. Ela tira uma foto do rosto, recebe uma análise da pele, uma rotina de manhã e noite e produtos recomendados, e acompanha a evolução. Tem scan de produto, chat com IA, SOS espinha, grupos e um sistema de pontos e cartas. Português e inglês.

| | |
|---|---|
| App | Expo SDK 55, React Native 0.83 (New Architecture), TypeScript, Expo Router, Zustand |
| Servidor | Supabase (Postgres, Storage, 33 Edge Functions) |
| IA | OpenAI, Anthropic e Replicate, sempre por Edge Function |
| Plataforma | iPhone. Android pausado |
| Assinatura | Superwall + servidor próprio. RevenueCat só como reserva legada |
| Medição | Mixpanel, Paywallo (atribuição); Sentry instalado e desligado |
| Branch oficial | `newdesign3` no GitHub |

## Onde está cada doc

| Quero saber | Arquivo |
|---|---|
| Que telas e fluxos existem, o que está escondido ou morto | [docs/fluxos-do-app.md](docs/fluxos-do-app.md) |
| Funções no ar, versões, modelos e reservas de IA, configs, crons, banco | [docs/servidor-e-funcoes.md](docs/servidor-e-funcoes.md) |
| Paywalls, produtos, portão de acesso, compra, reembolso | [docs/monetizacao.md](docs/monetizacao.md) |
| Build, TestFlight, deploy, migrations, simulador, regras e incidentes | [docs/operacao.md](docs/operacao.md) |
| Armadilhas de React Native, câmera, animação e navegação | [docs/licoes-tecnicas.md](docs/licoes-tecnicas.md) |
| O que foi decidido, quando e por quê | [docs/decisoes.md](docs/decisoes.md) |
| O que falta decidir, confirmar ou corrigir | [docs/em-aberto.md](docs/em-aberto.md) |
| Eventos do Mixpanel | [docs/tracking-plan.md](docs/tracking-plan.md) |
| Sentry | [docs/sentry.md](docs/sentry.md) |
| Mapa do RevenueCat | [docs/revenuecat-legado.md](docs/revenuecat-legado.md) |
| Pendências do pós-compra | [docs/pendencias-pos-compra-v2.md](docs/pendencias-pos-compra-v2.md) |
| Plano da rotina a partir da estante (etapas e situação) | [docs/plano-rotina-estante.md](docs/plano-rotina-estante.md) |
| Textos novos da build esperando aprovação (PT e EN, por tela) | [docs/textos-propostos-build.md](docs/textos-propostos-build.md) |
| Relatórios e handoffs antigos, README anterior | [docs/historico/](docs/historico/README.md) |

Antes de mexer em banco, build ou deploy, leia a seção correspondente de `docs/operacao.md`. Regras para quem usa Claude Code: [CLAUDE.md](CLAUDE.md).

## Pastas

| Pasta | O que tem |
|---|---|
| `app/` | Telas. `(onboarding)`, `(scan)`, `(app)` (as abas ficam em `(app)/(abas)`), `(carta)`, `(foto)`, `(share)` |
| `components/`, `hooks/`, `lib/`, `store/`, `constants/` | Código do app. Testes do `lib/` ficam ao lado (`*_test.ts`) |
| `locales/` | Textos em inglês e das permissões do iOS |
| `modules/` | Módulos nativos próprios: `niks-face-tracker`, `niks-camera-mirror` |
| `plugins/`, `patches/` | Config plugins e patches de `node_modules` (aplicados no `npm install`) |
| `supabase/functions`, `supabase/migrations`, `supabase/tests` | Servidor |
| `scripts/` | Cartas, preços da loja, traduções, monitores, relatório de uso |
| `ios/`, `android/` | Gerados pelo prebuild. Não vão para o git |

A entrada é `expo-router/entry`. `App.tsx` e `index.ts` da raiz não são usados.

## Rodar

```bash
npm install                       # aplica os patches
cp -n .env.example .env              # preencha com as chaves do time; o .env nunca vai para o git
npx expo prebuild -p ios          # SEM --clean
cd ios && pod install && cd ..
npx expo run:ios                  # simulador; --device para o iPhone
npx expo start --dev-client       # quando só mudou JS
```

No Metro o paywall é pulado. Para testá-lo: `EXPO_PUBLIC_PAYWALL_REAL=1` no `.env` e `npx expo start --dev-client --clear`.

## Testar

```bash
npx tsc --noEmit -p .; echo $?
deno test --no-lock --no-config --unstable-sloppy-imports --allow-net=0.0.0.0,127.0.0.1,localhost lib/
cd supabase/functions && deno test --no-lock --config deno.json --allow-env .
```

Em 01/dez/2026, 94 testes do `lib/` e 197 das funções passando. Migrations se testam em PGlite (ver [operação](docs/operacao.md#banco-e-migrations)). Traduções: `node scripts/i18n/conferir.mjs`.

## Build e deploy

Uma sessão por vez gera builds, sempre do `newdesign3` do GitHub. Migration e publicação de função em produção só com aprovação. Passo a passo em [docs/operacao.md](docs/operacao.md).
