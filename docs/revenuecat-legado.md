# RevenueCat: legado, em remoção (01/dez/2026)

**Compras e assinaturas: Superwall. RevenueCat: legado, em remoção.**
- **Quem vende, compra, restaura e diz quem é assinante:** o Superwall (StoreKit 2) e o nosso servidor.
- **No servidor:** `assinaturas_loja`, alimentada pelo `superwall-webhook`; a função `assinatura`; e a prova da Apple, pela `comprovar-assinatura`.
- **O que este documento traz:** cada ponto que ainda toca o RevenueCat, o substituto e o risco de trocar.

Base: código do branch `release-1.68` (= `fix-1.67-3` + correções de 01/dez).

## Por que o README dizia que a compra "funciona porque o RevenueCat vê a transação"

**Quem compra é o Superwall.** O `CustomPurchaseControllerProvider` está abaixo do `SuperwallProvider`, e o SDK troca `manualPurchaseManagement` para `false`. Então o `onPurchase` do RevenueCat nunca roda.

Mesmo assim, o `initRevenueCat()` configura o RevenueCat no padrão `purchasesAreCompletedBy = REVENUECAT` (StoreKit 2). Nesse modo, o SDK do RevenueCat:
1. escuta as transações da StoreKit do aparelho (`Transaction.updates` e a sincronização na abertura);
2. manda essas transações ao servidor dele;
3. finaliza essas transações.

Uma compra feita pelo Superwall é uma transação comum da StoreKit no mesmo Apple ID, então o RevenueCat a enxerga **sozinho**, sem ter comprado nada. Até 08/nov, o portão do app perguntava **só** ao RevenueCat (`getCustomerInfo` → entitlement `premium`). Daí a frase: a compra só "funcionava", no sentido de liberar o app, porque o RevenueCat ficava sabendo dela por conta própria.

Desde a Fase 0C (08/nov), o portão pergunta primeiro ao Superwall e ao servidor, e o RevenueCat virou reserva. A frase ficou velha. O efeito colateral que sobrou: **dois SDKs observando e finalizando as mesmas transações**.

**O que os dados mostram** (`assinatura_divergencias`, 14 dias até 01/dez, registros `rc_discordou`; `app_premium` = a resposta do RevenueCat):

| Situação | Contas | Leitura |
|---|---|---|
| RevenueCat **não**, Superwall ACTIVE, servidor **sim** | 163 | O RevenueCat está atrasado ou errado; não é preciso |
| RevenueCat **não**, Superwall ACTIVE, servidor não | 17 | O Superwall decidiu sozinho |
| RevenueCat **sim**, Superwall INACTIVE, servidor **não** | **9** | **Só entram por causa do RevenueCat** (grupo de risco: provavelmente assinantes da época do RevenueCat sem a compra em `assinaturas_loja`, ou compras de teste) |
| RevenueCat sim, servidor sim, Superwall sem resposta | 4 | Redundante |

## 1. Mapa: cada ponto que usa o RevenueCat

