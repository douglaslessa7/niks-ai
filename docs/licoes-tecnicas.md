# Lições técnicas

Armadilhas já pagas. Cada uma custou um bug.

## Tela e layout

- iOS: `lineHeight` menor que `fontSize` corta letras. `TextInput multiline` sem `height` fixo. `adjustsFontSizeToFit` num `<Text>` só.
- `overflow: 'hidden'` e sombra não convivem na mesma `View`. Em pai de `ScrollView`, o `overflow` bloqueia o toque na New Architecture: envolva por fora.
- Grade justa com `flexWrap` quebra no Fabric: use linhas com `flex: 1`.
- `stickyHeaderIndices` desloca a tela no Fabric: cabeçalho em camada absoluta.
- `zIndex` não resolve cruzamento 3D: cada face numa `View collapsable={false}`.
- `Pressable` com `style` em função perde o estilo (NativeWind): use `TouchableOpacity`.
- `ScrollView` em linha cresce: `flexGrow: 0, flexShrink: 0`.
- Dois `Modal` ao mesmo tempo falham no iOS: espere cerca de 350 ms. O consentimento do share é inline por isso.
- Sem gesture-handler dentro de `Modal` no Android.
- Texto de IA em `ScrollView` com o botão em fluxo, nunca `position: absolute`.

## SVG, Skia e imagem

- `<Path>` só com traço precisa de `fill="none"`. Tracejado de um lado só: use SVG.
- `LinearGradient` com `'transparent'` escurece a borda: use a cor com alpha 0.
- `<Pattern>` com `<Image>` não desenha: use Skia. `filter: blur` não existe.
- Véu do tutorial em Skia. `Mask` animada em SVG derrubou para 45 fps.
- Foto passa pelo `ImageManipulator` antes do Skia (EXIF). Foto remota por `expo-image` (AVIF).
- `captureRef`: largura é em pontos (`1080 / PixelRatio.get()`), com `collapsable={false}`.
- `expo-video` pinta branco atrás de HEVC transparente.
- Peso 800 e 900 exato vira contorno SVG.

## Animação

- Worklet precisa de `'worklet'`, inclusive em `clamp`. Reanimated só refaz o estilo se o `useAnimatedStyle` lê o valor.
- State em callback de animação precisa de ref espelho.
- Animação infinita só com a tela à vista (`hooks/useTelaFocada.ts`). Idem laço por quadro no JS.
- t=0 no `transitionStart`, com rede de segurança.
- Contador, `TextInput` animada e `width` animada no confete travavam no iPhone: não voltar.
- Flags do Reanimated em `package.json`: mudou, `pod install` e recompilar.
- Não reordenar `[translateX, translateY, scale]` na tela de ajuste.

- Mola do Reanimated 4 (`withSpring`) com o `energyThreshold` padrão (6e-9) segue rodando uns 0,5 s depois de parecer parada; a função de fim só chega depois disso. Na saída com zoom (`components/ui/TelaZoom.tsx`) o cartão ficava parado sobre a miniatura e a tela fechava atrasada. Use `energyThreshold` maior (2e-5) e esconda o cartão no fim da mola, antes de navegar (14/dez/2026).
- Sombra no iOS sem caminho definido é refeita a cada quadro quando um pai muda de escala: com vários cards e bolinhas com sombra, a saída com zoom da ficha do produto perdia quadros. Em tela que encolhe ou cresce inteira, evite sombras dentro dela (14/dez/2026).

## Câmera

- Uma `CameraView` sempre montada: mover não reinicia, desmontar sim. `mirror` só espelha a foto.
- A foto do scan sai do quadro ao vivo, sem obturador nem som.
- Não usar `niks-camera-mirror` junto do rastreador de rosto.
- A câmera espelho não tem segunda prévia e não se reconfigura parada.

## Navegação

- `irPara`, `abrirComTrilha` e `voltar` de `lib/navegar.ts`. De modal da raiz nunca `router.push`. Toque duplo é barrado por 800 ms.
- A tela de baixo ainda recebe toque enquanto a carta (`transparentModal`) abre. O push que sai daí empilha uma 2ª cópia do app como folha: o wrapper do `router` ignora push/navigate para tela do app com a carta no topo.
- Foto e resultado vão pelo store, nunca por parâmetro de rota.
- O share só é consumido no `(app)/_layout`, depois do guard. Link nunca pula o paywall.
- Aba nova exporta `ErrorBoundary = erroDaAba('<nome>')`.
- No dev, nada de `await import()` depois do login.

