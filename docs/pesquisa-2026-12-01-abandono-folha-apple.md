# Pesquisa: por que 84–87% abandonam na folha de pagamento da Apple

**Resumo.** Na 1.66, 4.216 de 4.994 toques em comprar (84,4%) terminaram em cancelamento; só 199 (4,0%) falharam. A desistência é rápida: 53% dos cancelamentos saem em até 6 s e 78% em até 10 s. Ela quase não muda com o preço (83% a 88% nos anuais, 78% no mensal). A maioria cancela e encontra outro paywall; 46% tocam em comprar de novo em 10 min, mas só 9% compram depois. Quem viu 3 paywalls ou mais fez 47% dos toques (por usuária) e 13% das compras. O dado mostra *o que* acontece; a causa (preço, curiosidade, pagamento) não é medida pela 1.66, e o que vem abaixo são hipóteses.

- **Fonte:** Mixpanel MCP, projeto 4009822. **Período:** 26/11–01/12/2026 (01/12 até ~19h40 de Brasília). **Versão:** 1.66 (build 3). Sem internos (evento, perfil e e-mail).
- **Código lido:** `89a29b9` (1.66; OTA não confirmada, sem sinais), com comparação em `4299741` (1.67 (4)). SDK: SuperwallKit 4.14.1, lido do `ios/Pods` local (a pasta não é versionada; a versão da 1.66 não foi confirmada por ela).
- **Alterações:** nenhuma em código, branch, banco, funções ou configuração.

## Limites do que dá para medir
- **Não existe "folha da Apple aberta".** `transaction_started` sai no toque em comprar, antes de a folha aparecer (`TransactionManager.prepareToPurchase`). Toque e folha são uma etapa só, e os tempos incluem o carregamento da folha.
- **`transaction_abandoned` = "usuária cancelou" para o StoreKit.** Não distingue susto com o preço, falta de forma de pagamento, pedido de senha ou toque por engano.
- **`transaction_failed` na 1.66 só tem `erro`** (texto genérico do Superwall), sem produto. `codigo` e `erro_detalhe` só existem a partir da 1.67 (4).
- **Não há propriedade de idioma** nos eventos; uso país e moeda.
- **`com_trial`:** 467 de 467 compras são `false`, sem `trial_started`. Não há grupo com trial para comparar.
- **112 toques (2,2%) ficaram sem desfecho** registrado.
- Os e-mails internos: as consultas principais usaram os dois; as de tempo e sequência usaram o 1º (o 2º não teve nenhuma abertura em novembro). Contagens de usuárias variam em até 3 entre consultas, por eventos que chegam atrasados.

## 1. Funil

| Etapa | Eventos | % dos toques | Usuárias | % das usuárias que viram |
|---|---|---|---|---|
| Viu paywall | 33.287 | – | 7.602 | 100% |
| Tocou em comprar | 4.994 | 100% | 2.865 | 37,7% |
| Cancelou | 4.216 | 84,4% | 2.513 | 33,1% |
| Falhou | 199 | 4,0% | 173 | 2,3% |
| Comprou | 467 | 9,4% | 467 | 6,1% |
| Sem desfecho | 112 | 2,2% | – | – |

Por usuária: 87,7% das que tocaram cancelaram ao menos uma vez; 16,3% compraram. Daí a faixa 84–87%: é por toque ou por usuária.

## 2. Quebras

**Por paywall**

| Paywall | Toques | Cancelou | Falhou | Comprou |
|---|---|---|---|---|
| OG 149 | 1.826 | 1.506 (82,5%) | 79 (4,3%) | 188 (10,3%) |
| Downsell 149 | 2.942 | 2.522 (85,7%) | 104 (3,5%) | 261 (8,9%) |
| Downsell Anual 99 - 129 | 134 | 123 (91,8%) | 5 | 6 (4,5%) |
| OG | 53 | 37 (69,8%) | 7 | 7 |
| OG - Mensal 59,90 | 34 | 26 (76,5%) | 4 | 3 |
| Novo Convidada | 5 | 2 | 0 | 2 |