| # | Onde | O que faz hoje | Equivalente (Superwall / servidor) | Risco de trocar |
|---|---|---|---|---|
| 1 | `lib/revenuecat.ts` `initRevenueCat()`, chamado em `app/_layout.tsx` (raiz) | `Purchases.configure` no padrão "o RevenueCat completa as compras": observa e **finaliza** as transações que o Superwall fez | Nada. O Superwall já finaliza | Médio. É o ponto do conflito; sem ele, o RevenueCat para de ver compras novas (é o objetivo), e todo resto que chama `Purchases.*` precisa sair antes |
| 2 | `lib/subscriptionGate.ts` `confirmarPremiumDetalhado` / `confirmPremium` (portão) | Superwall → servidor (`conferirPortao`, com prova da Apple); **se os dois dizem não**, consulta o RevenueCat (`getCustomerInfo` / `syncPurchasesForResult` / `restorePurchases`) e libera se ele tiver `premium` | Só `conferirPortao`. A prova da Apple (`expo-iap` → `comprovar-assinatura`) cobre quem tem a assinatura no Apple ID | **Alto para 9 contas** (ver acima). Antes de remover: rodar a prova da Apple para elas (precisa abrir o app) ou importar as compras antigas para `assinaturas_loja` |
| 3 | `lib/subscriptionGate.ts` `ensureAnonymousRevenueCat` / `resetRevenueCatIdentity` | Mantém o RevenueCat anônimo sem sessão; `logOut` no logout e no "apagar conta" | `Superwall.reset()` (`limparIdentidadeSuperwall`, já chamado em `clearLocalData`) | Baixo |
| 4 | `lib/revenuecat.ts` `loginRevenueCat` (raiz, `app/index.tsx`, `login.tsx`, `(app)/_layout.tsx`) | `Purchases.logIn(uid)` a cada sessão | `Superwall.identify(uid)` (já feito pelo `MixpanelProvider` → `superwallIdentidade.ts`) + `vincularAssinatura` / `conferir` no servidor | Baixo |
| 5 | `app/(onboarding)/signup.tsx` | `logIn` + `restorePurchases()` depois de criar a conta (traz a compra anônima para a conta) | `enviarComprovantes('cadastro')` (prova da Apple → servidor) + `Superwall.identify`. Já acontece; o RevenueCat é redundante | Médio. É o momento mais sensível (comprou antes da conta); testar compra → cadastro com Sandbox |
| 6 | `app/(onboarding)/paywall-soft.tsx` e `components/trava/AvisoCadeado.tsx` | Depois de `purchased` / `restored`: `confirmarPremiumDetalhado({ source: 'sync' \| 'restore' })`, ou seja, `syncPurchasesForResult` / `restorePurchases` do RevenueCat como reserva | `conferirPortao` com `transferir` + a espera do servidor (`lib/esperaCompra.ts`, já existe). A restauração dentro do paywall já é do Superwall (botão nativo) | Médio |
| 7 | `app/_layout.tsx` `superwallPurchaseController` + `CustomPurchaseControllerProvider` | Controller de compra via RevenueCat (`purchasePackage`, `restorePurchases`). **Inativo**: nunca é chamado | Sair. O Superwall compra sozinho | Baixo (código morto). Tirar também `manualPurchaseManagement: true` das options (o SDK já força `false`) |
| 8 | `lib/assinaturaServidor.ts` `vincularAssinatura` | Manda ao servidor o `originalAppUserId` do RevenueCat (`$RCAnonymousID:…`) para ligar compras anônimas antigas à conta | Só o alias do Superwall (`aliasSuperwallDoAparelho`) + a prova da Apple | Baixo para compras novas; **alto para compras antigas da época do RevenueCat** (só o id do RevenueCat as liga). Mitigação: a prova da Apple liga pela `original_transaction_id`, sem precisar do id |
| 9 | `hooks/useSubscription.ts` | `getCustomerInfo` + `addCustomerInfoUpdateListener` | `useSuperwall` / `getSubscriptionStatus` + `useAcesso` do servidor | Baixo (conferir quem usa o hook) |
| 10 | `app/(onboarding)/bv-entrou.tsx` | Nome do plano (`planoDoProduto`) pelo entitlement do RevenueCat | O produto da compra (`transactionComplete` do Superwall, já guardado pela ponte) ou `getEntitlements()` do Superwall | Baixo (tela fora do fluxo v2) |
| 11 | `app/(onboarding)/promo-cupom.tsx` + `lib/couponAttribution.ts` + funções `validar-cupom` / `atribuir-cupom` | Guarda o `rc_app_user_id` (`Purchases.getAppUserID()`) na aplicação do cupom; o `revenuecat-webhook` marca a conversão | Guardar o **alias do Superwall** (`superwall_alias`) e marcar a conversão no **`superwall-webhook`** (mesmo `app_user_id` do evento). O README já diz que o cupom não é mais usado | Baixo (cupom fora de uso). Opção: desligar o cupom |
| 12 | `lib/avaliacaoOnboarding.ts` | `Purchases.getStorefront()` → país da conta da App Store (decide "Seu caminho": Brasil × fora) | **`getStorefront()` do `expo-iap`** (já instalado, mesmo dado da StoreKit) | Médio. Decide o caminho do onboarding; comparar os dois por alguns dias |
| 13 | `lib/paywallDebug.ts`, `components/debug/PaywallDiagnostico.tsx`, `lib/devReset.ts` | Diagnóstico do paywall (TestFlight) e reset de dev: lê e zera o RevenueCat | Mostrar só Superwall (`getSubscriptionStatus`, `getEntitlements`) e servidor | Baixo (só dev/TestFlight) |
| 14 | `store/onboarding.ts`, `lib/onboardingObrigatorio.ts`, `lib/mixpanel/perfil.ts`, `lib/esperaCompra.ts`, `lib/compraPendente.ts`, `components/boasVindas/kit.tsx` | Comentários ou chamadas indiretas (`confirmPremium`) | Saem junto com o 2 | Baixo |
| 15 | Servidor: `revenuecat-webhook`, tabela `subscriptions`, `contas_rc` / `vincular_rc` (aceita `$RCAnonymousID:`), `REVENUECAT_WEBHOOK_SECRET` | Recebe eventos do RevenueCat (`subscriptions`); liga ids anônimos antigos | `superwall-webhook` → `assinaturas_loja` (já é a fonte da `assinante()`) | Baixo. Manter o webhook ligado até a última assinatura antiga expirar ou migrar; depois desligar no painel |
| 16 | `README.md` (seção 15 e outras) | Instruções antigas "o RevenueCat decide" | Reescritas em 01/dez com o aviso "legado, em remoção" | — |
| 17 | `package.json` `react-native-purchases` (nativo) | SDK | Sai por último (build nativa nova) | Baixo, depois de 1–14 |

## 2. Plano de remoção (branch `remover-revenuecat`, NÃO vai na 1.68)