## Estado e dados

- `useCachedQuery`: um erro seguido de outro erro não muda o `state` (continua `'error'`), então a tela não é redesenhada. Quem põe a tela em "carregando" antes de um `refresh()` tem de conferir o resultado depois (ex.: `peekCache(chave)` vazio → erro de novo). A Rotina ficava em "Carregando…" para sempre no 2º "Tentar novamente" (09/dez/2026).
- Consulta sem tempo-limite pendura a tela para sempre: o `useCachedQuery` não tem teto. Leituras que seguram a tela vão com `comTeto` (`lib/esperaDaRotina.ts`).

- Dado de rede por `useCachedQuery`; escreveu no banco, `invalidateCache`. Cache é por usuária e o logout limpa tudo. Não cachear URL assinada nem base64.
- `partialize` do store é lista branca.
- Usuária por `getUserId()` ou `useUserId()`, não `supabase.auth.getUser()`.
- Dado do banco ou do cache: confira o formato antes de `.map` e `.length`; campo novo com `?.`.
- O supabase-js não lança: cheque `error`. Insert sob RLS pode falhar em silêncio: releia.
- Guard de função assíncrona crítica com `useRef`.
- Payload com base64 por `fetch` direto, nunca `functions.invoke`.
- `generate-protocol` responde `text/plain`.
- Tipo de pele por `peleParaAviso`, não `users.tipo_pele` cru.
- `signOut` com `scope: 'local'`.
- Relógio do aparelho atrasado deixa a usuária com 401 em tudo que exige login (`@supabase/auth-js` 2.99).
  - **Causa:** a biblioteca guarda o `expires_at` que o servidor manda, na hora do servidor, e compara com `Date.now()` do aparelho. Com o relógio atrasado mais que a margem de 90 s, o aparelho acha que o token ainda vale: não renova e manda o token vencido.
  - **Efeito:** a cada renovação o problema volta. O token dura 1 h e, com o relógio 2 h atrasado, ela passa 2 de cada 3 h com 401.
  - O `getAccessToken()` (`lib/sessionToken.ts`) erra pelo mesmo motivo.
  - **Como identificar:** nenhum pedido de renovação vindo dela e a sessão sem `refreshed_at`. No Superwall, a diferença entre `meta.requestCurrentTime` (aparelho) e `meta.receivedAt` (servidor) mostra o atraso.
  - **Correção:** renovar a sessão com `refreshSession()` e repetir o pedido quando vier 401; não confiar só no `expires_at`. Feito em `lib/renovarSessao401.ts` (ver `docs/fluxos-do-app.md`, Abertura e portão). `fetch` novo que mande o token dela usa `fetchComSessao`, não o `fetch` puro.
  - Caso de 12/dez/2026, em `docs/em-aberto.md`.
- `lib/productMatch.ts` é cópia de `_shared/scanCutout.ts`; `lib/pageImageScript.ts` acompanha o `preprocessorInjectJS` do `app.json`.
- Tutorial: aplicar "já viu" do servidor e liberar o palco no mesmo efeito.
- "salicyl" no texto não é ácido salicílico: ethylhexyl salicylate, homosalate e octisalate são filtros solares. Tire-os antes de procurar o ativo (`semSalicilatoDeFiltro` no motor, `texto_contraindicado` no banco). Betaine salicylate conta como BHA.
- `aplicar_rotina` pelo servidor (sem JWT) num passo com produto contraindicado reescreve a linha, e a trava trata como escrita do sistema: tira o produto, mesmo que só o aviso tenha mudado. Para manter a escolha dela, escreva como ela (`request.jwt.claims` com `role` authenticated e o `sub` dela) ou não toque no passo.
- No motor, a ordem das checagens de `corteDeSeguranca` é regra de segurança: gravidez e isotretinoína vêm antes do caso de remédio, senão o remédio sai com a orientação do dermatologista em vez do corte.
- `locales/*.json` tem chaves repetidas (ex.: "Rotina da noite"): editar com `json.load`/`json.dump` apaga as repetidas e muda a tradução que vale. Acrescente linhas como texto.
- Gatilho AFTER em tabela filha de `users` que grava em outra tabela com FK para `users` quebra a exclusão de conta (a cascata dispara o gatilho com a usuária já apagada). Confira se ela ainda existe antes de gravar (`minha_rotina_edicao`).
- Coluna nova no `select` do app só depois da migration aplicada: o PostgREST recusa a consulta inteira se a coluna não existe.