Dos que viram: 1.475 de 7.051 tocaram no OG 149 (20,9%) e 1.989 de 5.849 no Downsell 149 (34,0%). O Downsell 149 fez 56% das vendas. Os últimos 4 têm amostra pequena.

**Por produto, só BRL**

| Produto | Toques | Cancelou | Comprou |
|---|---|---|---|
| Anual 149,90 | 1.536 | 1.278 (83,2%) | 151 (9,8%) |
| Anual 129,90 | 1.560 | 1.371 (87,9%) | 117 (7,5%) |
| Anual 99,90 | 1.383 | 1.151 (83,2%) | 145 (10,5%) |
| Mensal 59,90 | 290 | 227 (78,3%) | 38 (13,1%) |

Cada produto aparece num momento diferente do fluxo: não é um teste de preço limpo.

**Primeira vez × repetição**
- Compras sem cancelamento anterior: 244 (467 − 223). Sobre 2.865 primeiros toques, 8,5%. Aproximado: parte delas pode ter tido falha antes.
- Compras depois de cancelar: 223. Sobre 2.129 toques repetidos, 10,5%.
- Usuárias por nº de toques → compraram: 1 → 238 de 1.677 (14,2%); 2 → 123 de 664 (18,5%); 3 → 50 de 292 (17,1%); 4+ → 56 de 232 (24,1%).
- Por nº de paywalls vistos: 1–2 → 1.530 tocaram e 404 compraram (26%); 3+ → 1.335 tocaram, 1.289 cancelaram ao menos uma vez (97%) e 63 compraram (4,7%). **Viés:** cancelar já gera outro paywall, e quem compra para de ver paywalls.

**País:** Brasil 4.770 toques, 84,5% cancelou, 449 compras (9,4%). Índia 95 toques, 76 cancelou (80%), 12 falhou (12,6%), 6 compras. Os demais somam 129 toques e 12 compras: pouco para concluir. Brasil = 95,5% dos toques, então país não explica o número geral.

## 3. Tempo entre o toque e o cancelamento
Distribuição sobre os 4.216 cancelamentos (funil por janela; o relatório direto só devolveu um número, 9,4 s, sem dizer se é média).

| Janela | Acumulado | % |
|---|---|---|
| até 3 s | 336 | 8% |
| até 5 s | 1.587 | 38% |
| até 6 s | 2.235 | 53% |
| até 7 s | 2.670 | 63% |
| até 10 s | 3.297 | 78% |
| até 20 s | 3.861 | 92% |
| até 60 s | 4.098 | 97% |

**Mediana: entre 5 e 6 s**, com o carregamento da folha incluído. Cerca de 8 em 10 é desistência imediata (≤10 s); ~19% levam 10–60 s. Nas compras, 232 de 467 saem em até 20 s e 417 em até 60 s. Até 10 s, por produto: 63% a 68% dos toques são cancelados em todos, sem diferença relevante.

## 4. `transaction_failed` (199 eventos, 173 usuárias)

| Causa no SDK | Eventos | % |
|---|---|---|
| `TransactionError` 1 = falha genérica (motivo real não gravado) | 183 | 92% |
| `TransactionError` 0 = pendente (aprovação) | 16 | 8% (12 Índia, 4 Brasil) |

21 das 173 (12%) compraram depois. Falha é 4% dos toques: não explica o abandono.

## 5. Depois do cancelamento
- **Outro paywall em 10 min:** 1.668 de 2.515 (66%), na maioria aberto sozinho pelo app.
- **Cancelou no OG 149:** 870 de 1.236 (70%) viram o downsell em até 1 h; 635 tocaram nele; 139 compraram (11% de quem cancelou).
- **Cancelou no 129,90:** 557 de 1.278 (44%) tocaram no 99,90 em até 1 h; 99 compraram.
- **Tocou de novo em 10 min:** 1.167 (46%). **Comprou em algum momento do período:** 223 (9%).
- **Abriu o app de novo:** ~34% no mesmo dia; ~5% no dia seguinte (27–29/11: 6 de 149, 22 de 439, 34 de 661). O dia 30/11 ainda está incompleto.
- **Fechou o app:** não há evento de fechamento.