Branch `remover-revenuecat` (worktree `~/Developer/niks-ai-remover-rc`, a partir da `release-1.68`). Decidir com 2–3 dias de `erro_detalhe` da 1.68 no ar.

**Feito no branch (não vai na 1.68):**
- **Portão:** `confirmarPremiumDetalhado` é só `conferirPortao` (Superwall → servidor → prova da Apple). Sem reserva do RevenueCat; os eventos de compra perderam `rc_*`.
- **Restauração:**
  - `source: 'restore'` chama `restaurarPeloSuperwall()` (`Superwall.shared.restorePurchases()`, exposto no `patches/expo-superwall+1.0.9.patch`) antes de conferir;
  - o botão "Restaurar" de dentro do paywall já era do Superwall.
- **Configuração:**
  - sem `initRevenueCat` / `loginRevenueCat` / `ensureAnonymousRevenueCat` / `resetRevenueCatIdentity`;
  - sem o `superwallPurchaseController` morto;
  - sem o `manualPurchaseManagement: true`.

  O RevenueCat não é mais configurado, então não observa nem finaliza transações.
- **Cadastro:** sai o `logIn` + `restorePurchases`. A compra vai à conta pela prova da Apple no `finishOnboarding`.
- **Cupom:** guarda o alias do Superwall no lugar do id do RevenueCat (mesmo campo `rc_app_user_id`). **Pendente:** marcar a conversão no `superwall-webhook`, já que hoje ela vem do `revenuecat-webhook`.
- **Storefront:** `paisDaLojaApple()` (`expo-iap`). A "Você entrou" usa `produtoAtivoApple()` (`expo-iap`).
- **Diagnóstico e dev:** sem RevenueCat (alias do Superwall, servidor, StoreKit).
- **Arquivos apagados:** `lib/revenuecat.ts` e `hooks/useSubscription.ts` (que não era usado).
- **Fica para o fim:** tirar `react-native-purchases` do `package.json` (build nativa nova) e desligar o `revenuecat-webhook`.

**Para rodar o roteiro:** o worktree precisa do próprio `node_modules`, porque o `patch-package` aplica o patch novo na instalação. Rode `npm ci` no worktree (hoje ele é um link para o `node_modules` da árvore principal, que não tem o trecho do `restorePurchases`), `cd ios && pod install`, e depois o build Release.

### Roteiro de teste em Sandbox (Release no iPhone, Sandbox Tester NOVO)

Preparação:
- `npx expo run:ios --device --configuration Release` a partir do worktree do branch;
- Ajustes → Desenvolvedor → Conta Sandbox = tester novo;
- conta de teste em `cartas_config.testers` (a `assinante()` só aceita sandbox de testers).

1. **Compra normal:** onboarding → `paywall_onboarding` → comprar o anual. Esperado:
   - pós-compra abre (`pc-boas-vindas`);
   - Mixpanel `purchase_completed`;
   - `assinaturas_loja` com a transação, ligada à conta depois do cadastro;
   - **nenhuma chamada ao RevenueCat** (log do Metro sem `[Purchases]`).
2. **Downsell:** cancelar a folha da Apple → roleta 129,90 → comprar. Esperado igual ao 1.
3. **Portão:** fechar e reabrir o app → Home direto (`confirmPremium` = `portao`), também sem internet nos primeiros segundos (deve esperar e entrar, nunca liberar sem confirmação).
4. **Restauração dentro do paywall:** apagar o app, reinstalar, fazer o onboarding até o paywall → "Restaurar" do Superwall → pós-compra / Home.
5. **Restauração fora do paywall:** cadastro / cadeado / "Já tenho assinatura" → `Superwall.restorePurchases()` (exposto pelo patch do expo-superwall) + prova da Apple → entra.
6. **Logout / outra conta no mesmo aparelho:** sair, criar outra conta sem comprar → paywall (não herda), e o aviso "assinatura de outra conta" quando a Apple ID já tem assinatura ligada.
7. **Assinante antiga (época do RevenueCat):**
   - usar uma conta real ou de teste com compra antiga **só no RevenueCat**: uma das 9 contas de `rc_discordou` com RevenueCat `true` / servidor `false`, ou uma conta sandbox que comprou numa build anterior a 08/nov;
   - abrir o app novo e conferir que a prova da Apple (`comprovar-assinatura`) liga a compra e libera;
   - se não liberar, esse é o bloqueio da remoção: importar a compra para `assinaturas_loja` antes.
8. **Storefront:** conta sandbox do Brasil → "Seu caminho" igual ao de antes (`avaliacao_onboarding.storefront = BRA`). Conta de outro país → `fora_brasil`.
9. **Cupom:** se o cupom continuar, aplicar `TESTE10` → comprar → `cupom_aplicacoes.converteu = true` pelo `superwall-webhook`.

Critério para ir à loja: 1–9 ok, e as 9 contas da reserva resolvidas (prova da Apple ou importação).
