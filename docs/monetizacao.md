# Monetização

Painel do Superwall e banco lidos em 01/dez/2026.

## Quem faz o quê

| Peça | Papel |
|---|---|
| Superwall | Mostra o paywall e compra direto na StoreKit |
| Servidor (`assinaturas_loja`) | Sabe quem paga: webhook do Superwall, prova da Apple, notificações da Apple |
| RevenueCat | **Reserva legada.** Não é mais pago nem fonte principal desde nov/2026. Segue configurado no portão; não remover sem decisão. Entitlements não confirmados. Ver [revenuecat-legado.md](revenuecat-legado.md) |
| Paywallo | Só atribuição e funil |
| Adapty | **Modo observador**, só para ver a receita (adiantamento). Não mostra paywall, não compra, não decide acesso. Ver "Adapty" abaixo |

## Paywalls no ar (iOS)

| Placement | Público | Paywall | Produtos |
|---|---|---|---|
| `paywall_onboarding` | Brasil, 100% | Paywall OG 149 (296850) | `br.com.niksai.app.anual.149`, `br.com.niksai.app.mensal.v2` |
| `paywall_onboarding` | Fora do Brasil, 100% | Paywall OG - Mensal 59,90 (297409) | `com.niksai.anual129`, `mensal.v2` |
| `paywall_downsell` | sem assinatura | Downsell Anual 99 - 129 (270105) | `anual.99`, `mensal.v2` |
| `paywall_downsell_149` | sem assinatura | Downsell 149 (297078): 129, presente, 99 | `anual129`, `mensal.39`, `anual.99`, `anual.149` |
| `paywall_convidada` | todas | Novo Convidada (292376) | `anual.149`, `mensal.v2` |
| `paywall_cupom` (aposentado) | sem assinatura | Paywall Cupom 10 (247150) | `anual.promo10`, `mensal.notrial` |

- O terceiro público de `paywall_onboarding` (50/50 entre OG e Mensal) vem depois de "Brasil (todos)", que não tem filtro. Na prática não é alcançado.
- "Paywall OG" (268614) está com 0% nos públicos ativos.
- Cupom de influenciadora: **aposentado**. A campanha, as funções (`validar-cupom`, `atribuir-cupom`) e a tela `promo-cupom` ainda existem; desligar está em [em-aberto.md](em-aberto.md).
- Android (app novo `com.niksaiapp.app`, em preparação): no painel, o app Android do Superwall ainda tem só `paywall_onboarding` com o "Paywall OG (android)" e produtos do pacote antigo, e está sem pacote. O plano (decisão de 15/dez/2026) é copiar os funis do iOS com 4 produtos do Google Play: mensal 59,90, anual 149,90, anual 129,90 e anual 99,90 (o mensal 39,90 do Downsell 149 fica só no iOS). As cópias do "Paywall OG 149" e do "Novo Convidada" terão outro identifier: preencher `PAYWALL_OG_149_IDENTIFIER_ANDROID` e `PAYWALL_CONVIDADA_IDENTIFIER_ANDROID` em `lib/paywallFlow.ts`. Vazios, quem sai deles vai para o `paywall_downsell` (outro paywall, nunca acesso).

Os preços escritos no paywall são texto fixo. Mudar na App Store não muda o paywall. Preços por país: `scripts/store/`.

## Sequência do paywall (`lib/paywallFlow.ts`)

1. Compra ou restauração: sempre pós-compra. Vem antes de qualquer supressão.
2. Página que não carregou (`webViewFailedToLoad`) conta como "não apareceu". Três seguidas: "Tentar de novo".
3. Primeira saída da sessão sem pagar, inclusive cancelar a folha da Apple: um downsell. Quem viu OG 149 ou Novo Convidada recebe o `paywall_downsell_149`.
4. Depois, `paywall_onboarding` outra vez. Não há saída que deixe entrar sem pagar.
5. Convidada: `paywall_convidada` → um downsell → cadastro → grupo.

## Portão (`lib/subscriptionGate.ts`)

Superwall → servidor e prova da Apple → RevenueCat como reserva. Nada confirmou: sem assinatura. Discordância vai para `assinatura_divergencias`.