## 6. Session Replay (8 casos de 30/11, escolhidos para variar; não é amostra)
Li a linha do tempo de eventos e toques; a folha da Apple não aparece no replay.
1. **Escada de preço:** toca, cancela em 3–10 s e repete no preço menor que aparece, até o 99,90, tudo em ~60 s (4 casos; só 1 passou por 149,90 → 129,90 → 99,90, os outros por dois degraus ou vindo do mensal).
2. **Toque de reconhecimento:** toca 5 s depois de o paywall abrir, cancela 4 s depois e não volta na gravação (1 caso).
3. **Compara planos pela folha:** alterna mensal e anual, 6 toques em 90 s, todos cancelados (1 caso, fora do OG 149).
4. **Presa no X:** fecha no X, o paywall volta em ~1 s, repete 6+ vezes e só então toca em comprar e cancela (2 casos).
5. **Insiste no mesmo preço:** toca duas vezes no 99,90, com 6–20 s por folha, sem concluir (2 casos). Compatível com problema de pagamento ou dúvida; o dado não separa. (Um caso pode entrar em mais de um padrão.)

## Achados

| Problema | Tipo | Usuárias | Gravidade | Evidência | Causa provável | Como confirmar depois |
|---|---|---|---|---|---|---|
| Cancelamento em segundos, em qualquer preço | UX | 2.513 | Alta | 53% em ≤6 s; 83–88% nos anuais | Toque sem decisão de compra, ou surpresa na folha (hipótese) | Teste A/B com preço total e "cobrado hoje" junto ao botão |
| X reabre o paywall em sequência | UX | 5.870 fecharam no X | Alta | 22.559 fechamentos `manualClose` (3,8 por usuária) | `89a29b9` `paywall-soft.tsx` `onDismiss` → `present()` sempre que não compra. É decisão de produto (fail closed) | Funil por nº de reaberturas na 1.67 (4) |
| Paywall não carrega e reabre em sequência | BUG | 19 | Média (poucas, intenso) | 2.035 `webViewFailedToLoad` | `89a29b9` `paywall-soft.tsx` `onDismiss`; tratado em `d024c61`, já na 1.67 (4) | Repetir a contagem na 1.67 (4) |
| Cancelar leva ao preço menor na hora | UX | 870 viram o downsell | Média | 1.236 → 870 → 635 → 139 compras | `89a29b9` `paywall-soft.tsx` `onSuperwallEvent` (`transactionAbandon`) | Comparar receita por usuária com e sem downsell no cancelamento |
| Motivo da falha não gravado | TRACKING | 173 | Média | 183 de 199 = erro 1 genérico | `89a29b9` `superwallBridge.tsx` `transactionFail` | `erro_detalhe` na 1.67 (4) |
| Sem "folha aberta", idioma nem produto na falha | TRACKING | todas | Média | Propriedades inexistentes | SDK só emite o toque; a ponte não envia idioma | Incluir no tracking-plan |

## As 3 hipóteses mais fortes
1. **O toque é para ver/sondar, não para comprar.** Número: 53% dos cancelamentos em ≤6 s e 78% em ≤10 s, com taxa quase igual de 99,90 a 149,90 (83% nas duas pontas). Contra: a 1.66 não mostra o que ela viu na folha.
2. **O fluxo sem saída gera toques de baixa intenção.** Número: 5.870 usuárias fecharam no X 22.559 vezes; quem viu 3+ paywalls fez 47% das usuárias que tocam e 13% das compras (63 de 467). Contra: viés de seleção, descrito acima.
3. **O preço total anual na folha surpreende.** Número: mensal 59,90 cancela 78,3% e converte 13,1%; os anuais cancelam 83–88% e convertem 7,5–10,5%. É a mais fraca das três: 290 toques no mensal, produtos em momentos diferentes, e não li o texto atual dos paywalls.

Descartada como causa principal: falha técnica de pagamento registrada (4,0% dos toques). **Não** descartada: usuária sem forma de pagamento que cancela (o StoreKit conta como cancelamento).
