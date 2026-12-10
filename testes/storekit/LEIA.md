# Compra local no simulador (StoreKit), só para teste

Branch de teste: não entra na release nem no archive.

- `NIKS-teste.storekit`: os 5 produtos dos paywalls ativos (anual 149,90, mensal 59,90, anual 129,90, anual 99,90, mensal 39,90), num grupo, loja BRA, sem teste grátis (as compras reais entram como período normal). Feito à mão: a CLI do Superwall não está ligada ao App Store Connect e o gerador dela cria compra única com preço fictício.
- Para usar: copiar para `ios/NIKS-teste.storekit` e, no scheme NIKS (Run, Debug), `StoreKitConfigurationFileReference identifier = "../../NIKS-teste.storekit"`. O StoreKit local só vale quando o app é aberto pelo Xcode (Run), não por `simctl launch`.
- Metro com `EXPO_PUBLIC_PAYWALL_REAL=1` (sem isso o dev pula o paywall).
- Compra local não gera notificação da Apple nem webhook do Superwall: o servidor não confirma nada. Só o Superwall no aparelho (e o RevenueCat) podem liberar.