- Cadastro só com assinatura confirmada. Exceções: convidada com código válido, compra confirmada pelo servidor, sinal de compra das últimas 24 h.
- A compra só muda de conta com compra ou "Restaurar" nesta sessão. Assinatura já existente no Apple ID passa pela pergunta "Usar nesta conta".
- Compra sem confirmação no aparelho: servidor e portão a cada 3 s por 30 s. **Nunca libera por tempo.** O servidor aceita compra deste aparelho de até 15 min sem conta, 60 min com conta. Na 1.68 (2), com a `confirmar-compra` v5 (no ar desde 10/dez/2026), o app manda também o id da transação da compra, e o servidor acha a reassinatura com o mesmo Apple ID (o webhook vem com o id anônimo antigo). "Restaurar compra" da tela de falha que não confirma volta para a mesma tela (antes tentava abrir o paywall, que não aparece para quem já assina).
- Compra que deu "falhou" e a Apple aprovou depois (1.69, `lib/compraFalhou.ts`, regra em `lib/regraCompraFalhou.ts`): depois de um `transactionFail`, por 10 min, o app confere a compra de novo sempre que volta para a frente e também 20 s e 60 s depois da falha, com o mesmo critério da espera "Estamos confirmando" (portão ou `confirmar-compra`; nunca por tempo). Quando a Apple aprova, o SuperwallKit fica ativo sozinho (ouve `Transaction.updates`). Aprovada: libera como uma compra normal na tela que estiver aberta — o paywall do cadastro (fecha o paywall sem reapresentar e segue para o cadastro ou a Home) ou, dentro do app, o cadeado (`AvisoCadeado`, montado no `(app)/_layout`: pós-compra da ex-convidada). Se nenhuma estiver aberta, a próxima que abrir recebe. Evento `compra_aprovada_depois_da_falha`.
- Alertas do Superwall em português (1.69): "Restaurar compra" sem assinatura e compra pendente (textos e onde ficam em [em-aberto.md](em-aberto.md)).
- Conta em `contas_teste` é sempre assinante.
- A tabela `subscriptions` não é prova de pagamento.
- Versão mínima: `grupos_config.versao_minima`, hoje `'1.67'` (desde 09/dez/2026; antes `'1.66'`). O app compara com a versão do `app.json` (`Constants.expoConfig.version`), não com o rótulo da loja. Quem está abaixo fica na tela de atualizar. Voltar: `update grupos_config set versao_minima = '1.66' where id = 1;` (ou `null` para desligar).
- Desligar convidada: `update grupos_config set convidada_ligada = false where id = 1;`

## Reembolso

A Apple manda o pedido a `apple-notificacoes`, que repassa tudo ao Superwall e responde conforme `apple_reembolso_config.responder` (ligado). Responde só se a conta é conhecida, aceitou os Termos antes e recebeu algo. No app não há tela: "Gerenciar assinatura" abre a loja.

## Adapty (modo observador)

Decisão de 09/dez/2026: a Adapty só vê a receita. O Superwall continua mostrando o paywall, comprando e finalizando; o portão e o RevenueCat não mudam; nada muda na tela.

