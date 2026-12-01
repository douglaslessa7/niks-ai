> **Histórico.** Retrato da data do arquivo; não descreve o app de hoje.

# Varredura de bugs e saúde do app — 01/dez/2026

**Base:** Mixpanel NIKS AI (4009822), via JQL. Período: **24/11 até 01/12 às 13h27** (horário de Brasília). Depois disso a JQL começou a recusar as chamadas (ver "O que não consegui verificar").
- 1.342.808 eventos. Sem as **36 usuárias internas** (`usuario_interno = true`, perfil interno ou `EMAILS_INTERNOS`), ficam 1.336.604.
- Identidade como no `scripts/relatorio-uso.py`: `$user_id`, depois aparelho ligado a uma conta, depois `superwall_alias`.
- Versões no período: **1.66** (8.463 usuárias), **1.65** (4.699) e restos (1.64, 1.0.x). **Não há nenhum evento da 1.67**, que não chegou às usuárias. A 1.68 não foi publicada.
- Não repito o que o `docs/bugs-2026-12-01.md` já resolveu. Onde algo mudou, está marcado como **atualização**.

---

## Resumo executivo

1. **O app está estável no núcleo, mas não está saudável no caminho do dinheiro.**
   - Núcleo: o scan responde em 3 s, o scanner de produto e o lote concluem acima de 90%, e o chat erra 1,3%.
   - Caminho do dinheiro: há loops que prendem usuárias, e pagamentos que falham ou não viram conta.
2. **Grave 1 — o erro em loop da aba Rotina continua na loja.**
   - 34 usuárias e 30,6 mil eventos (3.022 só em 01/12).
   - A correção está pronta no PR #6 (1.68) e ainda não foi buildada.
3. **Grave 2 (novo) — o paywall entra em loop infinito quando a página dele não carrega (`webViewFailedToLoad`).**
   - 17 usuárias, até 643 reaberturas seguidas.
   - **Nenhuma iniciou compra depois.** O "Tentar de novo" nunca aparece.
4. **Grave 3 — pagamento e conta.**
   - 149 usuárias com `transaction_failed`, ainda sem o motivo (o patch está na 1.68).
   - 28 compradoras sem conta: 9% das compras do app.
5. **Novos e importantes, abaixo dos graves:**
   - provável travamento nativo na câmera do scan (32 usuárias, metade com reinício repetido);
   - cadastro disparado em dobro (36 usuárias, 9% dos cadastros);
   - o `bv_tela_vista` está inflado (72% dos eventos são cópias).

---

## Tabela priorizada

