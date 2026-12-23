# Operação

Build, deploy, banco, testes e regras. Comandos de Xcode e aparelho vêm de builds anteriores; não foram reexecutados para escrever este doc.

## Regras gerais

1. Só uma sessão gera builds por vez. As outras sobem branch; quem builda junta no `newdesign3` sem squash, rebase ou force.
2. Migration, publicação e texto novo só com a aprovação do Felipe.
3. A árvore de trabalho pode estar em uso por outra sessão. Nada de `git stash`, `checkout` amplo, `git add .`, patch por pasta. Incidente: um subagente rodou `git stash` e `drop` e apagou o trabalho de todos (recuperado por `git fsck`). **Subagente não roda git.**
4. Nenhum segredo no repositório, nem em doc, nem em log.
5. Na interface, "análise" ou "avaliação", nunca "diagnóstico". Foto de rosto é dado biométrico (LGPD).
6. Relatórios do Mixpanel filtram `usuario_interno = false`.

## Branch e pastas

- Oficial: `newdesign3` no GitHub.
- Pasta oficial de build: `~/Developer/niks-ai` (a do Cursor), no branch `newdesign3`. Sincronizada com o GitHub em 01/dez/2026, com dependências instaladas, `tsc` e testes passando.
- Antes de buildar: `git status` limpo (só o `.claude/settings.json` local pode aparecer), `git fetch` e `git merge --ff-only origin/newdesign3`.
- Worktrees são temporárias: uma por tarefa, branch enviado ao GitHub, e apagada no fim. Antes de apagar: `git status` limpo, nada por enviar (`git rev-list HEAD --not --remotes`) e nenhum `node_modules` de outra pasta apontando para ela. Depois `git worktree remove <pasta>`.
- O que é útil e não é do repositório (design, vídeo, planilhas de preço) fica em `~/Developer/niks-ai-arquivos`. Nada solto na pasta oficial.

**Pasta de build.** Desde a 1.68 (1) as builds saem de `~/Developer/niks-ai` (`ios/` com Sentry nos Pods e `SENTRY_DISABLE_AUTO_UPLOAD=true` no `ios/.xcode.env.local`). O `ios/` antigo em `~/Developer/niks-ai-1.68` já pode ser apagado. CONFIRMAR COM FELIPE antes de apagar.

- Nunca trabalhe dentro de pasta do iCloud (Mesa, Documentos): build parado em "Planning build" e cópias " 2" (`'glog/logging.h' file not found`). Correção: `rm -rf ios/Pods node_modules ~/Library/Developer/Xcode/DerivedData/NIKS-*`, `npm ci`, `cd ios && pod install`.
- `~/Desktop/billion-dollar/niks-ai` parece cópia velha, mas é o `.git` pai de outros worktrees. Não apagar.

## Preparar o projeto iOS

Depois de pull que mexe em `app.json`, plugin, patch ou dependência nativa:

```bash
npm install
npx expo prebuild -p ios          # SEM --clean
cd ios && pod install             # sempre de dentro de ios/
```

- `--clean` apaga a capability In-App Purchase. Último recurso.
- `expo run:ios` não refaz o prebuild. O prebuild reescreve o ícone a partir do `app.json`.
- Confira depois: no Podfile, `GoogleUtilities` e `RecaptchaInterop` com `:modular_headers => true`; `TARGETED_DEVICE_FAMILY = 1` nas extensões.
- Nunca apague `ios/build` (codegen da New Architecture).
- `.npmrc` tem `legacy-peer-deps=true`.
- `npx expo install --fix` sobe o React Native: não usar.
- `ios/.xcode.env.local`: `export ENTRY_FILE=node_modules/expo-router/entry.js` e, sem conta do Sentry, `export SENTRY_DISABLE_AUTO_UPLOAD=true`.
- Nunca ative "User Script Sandboxing" no Xcode.
- Android: para remover permissão, `npx expo prebuild -p android --clean` é obrigatório.

## Versão

- Duas partes (1.67), nunca três.
- O rótulo na App Store Connect tem de ser **igual** ao `app.json` (ex.: "1.68"). Senão o aviso de nova versão (`components/AvisoAtualizacao.tsx`, que compara o rótulo da loja com a versão instalada) não aparece. Incidentes: a 1.66 saiu como "1.0.67" em 27/nov/2026 e a 1.67 (5) como "1.0.68" em 02/dez/2026. A versão mínima não é afetada, porque lê o `app.json`. Conferir:
  `curl -s "https://itunes.apple.com/lookup?bundleId=br.com.niksai.app&country=br" | grep -o '"version":"[^"]*"'`
- Subir versão: `app.json`, `ios/NIKS/Info.plist`, `ios/NIKS.xcodeproj/project.pbxproj` (6 blocos: app, NIKSShare, NIKSAction) e `EXUpdatesRuntimeVersion` em `ios/NIKS/Supporting/Expo.plist`.
- Só o build:

```bash
sed -i '' 's/"buildNumber": "N"/"buildNumber": "<N+1>"/' app.json
/usr/libexec/PlistBuddy -c "Set CFBundleVersion <N+1>" ios/NIKS/Info.plist
sed -i '' 's/CURRENT_PROJECT_VERSION = N;/CURRENT_PROJECT_VERSION = <N+1>;/g' ios/NIKS.xcodeproj/project.pbxproj
```

- O próximo número vem do último `~/Developer/builds/envio-<versão>-<n>.log`.

## Archive e TestFlight

Xcode 26.4 (o app feito no 26.6 fechava ao abrir). Antes: `df -h /System/Volumes/Data` (disco cheio falha sem mensagem), `.env` com o token real do Mixpanel (não `placeholder`), testes e `tsc` passando.

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
xcodebuild archive -workspace ios/NIKS.xcworkspace -scheme NIKS -configuration Release \
  -destination 'generic/platform=iOS' -archivePath ~/Developer/builds/NIKS-<versão>-<n>.xcarchive \
  -allowProvisioningUpdates DEVELOPMENT_TEAM=<appleTeamId do app.json> CODE_SIGN_STYLE=Automatic \
  HERMES_CLI_PATH="$PWD/node_modules/hermes-compiler/hermesc/osx-bin/hermesc" \
  > ~/Developer/builds/archive-<versão>-<n>.log 2>&1; echo $?
xcodebuild -exportArchive -archivePath ~/Developer/builds/NIKS-<versão>-<n>.xcarchive \
  -exportOptionsPlist ~/Developer/builds/ExportOptions-appstore-local.plist \
  -exportPath ~/Developer/builds/export -allowProvisioningUpdates