- **Servidor (no ar desde 10/dez/2026, 00:17 UTC):** a `apple-notificacoes` repassa cada notificação da Apple também à Adapty, em segundo plano (`adapty.ts`). O repasse nunca muda a resposta à Apple nem o reembolso: só o Superwall decide o 500. Sem o segredo `ADAPTY_APPLE_URL`, não manda nada. A URL no App Store Connect continua sendo a da `apple-notificacoes`. Primeira notificação depois da publicação às 00:20 UTC, com o repasse ao Superwall em 200; o painel da Adapty mostra "Active – Notification received" (conferido pelo Felipe).
- **Produtos na Adapty (10/dez/2026, pelo CLI):** os 13 do grupo "NIKS AI Pro" (só iOS), todos no access level `premium`: `anual`, `mensal`, `anual.notrial`, `mensal.notrial`, `com.niksai.anual129`, `mensal.v2`, `anual.promo10`, `anual.99`, `anual.149`, `mensal.39`, `mensal.49`, `trimestral.149` (trimestral) e `anual.229`. Sem paywall, flow nem placement na Adapty. O ID da loja não muda depois de criado; produto só se apaga pelo painel.
- **App (PR #31 para a `release/1.68`, sem compilar):** SDK `react-native-adapty` com `observerMode`, mesmo id do Supabase, `reportTransaction` uma vez por compra do Superwall, sem IP e sem IDFA. Sem `EXPO_PUBLIC_ADAPTY_IOS_KEY` no `.env`, fica desligado.
- **Android (branch `android-lancamento`, decisão de 15/dez/2026):** o mesmo modo observador, com a mesma chave pública e sem o ID de publicidade (`adIdCollectionDisabled`). A receita do Android só chega à Adapty depois de cadastrar o app Android no painel: pacote `com.niksaiapp.app`, conta de serviço do Google Play e notificações em tempo real do Google Play. Os produtos do Google Play também precisam ser criados na Adapty. Falta conferir na primeira compra de teste se o `storeTransactionId` que o Superwall entrega no Android é o identificador que o `reportTransaction` da Adapty espera. CONFIRMAR COM FELIPE: quem cadastra o Android no painel da Adapty, e quando.
- **Histórico:** arquivo para importar, gerado em 09/dez/2026, fora do repo (`~/Developer/niks-ai-backups/2026-12-09_adapty/adapty_import_ios.csv`): compras de produção da Apple ligadas a uma conta, uma linha por `original_transaction_id`. Ficam de fora as sem conta (a Adapty exige `user_id`), as de sandbox e as concessões do RevenueCat (`rc_promo_premium_lifetime`). Não enviado.
- Sem integração Adapty → Mixpanel: o Mixpanel continua recebendo do app.
- Segredos: a URL de notificações e a chave pública do SDK ficam em `~/Developer/niks-ai-segredos/adapty.env` (fora do repo). A URL vale como senha: nunca em doc, código ou log.

## Regras

- Ordem no cancelamento: marca o flag → arma a supressão → `dismiss` → pede o downsell.
- Compare paywalls pelo identifier. Duplicou ou recriou: atualize `PAYWALL_OG_149_IDENTIFIER` e `PAYWALL_CONVIDADA_IDENTIFIER` (no Android, os `…_ANDROID`).
- Nada de estado de paywall, supressão ou `subscriptionVerified` em disco.
- O downsell é pedido pelo `registerPlacement` da `paywall-soft`, nunca por `Superwall.shared.register`. `registerPlacement` resolve na hora: navegue só nos callbacks.
- `await syncSuperwallAttributes({ timeoutMs: 1500 })` antes de todo `registerPlacement`.
- Use o evento `transactionAbandon`, não o placement `transaction_abandon` (plano Scale).
- Na API compat do Superwall, métodos que usam `awaitConfig` (`getSubscriptionStatus`, `reset`, `handleDeepLink`, `preloadAllPaywalls`, `register`) esperam para sempre. Só `dismiss()` funciona.
- `CustomPurchaseController` está inativo pela ordem dos providers. Não inverter sem auditar os produtos no RevenueCat e testar em Release com Sandbox Tester novo: `anual.149` vende hoje e o RevenueCat pode não reconhecê-lo.
- Sem `restorePurchases()` automático no fechamento do paywall.
- O entitlement `pro` (Superwall) e o `premium` (RevenueCat) são diferentes de propósito.
- Diagnóstico do paywall por link oculto: valor em `lib/paywallDebug.ts`. Vale em Release; só lê.
- O cadastro manda a compra (`enviarComprovantes`) antes de entrar no grupo guardado.
- Validação da Apple com WebCrypto e `@peculiar/x509`; o `X509Certificate` do `node:crypto` recusa tudo no Supabase.

## Testar compra

- No Metro: `EXPO_PUBLIC_PAYWALL_REAL=1` e `--clear`. Em Release o paywall sempre aparece.
- Use Sandbox Tester novo ou limpe o histórico de compras. "Fui direto ao cadastro" no TestFlight costuma ser Apple ID com assinatura ativa; reinstalar não limpa.
- Testes: `deno test --no-lock --no-config lib/paywallFlow_test.ts`.
- Monitor de "pagou e voltou ao paywall": `superwall query --file scripts/monitor/compra-paywall-volta.sql`. Normal é zero.
- Desligar o pedido de avaliação: `update avaliacao_config set avaliacao_onboarding = 'desligado' where id = 1;`
