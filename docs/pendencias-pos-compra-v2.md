# Pós-compra v2 — pendências

Fluxo: `lib/posCompraV2.ts` (mapa das telas e regras). Fila dos produtos de casa: `lib/filaProdutosCasa.ts`.
Design: `design-handoff/pos-compra-v2/` (fora do git).

## Antes da build (decididos em 26/nov/2026)

- [x] **Pontos dos produtos no servidor** (26/nov/2026): migration nova `20261225120000_boas_vindas_produtos` (`p_produtos`, +20 cada, até 10, no mesmo evento do pacto; a `20261114120000_boas_vindas` já estava em produção desde 09/nov), função `cartas` (`produtos` no corpo) e app (`registrarProdutosBoasVindas`).
- [ ] **Publicar a migration `20261225120000_boas_vindas_produtos` e depois a função `cartas`** (os +20 por produto). Só com OK, antes da próxima build.
- [ ] **Teste de ponta a ponta com conta real**: envio dos produtos dá certo; envio falha e volta na próxima abertura (gatilho de dev `Documents/niks-dev-falhar-envio-produtos`); ex-convidada que assina.
- [ ] **Versão da build**: a 1.66 (1) já foi enviada; a próxima precisa de outro número.

## Depois

- [ ] **Mixpanel**: nomes das telas `pc-*` em `lib/mixpanel/useScreenTracking.ts`; eventos novos no `docs/tracking-plan.md` — `bv_exclusivo_vista`, `boas_vindas_aviso_scan`, `boas_vindas_dicas`, `boas_vindas_sequencia`, `produtos_casa_descartados`, e `lote_enviado` / `lote_erro` com `origem: 'pos_compra_v2'`, `boas_vindas_recusada` (motivo) e `boas_vindas_creditada`.
- [ ] **Caixas da tela 5** ("Sua rotina está pronta"): "Me avisar na hora de escanear a pele" e "Receber dicas pra minha pele" só ficam na tela e no Mixpanel; não há preferência guardada. Só "Me lembrar da rotina" grava (`setLembreteBoasVindas`).
- [ ] **Limpeza das telas antigas**: `bv-entrou`, `bv-rotina`, `bv-foto`, `bv-projecao`, `bv-recompensa`, `bv-sequencia`, `bv-nivel` ficaram sem uso (mantidas nesta build para voltar atrás fácil). A `bv-pacto` continua em uso. Junto: os ramos `usePosCompraV2.ativo` dentro delas e as listas `SEM_GESTO`/`TELAS_SEM_GESTO`.
- [x] **Ex-convidada e os pontos** (30/nov/2026, branch `scan-produtos`): `creditarBoasVindas` (lib/boasVindas.ts, núcleo em lib/creditoBoasVindas.ts) credita também na saída da ex-convidada (`sairDasBoasVindas`); migration `20261231130000_boas_vindas_ex_convidada` abre a exceção à "conta antiga" só para quem entrou como convidada, é assinante e começou a assinatura nos últimos 7 dias.

## Produtos de casa: ponto só por produto reconhecido e único (30/nov/2026, branch `scan-produtos`)
- Câmera identifica cada foto na hora (`identificar-produto-casa`, Haiku); repetido avisa e sai do lote; não reconhecido / corpo / "outro" ficam no lote sem ponto; falha de rede → "Tentar de novo" na miniatura. Teto 7 (+140). Sons: obturador, pontos, recompensa (`lib/sons.ts`).
- O cadastro manda os ids (`produtos_ids`); o servidor confere e credita (`boas_vindas_com_produtos`, migration `20261231120000_produtos_casa`). Builds até a 1.67 mandam o número: continua valendo, com teto 7.
- [x] **Publicado em 30/nov/2026 (com OK)**: migrations `20261231120000_produtos_casa` e `20261231130000_boas_vindas_ex_convidada` (sozinhas, registradas no histórico) → `identificar-produto-casa` v1 (`verify_jwt = true`) → `cartas` v18 (`--no-verify-jwt`; a v17 do ar era igual ao repo). Identificação medida no ar: 2,8 s por foto na ponta (IA ~1,9 s), ~US$ 0,0002 por foto. Backup, pastas publicadas e `DESFAZER.sql`: `~/Developer/niks-ai-backups/2026-11-30_produtos_casa/`.
- [ ] **App**: a build nova (câmera, sons, ex-convidada) ainda não saiu — até lá, as versões da loja seguem no formato antigo, com teto 7.
- [ ] Mixpanel: `produto_casa_identificado` (resultado, categoria/motivo) no tracking-plan; `boas_vindas_creditada`/`_recusada` ganharam a origem `ex_convidada`.
- [ ] Limpeza de `pos_compra_produtos` sem dona com mais de 30 dias (hoje fica; a tabela é pequena).

## Cortesia de boas-vindas (26/nov/2026)
- [x] Crédito de +100 às 633 contas (migration `20261228120000`, `scripts/boas-vindas-cortesia/creditar.sql`).
- [ ] **Publicar a migration `20261229120000_cortesia_aviso`** (funções do card) antes da próxima build. Só com OK.
- [ ] **Publicar a `send-notifications`** com o tipo `boas_vindas_cortesia` e disparar o push (só com OK). Nas builds da loja o toque abre o app (home); a partir da próxima build, a Caminhada.
- [ ] Mixpanel: `cortesia_aviso_visto`, `cortesia_aberta` (origem aviso/push), `cortesia_dispensada` no tracking-plan.

## Compra que o aparelho não confirma (26/nov/2026)
- [ ] **Ativar o controlador do RevenueCat (correção 2a: inverter `CustomPurchaseControllerProvider` e `SuperwallProvider` em `app/_layout.tsx`)** — DEPOIS. Exige antes:
  - auditoria no RevenueCat: TODO produto usado nos paywalls do Superwall numa oferta e no entitlement `premium` — em especial o `br.com.niksai.app.anual.149` (downsell, vende hoje e NÃO está no RevenueCat: com o controlador ativo, a compra dele passaria a falhar) e o `com.niksai.anual129` (principal; o entitlement `premium` nunca foi conferido);
  - o app informar o status ao Superwall (`setSubscriptionStatus` a partir do RevenueCat) — sem isso as regras de público dos paywalls, o portão sem conta e o diagnóstico quebram;
  - teste em build Release com Sandbox Tester novo: cada produto, cancelar na folha da Apple (downsell 1×), restaurar com e sem assinatura, internet ruim.
- [x] **Correção 2b** (espera de 30 s + servidor): migration `20261230120000` e função `confirmar-compra` no ar (26/nov/2026); app na newdesign3 para a próxima build.
- [ ] Teste real da 2b com a assinatura sandbox travada no TestFlight, quando a próxima build existir.
- Monitor do loop "pagou e voltou ao paywall": `scripts/monitor/compra-paywall-volta.sql` (Superwall, `superwall query --file …`).