```

- `HERMES_CLI_PATH` vai na linha do `xcodebuild`; exportar no ambiente não basta. Vale também para Release no simulador.
- O plist do export: `method app-store-connect`, `destination upload`, `signingStyle automatic`, `signingCertificate Apple Distribution`, `uploadSymbols true`.
- Erro 90035: falta o certificado "Apple Distribution" local (`security find-identity -v -p codesigning`).
- Erros 90062/90186: a versão precisa ser maior que a aprovada.
- "Upload Symbols Failed … hermesvm.framework" é inofensivo.
- Confira no archive: versão igual no app e em cada `PlugIns/*.appex`; `NSPrivacyTracking` em `false` (`true` sem domínios dá ITMS-91064); `EXPO_PUBLIC_*` no bundle com `grep -c -a -F`, sem imprimir o valor.
- Texto com acento no `main.jsbundle` fica em UTF-16: `grep` em UTF-8 dá falso zero. Confira com Python (`s.encode('utf-16-le')`).

### Release no iPhone, sem Xcode

```bash
xcrun devicectl list devices
xcodebuild -workspace ios/NIKS.xcworkspace -scheme NIKS -configuration Release -destination 'id=<UDID>' \
  -derivedDataPath <pasta> -allowProvisioningUpdates -allowProvisioningDeviceRegistration \
  HERMES_CLI_PATH=<...> build
xcrun devicectl device install app --device <UDID> <pasta>/Build/Products/Release-iphoneos/NIKS.app
```

`CoreDeviceError 1002` é inofensivo. `console.log` de Release aparece no Console do Mac (subsistema `com.facebook.react.log`).

## Build 1.72 (1), enviada ao TestFlight em 19/dez/2026

- **Enviada ao TestFlight em 19/dez/2026, 21:26 UTC** (archive do `newdesign3` em `f9c1513`, que é o `32fd0f1` + só a troca para 1.72 (1) no `app.json`; Xcode 26.4, pasta `~/Developer/niks-ai`), só para testadores internos, com OK do Felipe. **Não enviada para revisão da Apple.** Tag `v1.72-build1` no commit do archive.
- Entraram só 5 itens desde a 1.71 (3): Paywallo 2.10.4, evento `adapty_falhou`, medição da tela "Criar Conta", nome da tela "Por que essa rotina" no Mixpanel e o lembrete de 2 h. Os commits do SOS (`6155ba3`) e da isotretinoína (`32fd0f1`) são só do servidor.
- Mudança nativa: `npm install` e `pod install` sem mudar o `Podfile.lock`; `PaywalloSdk` 2.10.4, sem o patch antigo. Podfile e entitlements iguais aos de antes. `tsc`, 186 testes do `lib/`, 534 das funções e i18n limpos.
- No archive: 1.72 (1) no app e nas duas extensões, `NSPrivacyTracking` em `false`, `PaywalloDisableNotificationTapCapture` em `true`; no bundle, token do Mixpanel, chave da Adapty, chave do Paywallo, App ID da Meta e Supabase de produção, sem `PAYWALL_REAL` e sem os atalhos de dev (inclusive "Lembrete de 2 h em 1 minuto"). Mesma lista de arquivos do pacote da 1.71 (3).
- A pasta tinha 3 coisas soltas, fora do pacote e deixadas como estavam com OK do Felipe: `.claude/settings.json`, o vídeo de referência do Compartilhar e `scripts/relatorio_uso/__pycache__/`.
- Falta testar no TestFlight: "Criar Conta", lembrete de 2 h e `adapty_falhou` (ver `em-aberto.md`).
- Envio para revisão da Apple: só com OK do Felipe, pelo App Store Connect.

## Build 1.71 (3), enviada ao TestFlight em 15/dez/2026

- **Enviada ao TestFlight em 15/dez/2026** (archive do `newdesign3` em `7848f74` + troca para 1.71 (3) em `572f025`; Xcode 26.4, pasta `~/Developer/niks-ai`), só para testadores internos, com pedido do Felipe. Substitui a 1.71 (2). **Não enviada para revisão da Apple.** Tag `v1.71-build3` no commit do archive.
- Entraram: o conserto do "Completar perfil" (o mesmo da 1.71 (2)), o tutorial da Home v2 com a tela "Por que essa rotina é sua" e o passeio do app (`tour_v2`), e o Compartilhar a estante.
- Mudança nativa: `npx expo prebuild -p ios` (sem `--clean`) e `pod install`, para o módulo `niks-instagram-stories` voltar ao `Podfile.lock`. Podfile e entitlements (In-App Purchase) iguais aos de antes. `tsc`, 158 testes do `lib/`, 466 das funções e i18n limpos.
- No archive: 1.71 (3) no app e nas duas extensões, `NSPrivacyTracking` em `false`; no bundle, token do Mixpanel, chave da Adapty, chave do Paywallo, App ID da Meta e Supabase de produção, sem `PAYWALL_REAL`; o atalho de dev "Primeira entrada (tutorial v2)" e os outros do Perfil (só `__DEV__`) e os logs de teste do tutorial não estão no bundle; textos do passeio e da tela "Por que essa rotina" presentes.
- Aviso da Apple no envio: a partir de abril de 2027, só builds com o SDK do iOS 27 (Xcode 27).
- Envio para revisão da Apple: só com OK do Felipe.

## Build 1.71 (2), enviada ao TestFlight em 15/dez/2026

- **Enviada ao TestFlight em 15/dez/2026** (archive do branch `fix/1-71-completar-perfil`, que parte da tag `v1.71-build1`; Xcode 26.4), só para testadores internos, com OK do Felipe. **Não enviada para revisão da Apple.** Tag `v1.71-build2` no commit do archive.
- Entrou só o conserto do "Completar perfil" (`c5dfb7e`): grava com `update` no `id` em vez de `upsert`, que esbarrava no NOT NULL de `users.email` (na 1.70 da loja ninguém concluía); o mesmo no `respostasDoAparelho.ts`; e nomes legíveis das 3 telas no `Screen Viewed`. O Compartilhar (já no `newdesign3`) ficou de fora.
- Como foi gerada fora da pasta principal: o `ios/` da pasta principal foi movido para a worktree durante o archive e voltou depois, com `-derivedDataPath` apontando para o DerivedData de sempre (disco com 4 GB livres). O script do Expo gera um `ExpoModulesProvider.swift` solto em `../niks-ai/ios` (segue o link do `node_modules`); o build usa o da worktree.
- Sem mudança nativa desde a 1.71 (1). `tsc`, 157 testes do `lib/` e o teste PGlite `supabase/tests/completar_perfil_test.ts` limpos.
- No archive: 1.71 (2) no app e nas duas extensões, `NSPrivacyTracking` em `false`; no bundle, token do Mixpanel, chave da Adapty, chave do Paywallo e Supabase de produção, sem `PAYWALL_REAL` e sem o Compartilhar; textos do conserto presentes.
- Envio para revisão da Apple: só com OK do Felipe.

## Build 1.71 (1), enviada ao TestFlight em 15/dez/2026

- **Enviada ao TestFlight em 15/dez/2026, 02:48 UTC** (archive do `newdesign3` em `8871159` + troca para 1.71 (1), que está no commit deste registro; Xcode 26.4), só para testadores internos, com OK do Felipe depois do teste no iPhone. **Não enviada para revisão da Apple.** A loja está na 1.69; a 1.70 (1) só foi ao TestFlight.
- Entraram: "Iniciar skincare" sem trava de horário (`4adc7df`), "Pular por agora" na foto de partida e câmera com tempo máximo (`300e3f3`), conta paga sem scan nem rotina indo ao scan do rosto (`b3dff85`), renovar a sessão no 401 (`a7e632e`, `7675482`), além dos commits de docs do `newdesign3` desde a 1.70 (1). O Compartilhar estante (`feature/compartilhar-estante`) ficou de fora.
- Mudança nativa: `pod install` antes do archive, porque o `Podfile.lock` ainda apontava para `modules/niks-instagram-stories` (saiu com o Compartilhar). `tsc`, 154 testes do `lib/` e i18n limpos.
- No archive: 1.71 (1) no app e nas duas extensões, `NSPrivacyTracking` em `false`; no bundle, token do Mixpanel, chave da Adapty, chave do Paywallo e Supabase de produção, sem `PAYWALL_REAL` e sem o App ID da Meta (o botão do Instagram não existe sem o módulo); textos da Rotina sem trava, "Pular por agora" e a propriedade `periodo_mostrado` presentes.
- Envio para revisão da Apple: só com OK do Felipe.

## Build 1.70 (1), enviada ao TestFlight em 14/dez/2026

- **Enviada ao TestFlight em 14/dez/2026, 21:35 UTC** (archive do commit `846613a`, Xcode 26.4), só para testadores internos, com OK do Felipe. **Não enviada para revisão da Apple.** A 1.69 já está na loja, por isso a versão subiu para 1.70 (a Apple não aceita build nova de versão aprovada).
- Entraram: respostas do onboarding no aparelho e `saveToSupabase` sem resposta vazia (`8e2cf22`), proposta de nova rotina (`b04e80b`), portão "Completar perfil" (`daf35f9`), telas órfãs removidas (`7562db0`), modo da rotina no pós-compra (`5e3453a`), ficha do produto (`742de53`), além dos commits do `newdesign3` desde a 1.69 (1).
- Sem mudança nativa desde a 1.69 (1): sem `npm install`, prebuild nem `pod install`. `tsc`, testes do `lib/` e i18n limpos.
- No archive: 1.70 (1) no app e nas duas extensões, `NSPrivacyTracking` em `false`; no bundle, token do Mixpanel, chave da Adapty, chave do Paywallo e Supabase de produção, sem `PAYWALL_REAL`; textos e eventos do "Completar perfil", da proposta, do modo da rotina e da ficha presentes. A demonstração do "Completar perfil" (`?demo=1`) só existe com `__DEV__`. Metro em modo normal.
- Testes de compra nesta build (compra nova, restaurar compra, login com Apple ID que já assina): pendentes, ver [em-aberto.md](em-aberto.md).
- Envio para revisão da Apple: só com OK do Felipe.

## Build 1.69 (1), enviada ao TestFlight em 11/dez/2026

- **Enviada ao TestFlight em 11/dez/2026** (archive do commit `eb68a6c`, Xcode 26.4), só para testadores internos, com OK do Felipe. **Não enviada para revisão da Apple.** No archive: 1.69 (1) no app e nas duas extensões, `NSPrivacyTracking` em `false`; no bundle, token do Mixpanel, chave `public_live` da Adapty, Supabase de produção, os alertas em português e os eventos `compra_aprovada_depois_da_falha` e `tipo_falha`, sem `PAYWALL_REAL`; o patch do `expo-superwall` compilado (conferido nos objetos `SuperwallDelegateBridge.o` e `SuperwallPlacementInfo+Json.o`). As chaves iOS do RevenueCat e do Superwall vêm do código (o `.env` tem `placeholder` no RevenueCat iOS, ignorado por não começar com `appl_`). Avisos do envio: símbolos do Hermes (inofensivo) e "a partir de abril de 2027, só com o SDK do iOS 27".
- Código: merge do `rotina-guiada` no `newdesign3` (commit `28d4cfb`, 10/dez/2026). Versão 1.69 (1) no `app.json` e nos arquivos nativos. `npm install`, prebuild sem `--clean` e `pod install` feitos; `tsc`, testes do `lib/` e das funções e i18n limpos.
- Conferido no app compilado: os textos do alerta de compra pendente em `SuperwallKit.bundle/pt*.lproj`; os dois trechos do patch do `expo-superwall` (ver [licoes-tecnicas.md](licoes-tecnicas.md), "Patch com mais de um trecho").
- Release no simulador: login com e-mail, paywall e "Restaurar compra" sem assinatura com o alerta em português. Uma conta nova não passa do scan de pele em Release no simulador (sem câmera; o desvio é só de desenvolvimento) nem do paywall sem compra; o que fica depois do paywall é testado numa build Debug do mesmo commit.
- Debug do mesmo código no simulador (11/dez/2026), com conta de teste nova (na lista do vigia):
  - primeira rotina com 5 fotos: lote pronto em 17 s; resultado "Montei sua rotina com 3 dos seus 5 produtos" igual à aba Rotina; "Continuar" leva à Home sem fechar o app;
  - mesmo produto em dois passos pelo seletor: sai do passo antigo (tela e banco), nos dois sentidos;
  - sair do resultado do lote para a aba Rotina (botão, X e troca de abas, 3 vezes): sem "Maximum update depth";
  - teto do lote com a resposta perdida (`niks-dev-perder-resposta-lote`): o reenvio acha o lote pelos caminhos; fila sem caminhos e de antes do lote do dia: reconhecida pelo teto ("enviada"); 1 lote no dia nos dois casos;
  - "falhou" e aprovação simulada na entrada do app: liberado aos 20 s, abre as boas-vindas do Premium. Paywall do cadastro e cadeado: testados na rodada anterior (mesmo código);
  - scan de pele com a rede caindo duas vezes: tentativas em 0, 2 e 6 s, sem erro na tela;
  - regressão: login, contador (passo "Hoje não" sem número), skincare até o nível subir, "Adicionar à estante" grava `tenho`, scan de produto.
  - Alerta de compra pendente: visto na tela com StoreKit local e Ask to Buy (11/dez), com o texto aprovado. A liberação depois do "Approve" não foi provada (ver [em-aberto.md](em-aberto.md)).
  - Não testados aqui: campos novos do `transaction_failed` com erro real da loja, carta abrindo na Home, pergunta de tipo de pele no cadastro.
- StoreKit local: usado só no teste do caso Mônica (11/dez) e retirado no mesmo dia. O scheme NIKS voltou ao original (sem `StoreKitConfigurationFileReference`) e o `ios/NIKS-teste.storekit` foi apagado; o simulador do teste também. Nada a tirar antes do archive.
- Envio para revisão da Apple: só com OK do Felipe.

## Checklist da build 1.68 (só consertos)

**1.68 (2) enviada para revisão da Apple em 10/dez/2026 às 18:01 UTC** (15:01 em Brasília), com lançamento automático depois da aprovação e liberação em etapas de 7 dias. A etapa vale só para a atualização automática; quem baixa o app pega a 1.68 na hora.

**Vigia da 1.68 (só leitura, ligado em 10/dez/2026 18:10 UTC).** Script local da sessão de build (`~/Developer/niks-ai-vigias/vigia168/vigia168.py`; como religar: [Vigias da sessão de build](#vigias-da-sessão-de-build-religar-depois-de-reiniciar-o-mac)). Nunca republica função nem muda config; a única escrita é o push de alerta pela `alertar_ia_push` (os mesmos destinos do alerta de IA).
- Lançamento: a cada 10 min confere se o rótulo da App Store saiu de "1.0.68" ou se 5+ pessoas usam a 1.68 em produção (Superwall, `isSandbox = 0`).
- Depois, a cada 30 min, compara 1.68 × 1.67 no mesmo período: compras da Superwall (`transaction_complete`, `meta.appVersion`) com mais de 1 h que viraram conta (`assinaturas_loja.user_id`), compras sem conta há mais de 1 h e erros novos em `erros_app` da 1.68 (que não apareceram na 1.67 em 14 dias). Se a 1.67 tiver menos de 30 compras no período, compara com a 1.67 nos 7 dias antes do lançamento. Base de 07 a 10/dez/2026: 94,3% das compras da 1.67 viraram conta.
- Alerta por push se a 1.68 ficar 5 pontos ou mais abaixo, com pelo menos 30 compras na 1.68 (no máximo um a cada 12 h).
- Resumo para o Felipe 3 h depois do lançamento e depois um por dia; termina 7 dias depois do lançamento.
- Não mede (sem fonte acessível): "Ainda não recebemos a confirmação" (`compra_confirmacao_esgotada`) e `compra_confirmacao_restaurar_falhou`, que só existem no Mixpanel (JQL com 403); e as chamadas da `confirmar-compra` com e sem `transacao`, que ficam só nos logs da função.

Antes, **1.68 (2) enviada ao TestFlight em 10/dez/2026** (commit `eeb039f`: a 1.68 (1) + PR #33, compra de quem volta a assinar e "Restaurar compra" sem beco; pede a `confirmar-compra` v5, no ar desde 10/dez; não enviada para revisão). Antes, **1.68 (1) enviada ao TestFlight em 10/dez/2026** (archive do Xcode, da pasta oficial, commit `1663f93`; não enviada para revisão). Entraram: os consertos da PR #30, a proposta do lote, "Tipo de pele" e "Quero comprar", as fotos do lote tentando de novo, a folha por baixo da carta, `nivel_subiu` no skincare, o "Agora não" e a Adapty em modo observador (PR #31). Ficaram de fora os dois itens abaixo. Os passos 4 e 5 (Release e teste no simulador) foram pulados; o teste é no TestFlight. Falta: criar a versão "1.68" no App Store Connect e anexar a build, só com OK do Felipe.

Não entrou no código da 1.68 (fica para a próxima):

- Impedir o mesmo produto em dois passos da rotina (app).
- Consertar loop 'Maximum update depth exceeded' na tela da rotina: feito no branch `rotina-guiada` (1.69), causa e conserto em [licoes-tecnicas.md](licoes-tecnicas.md).

1. **Juntar.** Com o OK, juntar `release/1.68` no `newdesign3` e atualizar `~/Developer/niks-ai` (a única pasta que gera build). Conferir que o `newdesign3` local é igual ao do GitHub.
2. **Projeto iOS.** `npm install`, `npx expo prebuild -p ios` (sem `--clean`) e `pod install` de dentro de `ios/`. Conferir a versão nos arquivos nativos (seção "Versão" acima):
   - `CFBundleShortVersionString` 1.68 e `CFBundleVersion` 1 em `ios/NIKS/Info.plist`;
   - `MARKETING_VERSION = 1.68` e `CURRENT_PROJECT_VERSION = 1` nos 6 blocos do `project.pbxproj` (app, NIKSShare, NIKSAction);
   - `EXUpdatesRuntimeVersion` em `ios/NIKS/Supporting/Expo.plist`.
3. **Antes de compilar.** `df -h /System/Volumes/Data`; `.env` com o token real do Mixpanel (não `placeholder`); `npx tsc --noEmit` limpo; testes do `lib/` e das funções passando (seção "Testes"). Conferir o código de saída de cada comando (sem `timeout`).
4. **Compilar Release no simulador**, com `HERMES_CLI_PATH` na linha do `xcodebuild`, num simulador criado só para isso (apagar no fim). Log em arquivo.
5. **Testar no simulador**, com uma conta de teste (mocks só no simulador; reiniciar o app depois):
   - **Login:** entrar com e-mail; sair e entrar de novo. Sessão caída na aba Rotina leva ao login ou à tela "Não conseguimos carregar sua rotina", nunca a "Carregando…" sem fim.
   - **Rotina carregando:** abre com a rotina; sem rede, cai na tela de erro e "Tentar novamente" volta a carregar.
   - **Contador:** o número de cada passo vai de 1 ao total do contador; passo de outro dia ("Hoje não · Use só…") fica com o círculo vazio, também com a rotina concluída.
   - **"Tenho em casa":** marcar um produto e vê-lo na estante como "tenho". Produto recomendado do catálogo escolhido num passo entra como "Quero comprar".
   - **Scan de produto:** escanear um produto e ver o resultado.
   - **Tipo de pele no cadastro:** a pergunta aparece em 2º, depois do sol, com a tela antiga; voltar leva à pergunta do sol; a resposta grava `users.tipo_pele`.
   - **Mesmo produto em dois passos:** pôr no passo um produto que já está noutro passo do mesmo período não deixa o produto nos dois.
   - **Proposta do lote:** com a rotina mudada depois das fotos, o resultado mostra "Usar a nova rotina" e "Manter a atual"; fechar no X e tocar em montar de novo reabre o resultado.
   - **Fotos do lote sem rede:** no "Pronto, montar minha rotina", cortar a rede no simulador durante o envio e voltar em até 2 s: o lote sobe sem a mensagem "Não deu para montar sua rotina". Com a rede cortada por mais tempo, a mensagem aparece depois das 3 tentativas.
   - **Carta e skincare:** com uma carta abrindo sozinha na home, tocar em "Iniciar skincare" logo em seguida: a carta fica, sem a tela "em folha"; depois de fechar a carta, o botão abre o skincare.
   - **"Agora não" na pergunta da assinatura** (Apple ID do simulador com assinatura de sandbox de outra conta): vindo da rotina pronta, volta para ela; vindo do app (sem tela atrás), abre o login.
   - **Nível no modo pontos:** com uma conta de teste perto de subir de nível, concluir o skincare: `nivel_subiu` chega com `origem: skincare`.

   **Adapty em modo observador** (só se a PR `feat/adapty-observador` entrou; pede OK do Felipe). O SDK `react-native-adapty` 4.6.0 vai por CocoaPods (`iosDisableSPM: true` no `app.json`), sem `use_frameworks`; o prebuild só acrescenta um bloco no `Podfile` (`adapty_disable_spm!`); `Info.plist` e `PrivacyInfo.xcprivacy` não mudam. Pods Adapty 4.6.1 resolvidos em 09/dez/2026 numa worktree, sem compilar.
   - Antes de compilar: `EXPO_PUBLIC_ADAPTY_IOS_KEY` (chave **pública** do SDK, `public_live_…`) no `.env`, vinda de `~/Developer/niks-ai-segredos/adapty.env`. Sem ela, a Adapty fica desligada e o resto do app segue igual. Conferir no bundle com `grep -c -a -F` sem imprimir o valor.
   - Se o `pod install` ou a compilação falharem por causa da Adapty: tirar a PR da 1.68; não trocar para `use_frameworks` (mexe no MediaPipe, no Google Sign-In e no `-ObjC`).
   - **Compra em Sandbox, em Release no iPhone, com Sandbox Tester NOVO** (o simulador não basta):
     1. onboarding → `paywall_onboarding` → comprar. O pós-compra abre como antes; `purchase_completed` no Mixpanel; a compra em `assinaturas_loja`.
     2. Na Adapty (Profiles / Event feed, ambiente Sandbox): um perfil com a compra, com o id do Supabase depois do cadastro.
     3. Cancelar a folha da Apple → downsell → comprar. Mesmo resultado; a compra aparece **uma vez** na Adapty.
     4. Fechar e reabrir o app: entra direto (o portão não mudou). Nenhum aviso ou tela novos (a Adapty não mostra nada).
     5. "Restaurar" no paywall: entra como antes; não gera compra nova na Adapty.
     6. Sair da conta e criar outra sem comprar: paywall, como antes.
     7. No Console do Mac (Release), nenhum erro da Adapty em loop. Sem a chave no `.env`, o app funciona igual.
6. **Archive e envio ao TestFlight** (seção "Archive e TestFlight"), com `<versão>` 1.68 e `<n>` 1. Conferir no archive a versão do app e de cada `PlugIns/*.appex`, `NSPrivacyTracking` em `false` e os `EXPO_PUBLIC_*` no bundle (sem imprimir o valor).
7. **App Store Connect.** Criar a versão com o nome **"1.68"**, igual ao `app.json` (não "1.0.69"), e anexar a build 1.68 (1). Textos da versão: OK do Felipe.
8. **Depois de aprovada.** `curl -s "https://itunes.apple.com/lookup?bundleId=br.com.niksai.app&country=br" | grep -o '"version":"[^"]*"'` deve mostrar "1.68". Registrar versão e data nos docs. Subir `grupos_config.versao_minima` só com decisão do Felipe.

## Vigias da sessão de build (religar depois de reiniciar o Mac)

Desde 10/dez/2026 ficam em `~/Developer/niks-ai-vigias/` (a pasta temporária da sessão some no reinício). Todos só leem o banco, menos o que está dito em cada um, e nenhum republica função. O estado e os logs ficam na mesma pasta, então cada um continua de onde parou. Reiniciar o Mac mata os processos e a sessão do Claude, e com ela o lembrete de hora em hora.

**Religar:** abrir o Claude Code em `~/Developer/niks-ai` e colar:

> Religue os vigias da sessão de build conforme docs/operacao.md ("Vigias da sessão de build"): rode em segundo plano, cada um com `caffeinate -i`, os quatro comandos da tabela que ainda estão no prazo, confira a última linha do log de cada um e recrie o lembrete de hora em hora com o texto abaixo. Não mude nada no banco.

| Vigia | Comando | Prazo | Escreve no banco? | Desligado por algumas horas |
|---|---|---|---|---|
| Gravador único | `caffeinate -i ~/Developer/niks-ai-vigias/vigia.sh` | até o Felipe avisar que a 1.68 está na loja (teto 30/jun/2027) | Só se disparar: `rotina_config.gravador = 'desligado'` (ignora lote com foto não reconhecida, e lotes, propostas e erros de tela de conta de teste; ver em-aberto) | O gravador segue em `todas` sem vigia. As contagens são desde datas fixas, então um erro que aconteceu no intervalo dispara na primeira leitura ao religar. |
| Lançamento da 1.68 (compra → conta) | `caffeinate -i python3 ~/Developer/niks-ai-vigias/vigia168/vigia168.py` | 7 dias depois do lançamento | Só o push de alerta (`alertar_ia_push`) | Se a 1.68 lançou no intervalo, ao religar ele acha pela App Store e conta desde a data de lançamento da loja. Alerta e resumo atrasam; nada se perde. |
| Propostas do lote | `caffeinate -i python3 ~/Developer/niks-ai-vigias/vigia168/vigia_proposta.py` | 14 dias depois do lançamento | Só o push de alerta | Conta tudo desde o lançamento, então recupera o intervalo; o alerta atrasa. |
| Fila da busca de ingredientes | `caffeinate -i ~/Developer/niks-ai-vigias/fila-busca.sh` | até 12/dez/2026 03:00 UTC | Chama a `ingredientes-piloto` (modo fila; segredo em `piloto/`, não copiar para o repo) | As linhas "buscando" só esperam mais. Nada se perde. |

Lembrete de hora em hora (CronCreate, minuto 23), texto:

> Vigia da 1.68: leia ~/Developer/niks-ai-vigias/vigia168/PENDENTE. Se não existir ou estiver vazio, não faça nada. Se tiver linhas: para cada resumo_*.txt, mande ao Felipe o resumo (curto, sem dados pessoais) e uma notificação; "LANCOU": avise que a 1.68 apareceu na loja; "FIM": avise que terminou e apague este lembrete. Depois esvazie o PENDENTE. Confira se vigia168.py, vigia_proposta.py e vigia.sh ainda rodam; se algum morreu, avise. Nunca publique, migre ou mude config.

Conta de teste para o vigia do gravador ignorar: acrescentar o id numa linha de `~/Developer/niks-ai-vigias/contas-teste.txt` (vale na próxima leitura, sem reiniciar).

Sem o lembrete, nada se perde: o `PENDENTE` guarda os resumos até alguém ler.

Não religar (terminam antes de 21:30 de Brasília de 10/dez/2026): o vigia do scan (`vigia-scan.sh`) e o da reserva da busca (`vigia-busca.sh`), ambos até 21:00 UTC. Os vigias do luna e da régua são de outras sessões, ficam em `~/Developer/niks-ai-backups/` e também terminam antes (luna 21:00 UTC; régua 11/dez 00:24 UTC).

## Checagem da Adapty (15/dez/2026, só leitura)

Feita às ~20 h UTC, sem mudar nada. Fontes: CLI da Adapty (`analytics chart`, `stores status`), ClickHouse do Superwall (app 40128, `integration = 'app_store_connect'`, `isSandbox = 0`), `apple_notificacoes`, `loja_eventos` e `assinaturas_loja`. Dias em UTC. Saídas da Adapty em `~/Developer/niks-ai-backups/2026-12-09_adapty/checagem-15dez/`.

- **Versões com o SDK:** 1.68 (2) (`eeb039f`, em uso na loja desde 11/dez), 1.69 (`eb68a6c`, desde 12–13/dez) e 1.70 (`846613a`, desde 15/dez). Nas três: `observerMode`, `activateUi: false`, sem IP e sem IDFA, `iniciarAdapty` no layout raiz, `identificarAdapty` no identify do Mixpanel, `sairAdapty` no logout, `reportarCompraAdapty` no `transactionComplete`. Chave do `.env` = `public_live_`, mesmo hash da de `adapty.env`. Instalações contadas pela Adapty: 40 (10/dez), depois de 1.264 a 2.798 por dia.
- **Notificações da Apple:** chegam à Adapty pelo repasse da `apple-notificacoes` (a URL no App Store Connect é a nossa). Última na Adapty às 19:36:15 UTC, a mesma registrada pela função. Repasse ao Superwall em 200 em 100% dos dias, de 09 a 15/dez. O RevenueCat não recebe as notificações da Apple (desde 19/nov); segue sabendo das compras pelo SDK dele, manda ao Superwall (integração `revenue_cat`) e ao `revenuecat-webhook`.
- **Compras novas, por dia (Apple `SUBSCRIBED/INITIAL_BUY` · Superwall · Adapty):** 10/dez 168 · 168 · 167; 11/dez 99 · 99 · 99; 12/dez 129 · 129 · 129; 13/dez 181 · 181 · 181; 14/dez 147 · 146 · 147; 15/dez (parcial) 177 · 175 · 172. No dia 10, antes do SDK na loja, a Adapty já contava as compras: as notificações bastam, inclusive para quem está em versão sem o SDK.
- **Receita bruta em USD, 10 a 15/dez:** Superwall US$ 18.931 (compras e renovações; R$ 108.707) com US$ 1.810 de reembolsos (89, igual à Apple). Adapty US$ 16.866 de receita bruta, que já desconta os reembolsos no dia da compra (US$ 1.729 de reembolsos de verdade e US$ 305 de troca de plano, que ela conta como reembolso). Somando os reembolsos de volta, cada dia fica a menos de 1% do Superwall (14/dez +0,9%, 15/dez parcial −1,3%). Adapty depois da comissão: US$ 14.336; depois de impostos: US$ 11.709. A Adapty só mostra USD.
- **Assinaturas ativas:** Adapty 1.427 (MRR US$ 3.779) × nossa base 3.610 com acesso (1.782 renovando). A diferença é o histórico de antes de 10/dez, que ainda não foi importado.
- **Erros:** nenhum erro com "adapty" em `erros_app`; o SDK não manda erro ao Mixpanel (falha fica em silêncio, por desenho); Sentry sem DSN. Sem compra em dobro (contagens iguais à Apple). Nenhuma conta de `contas-teste.txt` com compra de produção desde 10/dez; as compras de sandbox não entram nos números da Adapty.
- **Não conferido:** o `customer_user_id` dos perfis na Adapty (o CLI não lê perfis) e o relatório de vendas da App Store Connect (falta o número de vendedor).
- **Histórico:** nenhuma migração criada na Adapty; o arquivo de 09/dez (3.503 linhas) não foi enviado. Falta decidir entre o Cloud Export do RevenueCat e o arquivo.

## Comparação antes × depois das trocas de modelo de IA (15/dez/2026, só leitura)

Feita às ~20:15 UTC, sem mudar nada. Fonte: `ia_custos`, com custo **estimado** por tokens × tabela de preços de `_shared/ia-custos.ts` (luna 0,10/0,50; mini 0,75/4,50; Sonnet 2/10 por 1M). Não é o gasto do painel: a chave da OpenAI do projeto não lê a API de custos (403) e não há acesso ao console da Anthropic. Contas de `contas-teste.txt`, de `contas_teste` e com compra de sandbox (`assinaturas_loja` e `loja_eventos`) ficam de fora. TestFlight sem compra não dá para separar, e a análise rápida roda antes da conta existir. "Ativas" = contas com IA, rotina concluída, mensagem no chat, scan ou análise de pele na janela. Cada janela "antes" tem o mesmo tamanho da "depois".

**Trocas.** (1) **Forçada, 06/dez ~17:40 UTC, sem publicação:** a conta 3 da Anthropic chegou ao limite do ciclo e as outras duas estavam sem crédito desde 01/dez. O código caiu sozinho no `gpt-5.4-mini` em scan, chat, SOS, identificação de produto de casa e da rotina. A identificação do scan e a busca de ingredientes ficaram sem resposta até 09/dez. (2) **Decidida, 09/dez:** `gpt-6-luna` a 100% (`ia_modelos_config`): análise rápida 18:34 (`analise-rapida` v16; esforço `none` na v19, desde 10/dez 16:40), pele 18:38 (`analyze-skin` v64) e 19:47 (`analyze-skin-app` v31), scan 18:48 (`analisar-produto` v55/v57), identificação 18:58 e busca de ingredientes 19:21 (v56). No scan, na identificação e na busca, o luna só atende **sem conta da Anthropic**: o Sonnet e o Haiku voltam primeiro quando houver crédito (conta 1 renova em 17/dez). `recomendar-produtos`, `montar-rotina-com-produtos` (motor) e `generate-protocol` não mudaram de modelo (mini).

| Função (antes → depois) | Janelas | Custo total | Por 1.000 chamadas | Por 100 ativas | Tempo médio · p90 | Reserva / falhas | Qualidade |
|---|---|---|---|---|---|---|---|
| Análise rápida (mini → luna) | 03–09/dez × 09–15/dez (6,1 d) | US$ 51,47 → 5,37 | 2,41 → 0,34 | 3,25 → 0,33 | 1,8 s · 2,2 s → 2,8 s · 4,3 s (desde o `none`: 2,6 s · 3,8 s) | 0 → 1,0% na reserva desde o `none` (167 estouros no total); JSON inválido 0,09% | Conversão em conta 7,9% → 8,0% |
| Pele `analyze-skin` (mini → luna) | 03–09 × 09–15/dez | US$ 33,12 → 3,08 | 18,71 → 2,58 | 2,09 → 0,19 | 9,3 s · 11,0 s → 13,6 s · 16,5 s | 0 → 3 (erro/JSON, foram ao mini) | Score médio 79,9 → 81,5. A foto aparece como "média" em 62% (antes 28%) e a confiança mostrada cai de ~84% para ~77% (a tela mostra as duas) |
| Pele `analyze-skin-app` (mini → luna) | 03–09 × 09–15/dez | US$ 3,65 → 0,70 | 20,07 → 2,69 | 0,23 → 0,04 | 10,0 s · 11,8 s → 14,3 s · 16,7 s | 0 → 2 estouros | Mesmo padrão do `analyze-skin` |
| Scan (Sonnet → mini, forçada) | 03–06 × 06–09/dez (3,05 d) | US$ 44,87 → 34,71 | 15,70 → 7,37 | 5,43 → 3,04 | 8,8 s · 10,2 s → 4,2 s · 5,1 s | 100% sem Anthropic | Sem lista de ingredientes em nenhum scan (identificação parada); "evitaria" 6% → 12% |
| Scan (mini/Sonnet → luna) | 03–09 × 09–15/dez | US$ 79,40 → 6,48 | 10,50 → 1,12 | 5,01 → 0,40 | 5,9 s · 9,4 s → 6,7 s · 8,7 s | 2 estouros, 1 erro | Com lista 9% → 26%; sem nome 33 → 10. Notas e veredito mudaram pela régua (desde 21:25 de 09/dez), não pelo modelo: "evitaria" 10% → 2%, nota média 76,8 → 77,5. Amostra de 40: 80% certos, 5% errados |
| Identificação do scan (Haiku → luna) | 30/11–06/12 × 09–15/dez | US$ 0,59 → 0,86 | 0,13 → 0,14 | 0,05 → 0,05 | 1,3 s · 1,7 s → 2,4 s · 4,1 s | 13 foram ao mini | No teste de 09/dez: luna 87%, mini 75% de marca e nome certos |
| Busca de ingredientes (Haiku → luna) | 30/11–06/12 × 09–15/dez | US$ 9,49 → 15,85 | 15,8 → 22,9 | 0,77 → 0,98 | 10,6 s · 15,0 s → 7,4 s · 9,6 s | 2 estouros | Scans com lista: 22% (03–06/dez) → 26% |
| Chat (Sonnet → mini, forçada) | 27/11–06/12 × 06–15/dez (9,1 d) | US$ 34,83 → 32,06 | 22,87 → 9,99 | 2,34 → 1,46 | 4,8 s · 7,2 s → 1,9 s · 2,8 s | Mensagem sem resposta: 2 → 25, sendo 18 na queda da OpenAI de 07/dez | Mensagens por conversa 5,7 → 6,3; conversas de uma mensagem só 15,5% → 16,8% |
| SOS espinha e conversa do SOS (Sonnet → mini, forçada) | 27/11–06/12 × 06–15/dez | US$ 4,53 → 2,72 | ~10,8 → ~3,0 | 0,30 → 0,13 | 2,9 s · 3,8 s → 1,7 s · 2,3 s | 100% sem Anthropic | Conversas de uma mensagem só 71% → 70% |
| Identificação na rotina e de produto de casa (Haiku → mini, forçada) | 27/11–06/12 × 06–15/dez | US$ 1,46 → 18,62 | ~0,27 → ~1,80 | 0,09 → 0,85 | 1,4–1,7 s · ~2,0 s → 1,7 s · 2,3 s | 100% sem Anthropic | Lotes de rotina com erro 6,6% → 1,0% (há outros consertos no meio) |

**Ritmo atual (estimativa, volume diário de depois × 30, dólar a R$ 5,74 de 11/dez).** A troca decidida para o luna economiza ~US$ 430/mês (~R$ 2.480): rápida US$ 160, scan US$ 180 (contra o mini), pele US$ 95 + 23, identificação 0 e busca −US$ 24. A troca forçada para o mini, contra a Anthropic, economiza mais ~US$ 105/mês (~R$ 600): chat 136, SOS 23, identificações −52. Mas a Anthropic tinha teto de US$ 99 por conta e por ciclo, então parte desse valor nunca seria gasto. Hoje essas funções custam ~US$ 11 por dia (~US$ 340/mês).

**Veredito.** Custo: melhor em todas, menos a busca de ingredientes e as identificações da rotina e de produto de casa (piores, mas pequenas em valor). Qualidade: igual na rápida, no scan, no chat e no SOS; melhor na identificação do scan (de nada para 87%) e igual ou melhor na busca; **pior no que a usuária vê na análise de pele** (selo de foto "média" e confiança menor, com score igual). Velocidade: luna mais lento que o mini na pele (+4 s) e na rápida (+0,8 s); o mini no chat e no SOS é mais rápido que o Sonnet.

**Sugestão (não aplicada):** na pele, conferir em 40 selfies, luna × mini, se o "média" é calibração do modelo ou foto pior. Sendo calibração, decidir a qualidade da foto e a confiança no código (com os critérios do prompt) ou não mostrar o selo quando for "média". E decidir antes de 17/dez se o scan volta ao Sonnet quando a conta 1 renovar: o luna custa ~14× menos que ele.

## Quando o build falha

| Sintoma | Causa e saída |
|---|---|
| Log não diz o motivo | `gunzip -c <xcactivitylog> > /tmp/build.log`, em `~/Library/Developer/Xcode/DerivedData/NIKS-*/Logs/Build/` |
| Tarefa falha sem imprimir | Ela morreu: `~/Library/Logs/DiagnosticReports/` |
| "Compile asset catalogs failed" | CoreSimulator: `xcrun simctl shutdown all` e `launchctl remove com.apple.CoreSimulator.CoreSimulatorService` |
| `RCTPackagerConnection` indefinido | RN pronto em vez de compilado: manter `buildReactNativeFromSource: true` |
| `No member named 'thread'` | Falta `patches/react-native+0.83.4.patch` |
| Erro no pod `fmt` | `plugins/withFmtCxx17.js` (fmt 11.0.2 em C++17) |
| Alerta de compra pendente do Superwall em inglês ou com "responsável" | `plugins/withSuperwallTextos.js` (reescreve a tradução `pt*` do pod no `pod install`; conferir no `ios/Pods/SuperwallKit/.../pt_BR.lproj/Localizable.strings`) |
| Parado em "Planning build" | Pasta no iCloud |
| `hermesc: No such file` | Falta `HERMES_CLI_PATH` |
| "Provisioning profile doesn't include the device" | `-allowProvisioningDeviceRegistration` |

## Patches e extensões

- `patches/`: `react-native+0.83.4`, `expo-share-intent+6.1.1`, `expo-superwall+1.0.9` (motivo real da falha de pagamento; é Swift, exige build nova).
- Atualizou um pacote com patch? Veja se o upstream já corrigiu; senão `npx patch-package <pacote>` e leia o patch antes de commitar.
- Não recriar o patch do `@expo/cli`.
- A target da Share Extension não pode se chamar `NIKS`. A Action Extension usa storyboard, nunca `NSExtensionPrincipalClass`.
- Share Extension no simulador exige build assinado.
- Ícone da ação: `node assets/action-extension/gerar-icone.js`.
- `niks-face-tracker`: sem ARKit nem SceneKit (a Apple recusou), sem linkar `MediaPipeTasksVision` direto, `-Wl,-ObjC` obrigatório. Mudou Swift em `modules/`: build nativa nova.
- Assets sem acento no nome.

## Banco e migrations

**Toda migration em produção, por menor que seja, só com OK. Uma por vez. Nunca `supabase db push`.**

```bash
supabase migration list --linked
supabase db query --linked -f supabase/migrations/<arquivo>.sql
supabase migration repair --status applied <timestamp>
```

1. Teste antes em PGlite: `cd supabase/tests/pglite && npm install && node produtos_casa_ex_convidada.mjs`. Gravação do "Completar perfil" contra o Postgres: `deno test --no-lock --no-config --no-check -A supabase/tests/completar_perfil_test.ts`. A da trava: ver o cabeçalho de `supabase/tests/rotina_trava_test.mjs`. Aplique 2 vezes para provar que é idempotente.
2. Backup das definições e arquivo de volta em `~/Developer/niks-ai-backups/<data>_<tema>/`.
3. DDL que pode falhar vai em `begin … commit`.

**Recálculo em lote fora de uma função (caso de 14/dez/2026, nota nos recomendados).** Script local em Deno que importa o código do pacote **publicado** (a pasta do deploy, não o repo), com a chave de serviço só no ambiente (`supabase projects api-keys`, nunca impressa). Três passos: backup da tabela inteira em arquivo JSON; simulação que grava o resultado num arquivo, sem escrever no banco; gravação em lotes de 100 que relê cada linha e só grava se ela ainda for igual à do backup (se a usuária regerou no meio, pula). IA não entra nesse caminho: IA só por Edge Function. O gatilho `trava_recomendacoes` roda em cada gravação e tira o que é contraindicado para ela. Arquivos do caso em `~/Developer/niks-ai-backups/2026-12-14_c1c2_i1/`.

**Tirar um produto de um passo da Minha rotina pelo banco (caso de 14/dez/2026, Anua de 3 contas).** Backup das linhas e arquivo de volta; numa transação, `colecao_item_id = null` por `id` do passo (conferindo o item antigo no `where`) e `registrar_evento_rotina` com o motivo. O gatilho `minha_rotina_edicao` avança a revisão sozinho (`alterada_por = 'sistema'`), e o app não regrava a cópia antiga. Arquivos em `~/Developer/niks-ai-backups/2026-12-14_anua_rotina/`.

**Recálculo da nota dos itens de lote da estante (14/dez/2026, 20:45 a 20:50 UTC).** Itens de lote do motor novo com a nota fixa de antes (80 aceito, 25 cortado). Simulação offline primeiro: exportar só lendo (itens, linhas da `produtos_ingredientes` das marcas, `users`, último `skin_scans`, `coach_memories` ativas) e calcular com `chaveProduto` + `escolherLinha` (a mesma lista que a estante acha) e `fichaDaLista` + `notaRegua`, importando o código do pacote publicado (o repo tem termos em inglês no `detectar.ts` e no `perfil.ts` que o scan não tem: 9 notas diferiam de 2 a 9 pontos e foram gravadas com o do pacote). Gravado: 2.779 itens aceitos com lista ganharam a nota e o veredito da régua (664 viraram "com ressalva", 1 "evitaria"); 66 cortados com lista ficaram com a nota da régua quando ela é menor que 25 (o veredito segue "evitaria"); 3.529 aceitos sem lista ficaram sem nota. A % e o veredito vão juntos em `colecao_produtos.compatibilidade` e em `product_scans.resultado`, para o scan e a estante mostrarem o mesmo; 312 itens ficaram como estavam (nota igual, cortados com nota 25 ou mais, cortados sem lista). Lotes de 400 numa transação, cada `update` conferindo o valor antigo; todos os 6.374 gravaram nas duas tabelas. Backup, plano, saídas e volta em `~/Developer/niks-ai-backups/2026-12-14_recalculo_notas/`.

**Produto com salicílico na rotina de quem amamenta (14/dez/2026, 20:43 UTC).** Achado no recálculo: 2 itens de lote (29 e 30/nov, aceitos sem lista) de duas contas que amamentam têm ácido salicílico na lista da tabela (par exato, site oficial). Os dois ficaram com nota 5, "evitaria" e o motivo do motor ("Tem ácido salicílico, que a gente evita na gravidez e na amamentação."), no item e no scan; o limpador saiu do passo da rotina da noite de uma das contas pelo processo do Anua (revisão 1 → 2, `alterada_por = 'sistema'`; evento `suporte_remocao_produto`). Arquivos e volta em `~/Developer/niks-ai-backups/2026-12-14_salicilico_amamentacao/`.
4. Confira se o número da migration já não é de outro branch (aconteceu com `20261231120000`).
5. Registre aqui ou em `servidor-e-funcoes.md` a data da aplicação.

**DELETE em produção só por `id` explícito**, depois de listar. Vale para Storage e conta de teste. Incidente de set/2026: um delete por `user_id` apagou 21 linhas em vez de 5. UPDATE, idem. Limpeza de Storage pela API (`.remove()`), nunca `delete from storage.objects`.

- Leitura: `begin read only; select …`. Uma pergunta por chamada; duas devolvem só a última.
- CHECK e colunas antigas nasceram fora das migrations. Confira ao vivo antes de usar um status novo.
- Marca nova entra em `marcas_faixa_preco` antes dos produtos (erro 23514 derruba o lote). Marca em uso não se apaga.
- Foto de produto: recorte em fundo branco, 800×800, WebP sem perdas; `imagem_url` por id.
- Cartas: `node scripts/cartas/importar.mjs`. **Reimportar o CSV volta `ativa` ao valor do arquivo (hoje `nao`) e desliga cartas e pontos de todas.** Não desative as colecionáveis: o sistema exige uma ativa. Ativar só por id.
- Desligar o modo pontos: `update cartas_config set regras_v2 = jsonb_set(regras_v2, '{pontos_diretos,ativa}', 'false') where id = 1;`
- Desligar o lote v2: `update motor_config set lote_v2 = 'desligado', atualizado_em = now() where id = 1;`
- Desligar o gravador único da rotina (todo mundo volta às funções de antes): `update rotina_config set gravador = 'desligado' where id = 1;`. Volta completa (funções e gatilho): `supabase/rollback/20261231170000_rotina_gravador_unico_volta.sql`. Scripts de volta ficam em `supabase/rollback/`, fora de `migrations/`, para nunca serem aplicados como migration.
- Erros do app: `select criado_em, tela, nome, mensagem, versao, build from erros_app order by criado_em desc limit 50;`

## Publicar Edge Function

Só com OK, e partindo do que está **no ar**. O repo e o ar diferem (ver [servidor-e-funcoes.md](servidor-e-funcoes.md#repo--ar)).

1. Uma pasta vazia por função: `supabase functions download <nome> --project-ref <ref> --use-api`. **O download sobrescreve `_shared`.** Incidente de 09/nov/2026: o chat subiu com o `_shared` de outra função e caiu por 10 minutos; a volta falhou pelo mesmo motivo.
2. Guarde a cópia como backup e aplique a mudança como patch sobre ela. Não copie arquivos do repo.
3. `deno check` e testes.
4. `scripts/publicar-funcao.sh <nome> <versão no ar> <pasta do backup> <pasta de publicação>` (confere antes e depois e mantém a checagem de login como está), ou à mão: `supabase functions deploy <nome> --use-api --workdir <pasta> --project-ref <ref>`, com `--no-verify-jwt` nas marcadas "não" na tabela. `generate-protocol`, `analise-rapida`, `generate-skin-preview`, `delete-account` e `identificar-produto-casa` vão **sem** a flag. `analyze-skin` vai com.
5. Confira: OPTIONS responde 200; em 503, olhe o erro de boot nos logs. Teste o caminho real.
6. Traga a mudança para o repo no mesmo dia e atualize a tabela.

Quando o ar ficou à frente do repo (caso de 14/dez/2026, `analisar-produto` v65 a v69 e `recomendar-produtos` v55): baixe cada função em pasta própria, ache no backup a versão de antes da mudança e faça `git merge-file <repo> <base> <ar>` arquivo por arquivo. Não copie o `_shared` do ar por cima: cada função leva um diferente e apagaria código do repo. Depois confira com `diff` que os arquivos da mudança ficaram iguais aos do ar e rode os testes.

- Testar sem tocar a do ar: copie para `<nome>-teste`, publique e apague no fim.
- Mudou `_shared/scanCutout.ts`: publique `analisar-produto`, `recortar-produto` e `montar-rotina-com-produtos`.
- O detector de ativos tem cinco cópias, contando `_shared/motor/detectar.ts`. Mudou uma, mude todas.
- `analyze-skin` e `analyze-skin-app` são separadas, com o mesmo schema: bug clínico se corrige nas duas.
- Não importe imagescript de deno.land (use `_shared/imagescript`).
- GPT-5: `max_completion_tokens`, nunca `max_tokens`. Teto de 16.000 não baixa (cortava respostas).
- Cache da Anthropic: nada variável antes da marca.
- Streaming: `TransformStream` com `waitUntil`, nunca `tee()`.

## Testes

```bash
npx tsc --noEmit -p . > /tmp/tsc.log 2>&1; echo $?
deno test --no-lock --no-config --unstable-sloppy-imports --allow-net=0.0.0.0,127.0.0.1,localhost lib/
cd supabase/functions && deno test --no-lock --config deno.json --allow-env .
node scripts/i18n/conferir.mjs
```

Este Mac não tem `timeout`: prefixar com ele faz o comando não rodar e parecer limpo. Confira o código de saída. Use `--no-lock`.

## Simulador e aparelho

- Abrir no Metro: `xcrun simctl openurl booted "niks-ai://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"`. Release ignora o Metro.
- iPhone não acha o servidor: `EXPO_UNSTABLE_BONJOUR=1` no `expo start`, ou abra apontado com `devicectl … --payload-url`.
- Recarregar: `DevSettings.reload()`. `POST /reload` não funciona. Rota nova só aparece reabrindo o app.
- Depurador: `curl localhost:8081/json/list`, alvo "React Native Bridgeless", `Runtime.evaluate`. Hermes recusa `async/await` e `class`; guarde promessas em `globalThis`. Não conecta pelo túnel.
- Hora falsa: deslocar mais de 50 min desloga.
- Relógio atrasado (teste do 401): o simulador usa o relógio do Mac, que pede senha de administrador. No depurador, troque `Date.now` por `Date.now() - 2 h` antes de entrar na conta: a biblioteca de login só lê `Date.now`. Depois espere 1 h (o token vence no servidor, e o app acha que faltam 3 h).
  - Teste do branch `renovar-sessao-401` em 12/dez/2026, com conta de teste nova, debug no simulador:
    - Antes da correção, o banco e o scan de produto davam 401 com o token que o app tinha.
    - Com a correção, banco 200, scan 400 (corpo vazio de propósito, sem IA) e `functions.invoke` 400, com uma renovação só para os três pedidos simultâneos.
    - Chat por XHR: 401 com o token velho; reenviado com o token renovado, 400.
- Mocks: só no simulador. Reinicie o app antes de devolver. O Supabase guarda um `fetch` próprio: troque `supabase.rest.fetch` e `supabase.storage.fetch`.
- O Mixpanel envia em dev: silencie no cliente, nunca use `optOutTracking()`.
- Não existe haptic no simulador. Emoji "?" no chat é defeito do simulador iOS 26.3.
- Simulador criado para teste é apagado no fim (`xcrun simctl delete <UDID>`).
- Zerar o iPhone de dev: copie um arquivo para `Documents/niks-dev-zerar` com `devicectl device copy to` e reabra pelo dev client. Não apaga assinatura de teste do Apple ID.
- "Caí na tela errada": veja primeiro em qual build está.
- Não grave vídeo de animação sem pedido.

## Apple, privacidade e moderação

- Denunciar, bloquear, sair e remover ficam visíveis; resposta em 24 h (regra 1.2). "Apagar conta" fica visível.
- Trocou fornecedor de IA: mude o texto de consentimento, a Política e a declaração à Apple.
- Moderação que falha não publica a foto.
- Depoimento e foto de pessoa real só com autorização.
- Catálogo e IA nunca recomendam retinoide, salicílico ou medicamento a gestante, lactante ou tentante.

## Incidentes que viraram regra

| Data | O que houve | Regra |
|---|---|---|
| set/2026 | Delete por `user_id` apagou demais | DELETE só por id |
| out/2026 | Push em massa com URL de 15 KB falhou por dias | Lembretes locais; lotes pequenos |
| 16/out/2026 | OpenAI levando 75 a 115 s | Teto em toda chamada (falta em `analyze-skin`) |
| 01–08/nov/2026 | Replicate sem crédito, 371 scans sem recorte | Push de alerta ao dono |
| 05–12/nov/2026 | Catálogo de cartas sem carta ativa | Não reimportar sem conferir `ativa` |
| 09/nov/2026 | Compra transferida para outra conta | Só com compra ou restauração na sessão |
| 09/nov/2026 | Chat caiu por `_shared` trocado | Pasta por função |
| 09/nov/2026 | `git apply -R` desfez trabalho de outra sessão | Nada de patch amplo |
| 12–26/nov/2026 | Boas-vindas recusadas para quase toda conta nova | Regra de "conta nova" depende da ordem de gravação |
| 27/nov/2026 | Loja com "1.0.67" | Rótulo igual ao binário |
| 30/nov/2026 | Retinol para quem tentava engravidar, perfil ainda vazio | Trava no banco |
| 01/dez/2026 | Aba Rotina em loop de erro; paywall em loop; cadastro em dobro | Conferir formato antes de `.map`; falha de página conta como "não apareceu"; guard com `useRef` |
| 06–09/dez/2026 | As três contas da Anthropic paradas (duas sem crédito, uma no limite do ciclo): scan e chat 100% no gpt de reserva, e o scan sem lista de ingredientes, porque a identificação não tem reserva no ar | Acompanhar `anthropic_contas` e o `fallback_motivo` em `ia_custos`; a identificação do scan precisa de reserva |
| 07/dez/2026 | A OpenAI caiu (12:15–13:35 UTC) com a Anthropic já sem crédito: o chat respondeu erro sem texto e ninguém foi avisado | Alerta de IA sem crédito por push (`vigia-ia` + gatilho); o chat responde um aviso quando o gpt falha |