| # | Problema | Tipo | Usuárias afetadas | Gravidade | Causa provável | Correção | Como confirmar |
|---|---|---|---|---|---|---|---|
| 1 | **Paywall em loop quando a página não carrega.** Fecha com `close_reason = webViewFailedToLoad` e reabre na hora, sem fim. São 2.010 fechamentos, até 147 em 60 s e 643 no total para uma só usuária. 14 das 17 estavam no "Paywall OG 149". | BUG | 17 (28/11 a 01/12; 0 compraram depois) | **Crítica** | `app/(onboarding)/paywall-soft.tsx`: o `onDismiss` trata a falha de carregamento como um "X" comum e chama `present()` de novo. O `onPresent` zera `falhasRef`, então `MAX_FALHAS_SEGUIDAS` (3) nunca é atingido e a tela "Não conseguimos carregar agora / Tentar de novo" nunca aparece. | No `onDismiss`, se `info?.closeReason === 'webViewFailedToLoad'` (o mesmo campo que a ponte já manda), chamar `paywallNaoApareceu()` em vez de `present()`, e não zerar `falhasRef` no `onPresent` quando a abertura anterior falhou no carregamento. No painel do Superwall, conferir o peso e os assets do "Paywall OG 149" (concentra 14 de 17 casos). | `paywall_closed` com `close_reason = webViewFailedToLoad`: no máximo 3 por usuária por sessão. `Screen Viewed` da tela de "Tentar de novo" > 0. `transaction_started` depois da falha > 0. |
| 2 | **Aba Rotina em loop de erro** (`erro_tela`, `protocolo`, "undefined is not a function"; "Maximum update depth" em 7 usuárias). Atualização: segue na 1.66 da loja, com 5,9 mil eventos em 28/11, 6,3 mil em 30/11 e 3 mil em 01/12. | BUG | 34 (23 na 1.66, 11 na 1.65) | **Alta** | Causa confirmada no diagnóstico anterior (`parseCronograma` com dica que não é texto + retry sem fim no `ErroAba`). | **Já feita** no PR #6 (`release-1.68`). Falta a build. | Ver item 1 do `bugs-2026-12-01.md`: na 1.68, no máximo 1 `erro_tela` por usuária por sessão e o `stack_topo` preenchido. |
| 3 | **Compradoras que não viram conta.** Atualização: 28 pagaram (`purchase_completed`) e não têm cadastro, login nem `$user_id`. Onde pararam: `/pc-criar-rotina` 10, `/signup` 4, `/pc-foto` 4, `/pc-gerando` 3, `/pc-projecao` 3, outras 4. Compra → conta: 378 de 416 (90,9%). | UX | 28 | **Alta** | Pós-compra longo antes do cadastro; reabrir o app voltava ao começo. `/pc-criar-rotina` (convite para escanear os produtos) é a maior saída: 36% dos casos. | **Já feita** no PR #8 (retomada, lembrete de 10 min, medição; a ordem não muda). Se `/pc-criar-rotina` seguir liderando depois da build, revisar o texto e o destaque do "pular" dessa tela, sem mudar a ordem. | Relatório semanal, seção J (compra → conta acima de 99%). `pos_compra_retomado` por `tela`. `pos_compra_lembrete_aberto`. |
| 4 | **Pagamento falha** (`transaction_failed`): 160 eventos "erro 1" e 15 "erro 0". Taxa estável entre 3,4% e 5,0% das tentativas por dia. Nos paywalls, Downsell 149 tem 81 usuárias e OG 149 tem 62. | BUG | 149 | **Alta** | Sem mudança desde o diagnóstico anterior: o motivo real só chega com o patch nativo da 1.68. | **Já feita** a telemetria (PR #6). A decisão sobre o dono da transação espera uma semana de `erro_detalhe`. | `transaction_failed` por `erro_detalhe` e `codigo` na 1.68. |
| 5 | **Provável travamento nativo na câmera do scan.** O app reinicia do zero (`app_opened` `cold`) de 3 s a 3 min depois do último evento, com a usuária na câmera. Câmera do scan: 45 casos e 32 usuárias, 9 delas com reinício repetido; o último evento é o `scan_started` em 41 dos 45 casos. Taxa de 5,0 por 1.000 visualizações, contra 0,5 a 1,7 nas telas comuns. Também: foto do pós-compra (106) com 11 usuárias e 25,6 por 1.000; câmera do produto com 9; "Gerando" (104) com 5. | BUG (suspeita) | cerca de 52 nas câmeras + 20 no pós-compra | **Alta** (núcleo do funil) | Não dá para provar só com o Mixpanel. O padrão (logo depois de tirar a foto, repetindo na mesma usuária) é o de falta de memória ou crash nativo na câmera ou no processamento da imagem. | Levar o Sentry do PR #8 na próxima build. Enquanto isso, conferir a resolução e a compressão da foto antes do upload na câmera do scan e na `pc-foto`. | No Sentry, sessões sem travamento por versão e travamentos nessas telas. Repetir esta heurística (`scripts` desta varredura) depois da build. |
| 6 | **Cadastro em dobro.** `signup_completed` e `onboarding_completed` saem duas vezes, cerca de 10 s uma da outra (mediana), por Apple (20) e Google (15); um caso saiu 4 vezes. | BUG | 36 (9% dos cadastros) | Média | `app/(onboarding)/signup.tsx`, `handleAppleSignIn` / `handleGoogleSignIn`: o `disabled={loading}` só cobre o login. Durante o `Purchases.logIn` e o `restorePurchases` (teto de 30 s), o botão volta a funcionar, ela toca de novo e `salvarConta` e `finishOnboarding` rodam duas vezes. | Trava local (`useRef` de "em andamento") e spinner durante o handler inteiro, até a navegação. | Usuárias com mais de um `signup_completed`: 0. |
| 7 | **Fechar o app à força no paywall.** 920 reinícios de 898 usuárias até 3 min depois do paywall (mediana de 7 s; 57 s na tela). São 14% de quem viu o paywall na 1.66. Só 22 compraram depois. | UX | 898 | Média | O paywall sempre volta (X → downsell → paywall). Por desenho, a saída que resta é matar o app. Não parece travamento: o último evento é `paywall_viewed`/`transaction_abandoned` e ela volta em segundos. | Decisão de produto, não de código. Para medir sem distorção, separar esse caso dos travamentos (item 5). Opcional: na reabertura logo depois do paywall, evento próprio (ex.: `paywall_reaberto_apos_saida`). | Reinícios em até 3 min com a última tela "Paywall", por dia, antes e depois de qualquer mudança no paywall. |
| 8 | **`bv_tela_vista` inflado.** 36.800 de 50.911 eventos (72%) são cópias no mesmo segundo, crescendo uma por tela (2, 2, 3, 4, 5, 6…). Saem também com `tela = /home`, `/protocolo`, `/grupos`, `/product-*` e `/signup`, sem `numero`/`nome` (19.783 eventos). | TRACKING | 654 (todas do pós-compra) | Média | `components/boasVindas/kit.tsx`, `BvScreen`: o `useEffect` depende de `usePathname()`, que é global. Toda `BvScreen` ainda montada na pilha dispara de novo a cada navegação, com a rota nova. | Disparar só quando a própria tela ganha foco (`useFocusEffect` ou `useIsFocused`), com a rota guardada na montagem. | `bv_tela_vista` por (usuária, tela) perto de 1, e nenhum evento com tela fora de `BV_TELAS`. |
| 9 | **Aviso da cortesia reaparece a cada ~3 s, com vibração.** `cortesia_aviso_visto` até 68 vezes para uma usuária, a cada 3 s, enquanto ela usa o scanner de produto. | UX | 13 com 5 ou mais em 60 s (151 viram o aviso) | Média | `app/(app)/_layout.tsx:710` monta o `<AvisoCortesia />` só quando `showCoachMarks`, `showProdutosCoachMarks`, `guiaAtiva` e `tutorialGruposAtivo` estão todos falsos. Quando um deles alterna, o componente desmonta e monta de novo, e o `mostrou` (ref) zera: dispara `haptics.action()` e o evento outra vez. | Manter o componente sempre montado e esconder por prop, ou guardar o "já mostrou" no módulo ou no store. | `cortesia_aviso_visto` por usuária perto de 1. |
| 10 | **Tutorial da Rotina some sem escolha.** 163 de 180 (91%) viram o tutorial e não concluíram nem pularam. `tutorial_visto` da rotina: 499 eventos, até 12 no mesmo segundo. | UX (suspeita) | 163 | Média | `app/(app)/(abas)/protocolo.tsx:831`: `tutorialVisivel` exige `!editando && !guia && !montandoCasa`. Se um desses muda com o tutorial aberto (ex.: a fila de produtos de casa começa a enviar), ele desmonta sem escolha. O status segue `null`, e ele volta e conta de novo depois. **Precisa ser reproduzido no aparelho.** | Depois de aberto, o tutorial fica até a escolha. Ou: gravar o "visto" e não reabrir na mesma sessão. | Soma de `tutorial_concluido` e `tutorial_pulado` (rotina) dividida por `tutorial_visto` acima de 80%. |
| 11 | **Scanner de comida sem crédito de IA.** `food_scan_failed` em 29/11 às 15h16: `analyze-food` respondeu 500 com "Gemini… code 402: Your prepayment credits are depleted". | BUG | 1 (uso quase zero: nenhum `food_scan_completed` no período) | Baixa (função quebrada, pouco uso) | O crédito pré-pago do projeto do Google AI Studio acabou. A `analyze-food` é a única função que usa Gemini; as outras não são afetadas. | Repor o crédito ou ligar a cobrança automática, e criar um alerta de saldo. Se o recurso não é usado, avaliar se desliga. | Um `food_scan_completed` novo, ou a função testada por você. |
| 12 | **SOS aberto e abandonado.** 37 de 94 (39%) abrem a câmera do SOS (`sos_iniciado`) e voltam à Home sem foto e sem erro. Os `sos_erro` (`precisa_foto`) seguem em 14 usuárias, com pico de 15 eventos em 29/11. | UX | 37 | Baixa | O `sos_iniciado` dispara na abertura da câmera (`app/(scan)/sos-camera.tsx:57`), então a saída sem foto é desistência, não erro. A orientação por motivo já está no PR #6. | Nada além do PR #6. Opcional: evento `sos_camera_fechada` para separar desistência de saída do app. | Soma de `sos_resultado` e `sos_erro` dividida por `sos_iniciado`. `sos_erro` por `motivo_foto` na 1.68. |
| 13 | **`compra_confirmada` repetida dias depois.** 9 usuárias com 2 a 4 eventos (`fonte = portao`), mediana de 26 h entre eles. 434 eventos para 416 compras. | TRACKING | 9 | Baixa | O portão manda o evento a cada nova confirmação, não só na compra. Contar eventos superestima as compras. | Só no primeiro do aparelho (marca local), ou propriedade `primeira: true`. Nos relatórios, contar usuárias, não eventos. | `compra_confirmada` (eventos) = `purchase_completed` + retomadas. |
| 14 | **`pos_compra_retomado` sem propriedades** (69 eventos de 53 usuárias, sem `tela`). | TRACKING | 53 | Baixa | O evento da 1.66 não manda nada. | **Já feita** no PR #8 (`tela`, `com_conta`, `origem`, minutos). | Evento com `tela` preenchida na build nova. |
| 15 | **Eventos fora do `tracking-plan.md`.** Correção em 01/dez (2ª rodada): eram **12**, não 19. `assinatura_pergunta_usou/recusou`, `convidada_paywall_fechado`, `product_share_*` e `conta_sem_onboarding_comecou` já estavam no plano, em linhas agrupadas (`… / _usou / _recusou`), que a busca não reconheceu. Lista original: `bv_exclusivo_vista`, `cortesia_aviso_visto/aberta/dispensada`, `compra_confirmada`, `boas_vindas_sequencia/creditada/recusada/dicas/aviso_scan`, `conta_sem_onboarding_comecou`, `pos_compra_retomado`, `product_share_image_extracted/no_image/blocked_by_modal`, `assinatura_pergunta_usou/recusou`, `convidada_paywall_fechado`, `produtos_casa_descartados`. Também faltam no plano do `release-1.68`. | TRACKING | — | Baixa | Eventos criados sem atualizar o plano. | Documentar no plano, com as propriedades. | Nenhum evento recebido fora do plano. |
| 16 | **`share_story_concluido` nunca chegou** (0 no período). 6 usuárias abriram o Story e 1 salvou na galeria. | TRACKING (inconclusivo) | 6 | Baixa | O evento só sai pela folha do sistema (`app/(share)/share-preview.tsx:429`). Com 6 usuárias, não dá para dizer se é falta de uso ou de evento. | Testar o envio pela folha no aparelho e conferir o evento. | `share_story_concluido` maior que 0 depois de um teste. |
| 17 | **Legado da 1.65** (atualização do item 3 anterior): `paywall_viewed` a cada render (mediana de 11 por usuária, até 343, intervalo de 1 s), `Screen Viewed` com rota no lugar do nome (88.419 eventos), sem `placement` e sem `origem` no `app_opened`, e 126 `Subscription Start` sem dono. | TRACKING | 4.699 (no período) | Baixa (sumindo) | Já corrigido na 1.66. A 1.65 caiu de 2.202 usuárias/dia (26/11) para **7 (01/12)**. A trava `versao_minima = '1.66'` já apareceu ("Atualize o App" visto 1 vez em 01/12). | Nada a fazer. Nos relatórios, usar só a 1.66 em diante para paywall e telas. | Usuárias da 1.65 por dia indo a 0. |

---

## 1. Erros explícitos, por dia (eventos/usuárias)

| Evento | 24/11 | 25/11 | 26/11 | 27/11 | 28/11 | 29/11 | 30/11 | 01/12* | Tendência |
|---|---|---|---|---|---|---|---|---|---|
| `erro_tela` (Rotina) | 1.147/2 | 1.330/4 | 5.515/4 | 5.377/3 | 5.940/9 | 1.966/8 | 6.304/11 | 3.022/6 | estável, alto (loop); correção sem build |
| `paywall_closed` `webViewFailedToLoad` | — | — | — | 0 | 59/2 | 919/7 | 734/5 | 298/4 | **novo e piorando** desde 28/11 |
| `scan_failed` | 11/11 | 24/21 | 45/38 | 36/31 | 66/51 | 80/73 | 78/65 | 17/14 | estável em cerca de 2,7% de quem escaneia |
| `transaction_failed` | — | — | — | 10/7 | 42/34 | 46/40 | 51/47 | 26/21 | estável, 3,4% a 5,0% das tentativas |
| `sos_erro` | 0 | 0 | 0 | 1/1 | 2/2 | 15/9 | 2/2 | 0 | pico isolado em 29/11 |
| `lote_erro` | 0 | 0 | 0 | 0 | 4/3 | 5/4 | 4/4 | 1/1 | estável e baixo (13 de envio, 1 de teto do dia) |
| chat com erro | 0 | 0 | 0 | 0 | 1 | 1 | 2 | 2 | baixo: 6 de 472 respostas (4 timeout, 2 rede) |

\* 01/12 só até 13h27. Antes de 27/11, a 1.66 ainda não estava na loja, então os eventos novos não existem.

**Motivos mais comuns**
- **`scan_failed`:** `foto_invalida` (332 eventos, 288 usuárias), "Network request failed" (22/10), "timed out" (3/2).
- **`transaction_failed`:** "TransactionError erro 1" (160 eventos), "erro 0", ou seja, pendente (15).

**Raros**
- `product_scan_failed`: 4 (rede 2, "Sem sessão válida" 1, "Unauthorized" 1).
- `food_scan_failed`: 2, Gemini sem crédito (item 11).
- `product_share_blocked_by_modal`: 18 eventos de 2 usuárias, **só na 1.65**; sumiu na 1.66.
- `product_share_no_image`: 3, `webview_timeout`.
- `rotina_nao_salva`, `rotina_adiada`, `rotina_seguiu_para_o_app`: 1 cada.
- `rotina_tentou_de_novo`: 8, quase todos `teto`.
- `nav_folha_reparada`: 2.
- `assinante_virou_convidada`: 1 (`sem_acesso`, 01/12).
- `boas_vindas_recusada`: 17, sendo 14 `ja_recebeu` e 3 `conta_antiga`. É a trava contra crédito em dobro funcionando.

## 2. Loops e repetição anormal (top 10)

Critério: a mesma usuária com 5 ou mais do mesmo evento (ou da mesma tela) em 60 s.

| # | Padrão | Usuárias | Máx. em 60 s | Leitura |
|---|---|---|---|---|
| 1 | `erro_tela` (Rotina) | 24 | 1.257 | BUG, item 2 |
| 2 | `paywall_viewed` 1.65 ("soft") | 2.968 | 333 | TRACKING (`track` no corpo do componente), corrigido na 1.66, item 17 |
| 3 | `paywall_viewed`/`paywall_closed` `paywall_onboarding` 1.66 | 1.911 | 147 | As 17 do `webViewFailedToLoad` (item 1) puxam o máximo. Nas demais, é o ciclo normal X → downsell → paywall. |
| 4 | `bv_tela_vista` (todas as telas do pós-compra) | 654 | 18 | TRACKING, item 8 |
| 5 | `tutorial_visto` (rotina) | 18 | 47 | remontagem, item 10 |
| 6 | `cortesia_aviso_visto` | 13 | 20 (68 no total) | item 9 |
| 7 | `Screen Viewed` "Home" | 41 | 7 | troca rápida de abas; nada anormal visto |
| 8 | `rotina_editada` | 23 | 9 | edição em sequência (cada toque), normal |
| 9 | `transaction_started` + `transaction_abandoned` | 13 | 6 | abre e cancela a folha da Apple várias vezes. Hesitação de preço, não erro. |
| 10 | `signup_completed` em dobro | 36 | 2 a 4 | BUG, item 6 |

Fora do top: "Pergunta da Personalização" aparece 8 vezes seguidas para 7.057 usuárias. **Não é loop:** são 8 perguntas na mesma rota (propriedade `q`).

## 3. Possíveis travamentos (heurística)

O Mixpanel não registra crash nativo. A proxy usada foi o `app_opened` `cold` (só existe na 1.66) de 3 s a 3 min depois do último evento da mesma usuária, sem `first_open` (reinstalação). Na 1.66 foram 1.289 reinícios de 1.129 usuárias. A taxa é por 1.000 visualizações da tela.

| Última tela | Reinícios | Usuárias | Por 1.000 views | Leitura |
|---|---|---|---|---|
| Paywall | 920 | 898 | 134 | saída forçada (item 7), não crash |
| Pós-compra 106 · Foto | 11 | 11 | **25,6** | suspeita de travamento (câmera) |
| Pós-compra 104 · Gerando | 5 | 5 | 11,1 | suspeita |
| Protocolo | 18 | 15 | 8,1 | o loop de erro (item 2) |
| Código do Grupo | 65 | 63 | 7,0 | provável saída voluntária: 61 de 63 seguiram depois e só 1 repetiu |
| Produtos | 23 | 21 | 6,9 | inconclusivo |
| Skincare (sessão) | 5 | 5 | 6,3 | inconclusivo |
| Scan de Produto - Câmera | 10 | 9 | 5,3 | suspeita (câmera) |
| **Scan - Câmera** | **45** | **32** | **5,0** | **suspeita forte:** 41 logo depois do `scan_started`, 9 usuárias repetiram |
| Home | 20 | 16 | 4,5 | inconclusivo |
| Telas comuns do onboarding | — | — | 0,1 a 1,7 | linha de base |

Conclusão: o risco se concentra nas **câmeras** (scan, foto do pós-compra, produto), como o diagnóstico do pós-compra já indicava. A confirmação depende do Sentry.

## 4. Fluxos: quem começa e quem termina (1.66, usuárias únicas)

| Fluxo | Começa | Termina | Conclusão | Observação |
|---|---|---|---|---|
| Onboarding → paywall | 8.234 `onboarding_started` | 6.505 `paywall_viewed` | 79,0% | câmera do scan 90,8%; scan concluído 87,2% |
| Paywall → compra | 6.505 | 416 `purchase_completed` | 6,4% | 2.488 tentaram (38%); 87,5% das tentativas são canceladas na folha da Apple (`transaction_abandoned`) |
| Compra → confirmada | 416 | 416 `compra_confirmada` | 100% | confirmação em cerca de 1 s (portão) |
| Compra → conta | 416 | 378 `signup_completed` | **90,9%** | item 3 |
| Scan de pele no app | 46 | 39 | 84,8% | baixo volume |
| Scanner de produto | 302 câmera aberta | 271 resultado | 89,7% | 79% adicionam à estante ou à rotina |
| Lote (produtos de casa) | 246 `lote_enviado` | 245 `lote_concluido` | 99,6% | ok |
| Skincare (rotina guiada) | 259 | 226 | 87,3% | ok |
| SOS | 94 | 49 resultado (+14 erro) | 52,1% | item 12 |
| Chat | 101 abriram | 60 enviaram, 60 com resposta | 59% enviam; 100% recebem | ok |
| Carta do dia | 157 vistas | 133 raspadas | 84,7% | ok |
| Grupos | 384 viram | 18 criaram ou convidaram | 4,7% | adoção baixa, sem erro |
| Story | 6 abriram | 1 salvou | — | item 16 |
| Cortesia | 151 viram o aviso | 46 abriram | 30,5% | item 9 |
| Conta sem onboarding | 130 começaram | 3 concluíram | 2,3% | Não é bug: 234 de 267 são contas **novas** criadas pela tela de login. Elas refazem o onboarding e 118 param no paywall, como qualquer não pagante. |
| Tutoriais | home 385, produtos 317, grupos 298, rotina 180 | concluído ou pulado: 100%, 99%, 81%, **9%** | — | rotina: item 10. Grupos: 56 sem fim. |

## 5. Lentidão (mediana / p90)

| Medida | Mediana | p90 | Tendência |
|---|---|---|---|
| Scan de pele (onboarding): "Analisando Foto" → `scan_completed` | 3 s | 4 s | estável |
| Scanner de produto: "Analisando Produto" → resultado | 12 s | 14 s | **melhorou em 01/12: 5 s / 6 s** |
| Lote (`lote_concluido.ms`) | 19,3 s | 34 s | **melhorou em 01/12: 3,4 s / 3,8 s** |
| Chat (`chat_resposta_recebida.ms`) | 5,8 s | 8,9 s | estável (01/12: 3,5 s) |
| SOS (`sos_resultado.ms`) | 5,9 s | 10,3 s | pico em 29/11 (p90 17 s), depois normal |
| Pós-compra "Gerando" → "Rotina pronta" | 7 s | 20 s | estável |
| "Criando Rotina (espera)", depois do cadastro | 20 s | 30 s | estável. É a espera mais longa do fluxo pago, sem piora. |
| Folha da Apple: `transaction_started` → `purchase_completed` | 18 s | 34 s | estável |
| `compra_confirmada.ms_total` | 3 ms | 7 ms | instantâneo; sempre na 1ª tentativa, pelo portão |

Nada piorou no período.

## 6. Versões: 1.65 × 1.66 (× 1.67)

**A 1.67 não tem nenhum evento.** A comparação é só entre 1.65 e 1.66, de 27/11 a 01/12 (1.379 usuárias ativas na 1.65 e 8.462 na 1.66).

| Indicador | 1.65 | 1.66 |
|---|---|---|
| Erro na Rotina entre quem abriu a Rotina | 4 de 167 (2,4%) | 3 de 479 (0,6%) |
| "Maximum update depth" | 2 usuárias | 5 |
| `foto_invalida` entre quem escaneou | 2,5% | 2,7% |
| `scan_failed` por rede | 0,22% | 0,08% |
| `product_share_blocked_by_modal` | 2 usuárias | **0 (sumiu)** |
| `paywall_viewed` por usuária (mediana) | 11 (tracking a cada render) | 3 (corrigido) |
| `Screen Viewed` sem nome legível | 88.419 | **0 (corrigido)** |

**Apareceram na 1.66:**
- `transaction_failed`, porque o evento não existia antes;
- o loop do `webViewFailedToLoad`. O `paywall_closed` só existe na 1.66, então não dá para saber se a 1.65 também tinha o loop.

## 7. Compra e conta, por dia (usuárias únicas)

| Evento | 27/11 | 28/11 | 29/11 | 30/11 | 01/12* |
|---|---|---|---|---|---|
| `paywall_viewed` | 1.075 | 1.416 | 1.989 | 2.035 | 819 |
| `transaction_started` | 164 | 490 | 763 | 773 | 309 |
| `transaction_failed` | 7 | 34 | 40 | 47 | 21 |
| `purchase_completed` (app) | 18 | 73 | 136 | 144 | 45 |
| `compra_confirmada` | 18 | 75 | 141 | 148 | 48 |
| `signup_completed` | 19 | 72 | 125 | 136 | 46 |
| `Subscription Start` (servidor) | 57 | 82 | 140 | 145 | 46 |
| `Refund` | 7 | 10 | 6 | 15 | 8 |

**Servidor × app**
- De 29/11 a 01/12, as compras quase batem: 331 no servidor, 325 no app (98%).
- Em 27 e 28/11, a diferença (139 × 91) são compras feitas na 1.65, que não manda `purchase_completed`.
- Todos os 604 `Subscription Start` são de produção, nenhum de sandbox.
- 126 ficaram sem dono no Mixpanel: compras na 1.65, sem `superwall_alias`.

**Compradoras sem conta:** 28, detalhadas no item 3.

Fora do escopo de bug, mas relevante: 51 reembolsos para 604 assinaturas novas no período (8,4%).

## 8. Saúde do tracking

- **Pararam de chegar:** `boas_vindas_tela` (de propósito, em 25/11; só a 1.65 mandava) e `product_share_blocked_by_modal` (o problema sumiu na 1.66). Nenhum evento da 1.66 parou.
- **Duplicados no mesmo segundo:**
  - `bv_tela_vista`: 72% (item 8).
  - `erro_tela`: 94% (loop, item 2).
  - `paywall_viewed`: 15%, quase todos da 1.65.
  - `tutorial_visto`: 9%.
  - Nos demais, abaixo de 2%.
- **Repetição de eventos que deveriam ser únicos:**
  - `signup_completed` e `onboarding_completed`: 36 usuárias (item 6).
  - `compra_confirmada`: 9 (item 13).
  - `boas_vindas_pacto`: 11 (pacto selado de novo depois de reabrir; o crédito não duplica, porque o servidor recusa).
  - `first_open`: 17 (reinstalação).
- **Propriedades vazias:**
  - `bv_tela_vista.numero/nome` em 19.783 eventos da 1.66 (item 8);
  - `pos_compra_retomado` sem nada (item 14);
  - `scan_completed.skin_score` vazio na análise rápida do onboarding. É esperado: ela não dá nota.
- **Fora do plano:** 19 eventos (item 15).
- **`SCREEN_NAMES`:** na 1.66, **todas as telas têm nome legível** (0 sem nome). Na 1.65, 88 mil com a rota no lugar do nome, já corrigido.

---

## O que NÃO consegui verificar, e por quê

1. **Dados depois de 01/12 às 13h27.** A JQL do Mixpanel passou a responder HTTP 503 "CallerBlocked" por volta das 16h10 e continuou bloqueada nas novas tentativas. Uso os dados baixados mais cedo hoje.
2. **A 1.67.** Nenhuma usuária a recebeu. Não há como compará-la, nem a 1.68 (não publicada).
3. **Travamentos nativos de fato.** A tabela da seção 3 é uma heurística: o Mixpanel não distingue crash de "fechar à força". Também não há evento de ida para segundo plano, e a 1.65 não manda a `origem` do `app_opened`. Só o Sentry (PR #8) confirma.
4. **O motivo real dos pagamentos que falham.** Ele só chega com o patch nativo da 1.68.
5. **Se o crédito do Gemini já foi reposto.** Testar exigiria chamar a função em produção, e esta rodada é só leitura.
6. **As causas dos itens 9 e 10 (aviso da cortesia e tutorial da rotina).** Vêm da leitura do código, ainda sem reprodução no aparelho.
7. **Banco (`erros_app`, `protocolos`) e Session Replay.** Não consultei: esta varredura é só Mixpanel, sem SELECT aprovado nesta rodada.
8. **Identidade.** A ligação aparelho → conta é heurística (a 1ª conta vista no aparelho). Pode juntar ou separar umas poucas usuárias errado. As 126 compras da 1.65 sem `superwall_alias` não têm usuária.
9. **As compradoras sem conta que entraram pelo login.** Contei como "com conta" quem tem `$user_id` ou `user_logged_in`. Não conferi no banco se cada conta tem a assinatura ligada (isso fica para o relatório das 167 assinaturas sem conta).