- Falha de rede depois de chamar uma função que responde na hora (202) não quer dizer que nada foi criado: o servidor pode ter gravado e a resposta se perdido. Não apague o que foi enviado; antes de reenviar, procure o que o servidor criou (caso do lote do pós-compra, `lib/envioFilaCasa.ts`).

- Busca por ingrediente no catálogo (`produtos_ingredientes.inci`): parte das listas está em português, com acento e às vezes com um ingrediente quebrado em dois itens ("CAPRILOIL | ÁCIDO SALICÍLICO" = Capryloyl Salicylic Acid). Procure em português e em inglês, sem acento (`translate`), e no texto da lista inteira, não item por item. Exclua os filtros solares de salicilato (Ethylhexyl Salicylate, Homosalate, Octisalate), que não são BHA. A varredura de 14/dez/2026 só em inglês deixou dois produtos de fora.

## Haptics

Todo clicável chama `haptics.*` de `lib/haptics.ts` na primeira linha. Nunca `expo-haptics` direto. Não em teclado, fundo, rolagem nem `Alert`, e não em função que também roda em `useEffect`.

## Android

Tudo atrás de `Platform.OS === 'android'`. Teclado com `keyboardDidShow/Hide`, `paddingBottom = altura + insets.bottom`.

Regras de backup: o `expo-secure-store` e o SDK da Adapty declaram `fullBackupContent` e `dataExtractionRules` diferentes, e a junção do manifesto falha no release (`:app:processReleaseMainManifest`). O `plugins/withBackupRulesNiks.js` junta as exclusões das duas (SecureStore e `AdaptySDKPrefs.xml`) mantendo o `include` só de sharedprefs do SecureStore, com `tools:replace` nos dois atributos. A opção `replaceAndroidBackupConfig` do plugin da Adapty não serve: sem o `include`, o backup passa a levar arquivos e bancos (AsyncStorage, com a sessão do Supabase). Biblioteca nova com regras de backup: acrescentar as exclusões dela no plugin.

Textos de permissão do iOS (`NS*UsageDescription`) nos arquivos de `locales` do `app.json` ficam dentro da chave `"ios"` (`locales/ios/*.json`). Soltos, o prebuild também os copia para os `strings.xml` do Android sem texto padrão, e o `:app:lintVitalRelease` falha com `ExtraTranslation`. A chave `"ios"` gera os mesmos `InfoPlist.strings` no iPhone.

Scan no Android (`modules/niks-face-tracker/android/`):
- O MediaPipe Tasks Vision 0.10.21 traz `.so` alinhados a 4 KB, e o Google Play exige páginas de 16 KB. O Android usa a 0.10.35, com o mesmo `face_landmarker.task` do iPhone, que segue na sua versão.
- Para conferir o alinhamento, rodar `llvm-readelf -lW` em cada `.so` do APK: os `LOAD` têm que estar em `0x4000`. Também rodar `zipalign -c -P 16 4` no APK.
- Numa `ExpoView`, `shouldUseAndroidLayout` é `open val`: sobrescrever com `override val shouldUseAndroidLayout = true`. Atribuir no `init` quebra o compilador do Kotlin com "Backend Internal error", e a causa real só aparece bem abaixo no log, como "Unresolved reference".
- A `LifecycleOwner` própria da câmera usa `override fun getLifecycle()`, porque a versão da biblioteca de lifecycle que entra no build ainda não tem a propriedade.

Desfoque no Android (expo-blur 55): o `BlurView` só desfoca o conteúdo de um `BlurTargetView` passado em `blurTarget` (com `blurMethod` `dimezisBlurView*`). Sem alvo, vira um véu, e texto "escondido" por desfoque fica legível. O `BlurView` não pode ficar dentro do próprio alvo, e o alvo não alcança outra tela nem um `Modal`. Usar `components/Desfoque.tsx`, que no iPhone mantém a árvore de antes.

Arquiteturas só no perfil `android-teste`: `ORG_GRADLE_PROJECT_reactNativeArchitectures` no `env` do `eas.json` vence o `gradle.properties` gerado pelo prebuild.

