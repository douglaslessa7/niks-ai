# Pós-compra v2 — pendências

Fluxo em [fluxos-do-app.md](fluxos-do-app.md#pós-compra). Código: `lib/posCompraV2.ts`, `lib/filaProdutosCasa.ts`. Conferido em 01/dez/2026.

Já no ar: migrations `20261225120000` a `20261231150000`, `cartas` v19, `identificar-produto-casa` v3, `confirmar-compra` v2, `send-notifications` v34. Crédito de cortesia de +100 feito em 26/nov.

## A fazer

- [ ] Teste de ponta a ponta com conta real: envio dos produtos dá certo; envio falha e volta na próxima abertura; ex-convidada que assina.
- [ ] Teste real da espera de 30 s com a assinatura sandbox travada no TestFlight.
- [x] Push da cortesia (`boas_vindas_cortesia`) enviado às usuárias (confirmado pelo Felipe em 01/dez/2026).
- [ ] Caixas da tela 5: "Me avisar na hora de escanear" e "Receber dicas" não guardam preferência.
- [ ] "Te lembro amanhã" (`pc-sequencia`) é só texto.
- [ ] Limpar as telas `bv-*` sem uso (menos `bv-pacto`) e os ramos `usePosCompraV2.ativo`.
- [ ] Mixpanel: conferir no [tracking-plan](tracking-plan.md) os eventos do pós-compra, da cortesia e `produto_casa_identificado`.
- [ ] `pos_compra_produtos` sem dona com mais de 30 dias: hoje fica.
- [ ] Controlador do RevenueCat (inverter os providers): só depois da auditoria descrita em [monetizacao.md](monetizacao.md#regras).

Monitor: `superwall query --file scripts/monitor/compra-paywall-volta.sql`. Normal é zero.