## Operação e scripts
- Logs das Edge Functions pela API de gestão: `logs.all` foi removido. Use `GET /v1/projects/<ref>/analytics/endpoints/logs` com `sql` em ClickHouse, sempre com `iso_timestamp_start` e `iso_timestamp_end` (até 24 h). Tabela única `logs`, filtrando `source = 'function_edge_logs'` (chamadas) ou `'function_logs'` (console); campos em `log_attributes['response.status_code']`, `['function_id']`, `['request.headers.user_agent']` ("NIKS/<build>" separa as builds). Sem `*` no select. O token é o da CLI (Keychain), nunca impresso. Muitas consultas seguidas dão 429.

- `supabase functions deploy --use-api` (CLI v2.115) às vezes grava 1 ou 2 versões a mais com o mesmo código num único deploy, e a lista lida segundos depois ainda mostra a versão anterior a elas. Em 09–10/dez/2026, 6 de ~20 publicações (ex.: `niks-chat` v82 → v83, `recortar-produto` v31 → v33, `identificar-produto-casa` v4 → v6); os scripts chamavam o deploy uma vez só, sem nova tentativa, e cortavam a saída da CLI para as 2 últimas linhas. Use `scripts/publicar-funcao.sh`: guarda a saída inteira, só anota a versão quando ela para de mudar e avisa o pulo. Confira a versão pelo código baixado, não só pelo número.
- `supabase db query` pode devolver um JSON de erro da API (502 do Cloudflare) em vez das linhas. Script que age sozinho (vigia, rollback) tem de exigir a chave esperada na resposta e tratar o resto como leitura que falhou; senão o erro vira disparo (09/dez/2026: a lista do gravador único foi esvaziada por isso).

- `react-native-adapty` 4.x instala o SDK nativo por SPM, que pede `use_frameworks` dinâmico. Aqui a ligação é estática (MediaPipe, Google Sign-In, `-ObjC`): use `["react-native-adapty", { "iosDisableSPM": true }]`, que vai por CocoaPods e só acrescenta `adapty_disable_spm!` no `Podfile`.
- Patch com mais de um trecho no mesmo pacote (ex.: `patches/expo-superwall+1.0.9.patch`) recusa o arquivo inteiro se um trecho já estiver aplicado em `node_modules` (de uma instalação anterior com o patch velho). O `npm install` termina com código 0 e só avisa no meio do log. Depois do `npm install`, conferir `npx patch-package` sem erro e o trecho novo no código do pacote. Para consertar: desfazer o trecho já aplicado (`patch -R`) ou reinstalar o pacote, e rodar `npx patch-package` de novo (10/dez/2026, 1.69).
- StoreKit local no scheme: o `identifier` do `StoreKitConfigurationFileReference` é relativo à pasta do `.xcodeproj`. Para `ios/NIKS-teste.storekit` é `"../NIKS-teste.storekit"`; com `"../../"` (como diz o LEIA.md do branch `teste/storekit-simulador`) o Xcode ignora sem aviso e o app usa a sandbox da Apple: pede login da Conta Apple e mostra preço em dólar. Confira pelos preços do paywall (R$ do arquivo) antes de comprar.
- Compra feita com StoreKit local não é validada por servidor nenhum (o RevenueCat responde 400, "StoreKit 2 purchases made with a StoreKit Configuration file in Xcode can't be verified"). Não prova liberação que dependa do servidor; para isso, TestFlight ou eventos em produção.
- Maestro `pressKey: Home` num app aberto pelo Xcode (Run) derrubou a automação da Apple dentro do app (`XCTAutomationSession`, EXC_BAD_ACCESS) e o depurador pausou o app: nada mais roda até continuar ou parar. Para mandar ao fundo nesse caso, use o menu do Simulator, não o Maestro.
- `npx expo prebuild -p ios` sobre um `ios/` vazio falha no plugin `niks-action` (o storyboard da Share Extension ainda não existe). Para testar plugin novo, faça o prebuild sobre uma cópia do `ios/` da pasta oficial, sem `Pods` e `build`.

## Servidor e IA
- Reassinatura com o mesmo Apple ID (Apple: `SUBSCRIBED / RESUBSCRIBE`) chega do Superwall como `renewal` com o id anônimo ANTIGO (o da assinatura original), não o do aparelho de agora. Busca só pelo id anônimo do aparelho não acha a compra (teste da 1.68 (1), 10/dez/2026). Testador de sandbox reaproveitado cai nisso; use o id da transação (`event_data.transaction_id`) ou um testador novo.
- Arquivo temporário com nome fixo no Storage (`<scan>_tmp.png`) quebra quando duas execuções rodam no mesmo item: a primeira a terminar apaga o arquivo da outra, e a que perde grava "falhou" por cima do "ok". Caso real: o recorte do scan (`analisar-produto`, em segundo plano) e o pedido do app (`recortar-produto`, ao pôr o produto na estante) no mesmo scan; ~0,5% dos scans e 211 marcados `falhou` com o recorte pronto no bucket (09/dez/2026). Use nome único por execução e grave a falha só se o estado ainda não for de sucesso.

- Busca de ingredientes: linha que fica em "buscando" quando a IA falha nunca era buscada de novo, porque o scan e o lote só buscam produto sem linha e `reservar_busca` só repetia "não encontrado". Sem a Anthropic (07 a 09/dez/2026) foram 290 linhas presas, e as tentativas sem IA ainda comiam o teto do dia.
- A conferência do scan só via os ativos que a IA escreveu em `ativos_detectados`, nunca a lista: salicílico ou retinoide em baixa concentração passava para gestante quando a IA não o listava. Desde a v59 a lista conferida entra nos bloqueios. Ao ler uma lista, ácido lático/glicólico no fim (depois do conservante ou espessante) é ajuste de pH, não esfoliante; e kójico dipalmitato é derivado, não o ácido kójico.
- Busca web da OpenAI: `max_tool_calls: 2` não impede uma 3ª busca interna (1 em 4 pedidos no piloto de 09/dez/2026). O custo por pedido varia de 1 a 3 buscas (US$ 0,01 cada) mais as páginas como tokens de entrada.
- Tempo-limite com `AbortController` + `Promise.race`: rejeite a corrida ANTES de chamar `abort()`. Na ordem inversa, o erro do abort ganha e o tempo esgotado vira "erro" (`_shared/modelo-novo.ts`).
- Detectar ácido salicílico por "salicyl" pega o filtro solar Ethylhexyl Salicylate (octisalato) e muda o veredito de gestante para "evitaria" (`conferir.ts`, `detectarAtivos`). Excluir os salicilatos de filtro.
- Lista de ingredientes em português (site brasileiro): "tretinoina" não casava com "Tretinoin" em inglês, e "Parfum (Fragrance)" / "Fragrância (Perfume)" escapavam do teste de item exato. O detector casa o radical (`tretinoin`), e a ficha do lote tira o parêntese antes de comparar (`casa.ts`). Teste de equivalência inglês × português em `_shared/motor/detectar_pt_test.ts`.
- O `_shared/motor/detectar.ts` no ar não é igual em todas as funções: em 09/dez/2026 havia duas versões (o scan e o lote com o filtro de salicilato; `generate-protocol`, `recomendar-produtos` e `identificar-produto-casa` sem ele). Antes de publicar uma mudança no motor, baixe cada função e confira o arquivo dela.
- Checagem de login do gateway (`verify_jwt`): confira a de cada função na lista de funções antes de publicar, nunca assuma. `--no-verify-jwt` desliga a checagem; publicar sem a opção NÃO religa (mantém a que está). Para ligar, ponha `verify_jwt = true` para a função no `config.toml` da pasta de publicação. Em 09/dez/2026 o `generate-protocol`, que só tinha a checagem do gateway, ficou cerca de 2 minutos aberto sem login por causa disso.
- `router.replace('/(app)/…')` chamado de uma tela do `(scan)` (ou de outro grupo da raiz) não volta ao app que já existe: troca o `(scan)` por um `(app)` NOVO, e a raiz fica com duas cópias do app (e duas abas Rotina montadas). Efeito que grava no store a partir do dado da tela e também depende desse campo do store entra em disputa entre as cópias ("Maximum update depth exceeded" na Rotina, 1.65–1.67; reproduzido no simulador em 10/dez/2026). Na tela: só a cópia com foco grava, e o efeito lê o store na hora (`getState()`) em vez de depender dele. Para sair do `(scan)` para o app, prefira `irPara` (`lib/navegar.ts`).
- Grupo do Expo Router (`(nome)`) não entra no endereço: `(completar)/index.tsx` vira `/` (o mesmo de `app/index.tsx`) e `(completar)/pergunta.tsx` vira `/pergunta` (o mesmo de `(scan)/pergunta.tsx`). Tela nova num grupo precisa de nome de arquivo único no app inteiro (14/dez/2026: `completar-perfil`, `completar-pergunta`, `completar-salvando`).
- Tela que o layout do `(onboarding)` não pode expulsar (assinante logada) não fica dentro dele: o layout manda assinante de volta à Home ao montar. O "Completar perfil" ganhou grupo próprio, `(completar)`.
