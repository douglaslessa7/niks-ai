> **Histórico.** Retrato da data do arquivo; não descreve o app de hoje.

# Relatório de uso — 2026-11-30

Período: **16/11 a 29/11/2026** (horário de Brasília). Fonte: Mixpanel NIKS AI (4009822) via JQL. Gerado por `scripts/relatorio-uso.py`.

- Usuárias no período (após exclusões): **9,351** · eventos: 936,860
- Excluídas como internas: 15 usuárias (`usuario_interno = true` em algum evento, ou perfil interno/e-mail de `EMAILS_INTERNOS`: 9 perfis)
- Eventos de assinatura do Superwall sem usuária ligada (sem `superwall_alias` correspondente): 734

## Leitura (análise desta edição)

> ⚠️ **Base curta.** O projeto só recebe o app de verdade desde 24/11, e a 1.66 (tracking novo) só chegou na loja em 27/11. São 3 dias de 1.66, então D3 e D7 ainda não existem. Vale rodar de novo na semana que vem.

**O que mais pesa**
1. **O paywall é onde tudo se decide.** 78% de quem começa o onboarding chega ao paywall, mas só 4,8% compram (6,2% de quem viu o paywall). A maior perda está **na folha da Apple**: 1.414 usuárias abriram a compra e 1.187 (84%) desistiram ali (`transaction_abandoned` 2.094). Outras 2.276 (62% de quem viu) nem abriram a compra.
2. **O paywall reaparece muitas vezes.** São 16.319 views para 3.690 usuárias, com mediana de 3 por usuária (51% viram 3+ vezes, 5,5% viram 10+). 87% dos fechamentos são no X. **51% das primeiras sessões terminam no paywall.**
3. **O downsell converte melhor que o principal:** "Downsell 149 (DS1 129 + Presente + DS2 99)" converte 4,5% e o "Paywall OG 149" converte 2,6%. O downsell trouxe 124 das 227 compras.
4. **Compras que o app não vê:** desde 27/11, o servidor do Superwall registrou 279 `Subscription Start` e o app registrou 227 `purchase_completed`. São ~52 compras (19%) sem evento no aparelho. Além disso, 12 compradoras não criaram conta (227 compras → 215 `signup_completed`). Bate com o problema da "compra que o aparelho não confirma" (correção 2b): vale checar na próxima build.
5. **O onboarding antes do paywall está saudável.** Nenhum passo perde mais de 4%. As maiores perdas vêm de Abertura → Nome (−182), da câmera do scan (−119), de Analisando foto (−160) e do horário da manhã (−93). A tela **Código do Grupo** aparece para 89% logo no 3º passo e 87% pulam (só 9 digitaram código).
6. **Retenção:** pagantes voltam no D1 em ~50%, não pagantes em 6–7% (o paywall é obrigatório, então a não pagante só volta para ver o paywall de novo). **Metade de quem paga não abre o app no dia seguinte.**
7. **Uso do app (361 usuárias ativas na 1.66):** os recursos mais usados são skincare guiado (40%), montar rotina em lote (38%, quase tudo no pós-compra), scanner de produto (36%, **5,7 scans por usuária**, o recurso mais intenso) e conquistas (32%). Os menos usados: chat (8,6%, mas quem usa manda 8,5 mensagens), scan de pele no app (3,6%), Seu progresso (3,6%), grupos (60% abrem a aba, 3% criam grupo, 1,7% fazem check-in) e Story (1%).
8. **Bug da aba Rotina:** `erro_tela` com `TypeError: undefined is not a function` em `protocolo`. Atinge 22 usuárias em todas as versões (11 na 1.66), e o ErrorBoundary entra em loop: são 21 mil eventos (uma usuária sozinha mandou 5.287). Para essas usuárias a aba Rotina fica quebrada, e o loop ainda gasta cota do Mixpanel.
9. **Outros erros:** `sos_erro` em 44% das análises, todos `precisa_foto` (a foto enviada não serve: é problema de UX, não de servidor). `scan_failed` no onboarding em 3,5%, quase tudo `foto_invalida`. `transaction_failed` em 4% (`SuperwallKit.TransactionError 1`). O chat tem só 0,7% de erro (2 de rede).

**Eventos zerados: falta de uso ou tracking?**
- **Falta de uso ou sem caminho até a tela:**
  - `dica_do_dia_vista` e a tela Alarme: nenhum botão do app leva até elas (só aparecem nas listas de rotas do `_layout`).
  - `coupon_*`: os paywalls atuais não acionam `showPromoRedeem`.
  - `trial_started`: nenhum produto tem teste grátis (`periodType = NORMAL` em todas as compras do servidor).
  - `convidada_*`: só 14 convidadas viram o paywall.
  - `entrar_com_codigo` e `convite_aceito`: grupos quase não são usados.
  - `food_scan_completed`: as 2 tentativas falharam.
  - `share_story_concluido`: 4 abriram o Story e só 1 chegou ao adesivo.
  - `atualizacao_aviso_*`, `rotina_adiada/recuperada/desistiu` e `scan_nao_salvo`: não houve a condição que dispara cada um.
  - `purchase_restored`: a restauração está saindo pela pergunta "já tem assinatura" (`assinatura_pergunta_usou`: 24).
- **Esperado pelo plano:** `rotina_passo_marcado` (o checklist saiu do caminho do skincare) e as telas bv-1 a bv-8 (trocadas pelo pós-compra v2, telas pc-*).
- **Lacunas de tracking de verdade:**
  - A 1.65 não manda `first_open` (7 eventos em 4,7 mil usuárias) nem `superwall_alias`. Por isso as turmas de retenção só começam em 27/11, e 734 eventos de assinatura do Superwall ficam sem usuária.
  - 12 eventos da 1.66 não estão no tracking-plan: `bv_exclusivo_vista`, `compra_confirmada`, `boas_vindas_sequencia`, `boas_vindas_creditada`, `cortesia_*`, `pos_compra_retomado`, entre outros.
  - A tela "Scan - Câmera (6 fotos)" segue no `SCREEN_NAMES` sem rota em uso.

## Versões

| app_version | 1º dia | último dia | usuárias | eventos | tracking novo |
|---|---|---|---|---|---|
| (sem versão) | 25/11 | 29/11 | 527 | 775 | não |
| 1.0.54 | 28/11 | 28/11 | 2 | 107 | não |
| 1.0.55 | 18/11 | 29/11 | 5 | 55 | não |
| 1.65 | 24/11 | 29/11 | 4,686 | 434,240 | não |
| 1.66 | 26/11 | 29/11 | 4,847 | 501,646 | sim |

**Tracking novo = 1.66+.** 1º evento em 26/11 18:25; passou de 100 usuárias/dia em **27/11** (chegada na loja). Usuárias na 1.66+: **4,847**. As seções C a G e I usam só eventos dessa versão em diante.

## A) Volume por dia

| dia | usuárias únicas | novas (first_open) | sessões (app_opened) | na 1.66+ |
|---|---|---|---|---|
| ter 24/11 | 257 | 0 | 320 | 0 |
| qua 25/11 | 1,395 | 0 | 1,794 | 0 |
| qui 26/11 | 2,203 | 1 | 2,800 | 1 |
| sex 27/11 | 1,624 | 501 | 2,269 | 501 |
| sáb 28/11 | 2,082 | 1,757 | 3,363 | 1,807 |
| dom 29/11 | 2,853 | 2,574 | 4,795 | 2,775 |

Antes de ter 24/11: 5 dia(s) com menos de 20 usuárias (16/11, 18/11, 19/11, 20/11, 22/11; builds antigas/testes) e o resto sem eventos — o projeto só recebe o app de verdade a partir daí. `first_open` só existe a partir da 1.66: antes, a coluna "novas" fica em 0.

## B) Primeira sessão (1.66+)

4,833 usuárias com `first_open` na 1.66+. Primeira sessão = do `first_open` até um `app_opened` de volta ou 30 min sem eventos. Duração mediana **4.4 min**, mediana de **31 telas**. Telas do onboarding aparecem pelo `Screen Viewed` (o `onboarding_step_*` é duplicado e fica de fora).

**15 eventos/telas mais alcançados na 1ª sessão** (ordenados pela posição mediana)

| # | evento / tela | usuárias | % das novas | posição mediana |
|---|---|---|---|---|
| 1 | onboarding_started | 4,695 | 97.1% | 1 |
| 2 | tela: Nome | 4,388 | 90.8% | 2 |
| 3 | tela: Código do Grupo | 4,284 | 88.6% | 3 |
| 4 | codigo_tela_vista | 4,283 | 88.6% | 4 |
| 5 | tela: Desejo Real | 4,240 | 87.7% | 5 |
| 6 | codigo_pulado | 4,188 | 86.7% | 6 |
| 7 | tela: Transformação Real | 4,174 | 86.4% | 7 |
| 8 | tela: Sua Evolução (onboarding) | 4,160 | 86.1% | 8 |
| 9 | tela: Data de Nascimento | 4,150 | 85.9% | 9 |
| 10 | tela: Preocupações de Pele | 4,145 | 85.8% | 10 |
| 11 | tela: Mapa do Rosto | 4,121 | 85.3% | 11 |
| 12 | tela: Análise com IA | 4,085 | 84.5% | 12 |
| 13 | tela: Scan - Câmera | 3,850 | 79.7% | 13 |
| 14 | camera_aberta | 3,837 | 79.4% | 14 |
| 15 | scan_started | 3,841 | 79.5% | 15 |

Primeira coisa depois do `first_open`: onboarding_started (82.8%), tela: Nome (10.0%), tela: Abertura (4.1%).

**Onde a 1ª sessão termina** (última tela vista)

| última tela | usuárias | % |
|---|---|---|
| tela: Paywall | 2,483 | 51.4% |
| tela: Análise com IA | 303 | 6.3% |
| (nenhuma tela; último evento onboarding_started) | 242 | 5.0% |
| tela: Scan - Câmera | 201 | 4.2% |
| tela: Pergunta da Personalização | 176 | 3.6% |
| tela: Código do Grupo | 142 | 2.9% |
| tela: Nome | 138 | 2.9% |
| tela: Abertura | 122 | 2.5% |
| tela: Demo Scan de Produto | 121 | 2.5% |
| tela: Desejo Real | 119 | 2.5% |
| tela: Carta | 80 | 1.7% |
| tela: Horário da Rotina (manhã → noite) | 76 | 1.6% |
| tela: Mapa do Rosto | 70 | 1.4% |
| tela: Home | 68 | 1.4% |
| tela: Preocupações de Pele | 49 | 1.0% |

## C) Funil do onboarding (1.66+)

Base: usuárias com `onboarding_started` na 1.66+; cada etapa conta quem teve o evento depois do início (10 min de tolerância: o passo 1 dispara antes do `onboarding_started`). Passos condicionais (ex.: 23) não aparecem.

| etapa | usuárias | % do início | % da etapa anterior |
|---|---|---|---|
| onboarding_started | 4,709 | 100.0% | — |
| 1. Abertura | 4,702 | 99.9% | 99.9% |
| 2. Nome | 4,520 | 96.0% | 96.1% |
| 3. Desejo Real | 4,463 | 94.8% | 98.7% |
| 4. Transformação real | 4,436 | 94.2% | 99.4% |
| 5. Sua evolução | 4,433 | 94.1% | 99.9% |
| 6. Idade | 4,430 | 94.1% | 99.9% |
| 7. Preocupações de Pele | 4,427 | 94.0% | 99.9% |
| 8. Mapa do rosto | 4,409 | 93.6% | 99.6% |
| 9. Reação · foco | 4,397 | 93.4% | 99.7% |
| 10. Tutorial do Scan | 4,389 | 93.2% | 99.8% |
| 11. Scan - Câmera | 4,270 | 90.7% | 97.3% |
| 12. Analisando Foto | 4,110 | 87.3% | 96.3% |
| 13. Cartas | 4,074 | 86.5% | 99.1% |
| 14. Calma | 4,064 | 86.3% | 99.8% |
| 15. Seu caminho | 4,064 | 86.3% | 100.0% |
| 16. Personalizar | 4,041 | 85.8% | 99.4% |
| 17. Pergunta: tempoSol | 4,040 | 85.8% | 100.0% |
| 18. Pergunta: protetor | 4,031 | 85.6% | 99.8% |
| 19. Pergunta: acidos | 4,026 | 85.5% | 99.9% |
| 20. Pergunta: maquiagem | 4,023 | 85.4% | 99.9% |
| 21. Pergunta: gravidez | 4,015 | 85.3% | 99.8% |
| 22. Pergunta: alergia | 3,983 | 84.6% | 99.2% |
| 24. Demo: transição | 3,931 | 83.5% | 98.7% |
| 25. Demo: scan de produto | 3,912 | 83.1% | 99.5% |
| 26. Horário da Rotina (manhã) | 3,819 | 81.1% | 97.6% |
| 27. Horário da Rotina (noite) | 3,763 | 79.9% | 98.5% |
| 28. Notificações | 3,736 | 79.3% | 99.3% |
| 29. Comunidade | 3,711 | 78.8% | 99.3% |
| 30. Protocolo Pronto | 3,699 | 78.6% | 99.7% |
| paywall_viewed | 3,690 | 78.4% | 99.8% |
| transaction_started | 1,414 | 30.0% | 38.3% |
| purchase_completed ou trial_started | 227 | 4.8% | 16.1% |
| 31. Criar Conta | 218 | 4.6% | 96.0% |
| signup_completed | 215 | 4.6% | 98.6% |
| onboarding_completed | 215 | 4.6% | 100.0% |

**3 maiores quedas (usuárias perdidas entre etapas seguidas)**

- **paywall_viewed → transaction_started**: −2,276 (61.7% de quem chegou em paywall_viewed)
- **transaction_started → purchase_completed ou trial_started**: −1,187 (83.9% de quem chegou em transaction_started)
- **1. Abertura → 2. Nome**: −182 (3.9% de quem chegou em 1. Abertura)

## D) Paywall (1.66+)

- `paywall_viewed`: **16,319** views de **3,690** usuárias (4.4 por usuária)
- `transaction_started`: 2,471 · `transaction_abandoned`: 2,094 · `transaction_failed`: 98
- `purchase_completed`: **227** (227 usuárias) · **com_trial = 0.0%** (0) · `trial_started`: 0
- Conferência com o servidor desde 27/11: `Subscription Start` (Superwall) **279** × `purchase_completed` no app (todas as versões) **227**; 239 dos `Subscription Start` ligados a uma usuária pelo `superwall_alias`
- Views por usuária: mediana 3, 50.9% viram 3+ vezes, 5.5% viram 10+ vezes
- Por placement: `paywall_onboarding` 13,105, `paywall_downsell_149` 2,883, `paywall_downsell` 307, `paywall_convidada` 24

**paywall_closed por motivo**

| motivo | fechamentos | % |
|---|---|---|
| x | 11,079 | 86.9% |
| fechou | 1,441 | 11.3% |
| comprou | 227 | 1.8% |

**Conversão por paywall_name** (usuárias que viram → compraram nesse paywall)

| paywall_name | views | usuárias | abriram a compra | compraram | conversão |
|---|---|---|---|---|---|
| Paywall OG 149 | 11,609 | 3,324 | 724 | 87 | 2.62% |
| Downsell 149 (DS1 129 + Presente + DS2 99) | 2,883 | 2,757 | 958 | 124 | 4.50% |
| Downsell Anual 99 - 129 | 307 | 295 | 84 | 5 | 1.69% |
| Paywall OG | 1,152 | 276 | 42 | 7 | 2.54% |
| Paywall OG - Mensal 59,90 | 344 | 77 | 8 | 3 | 3.90% |
| Novo Convidada | 24 | 14 | 1 | 1 | 7.14% |

**Conversão por variant_id**

| variant_id | views | usuárias | abriram a compra | compraram | conversão |
|---|---|---|---|---|---|
| 717511 | 11,609 | 3,324 | 724 | 87 | 2.62% |
| 715282 | 2,883 | 2,757 | 958 | 124 | 4.50% |
| 670985 | 307 | 295 | 84 | 5 | 1.69% |
| 720743 | 1,118 | 267 | 42 | 7 | 2.62% |
| 722323 | 224 | 50 | 8 | 3 | 6.00% |
| 722887 | 120 | 27 | 0 | 0 | 0.00% |
| 701385 | 24 | 14 | 1 | 1 | 7.14% |
| 717510 | 34 | 9 | 0 | 0 | 0.00% |

## E) Recursos (1.66+)

Usuárias ativas = viram pelo menos uma aba do app (Home, Rotina, Produtos, Chat, Grupos, Perfil) na 1.66+: **361** (de 4,847 na versão; o resto ficou no onboarding/paywall). Só usos dessas usuárias.

| recurso | usuárias | % das ativas | usos | média por quem usou |
|---|---|---|---|---|
| Rotina: skincare_iniciado | 144 | 39.9% | 239 | 1.7 |
| Montar rotina em lote (lote_enviado) | 136 | 37.7% | 136 | 1.0 |
| Scanner de produto (product_scan_completed) | 131 | 36.3% | 750 | 5.7 |
| Rotina: skincare_concluido | 122 | 33.8% | 191 | 1.6 |
| Evolução: conquistas_visto | 116 | 32.1% | 175 | 1.5 |
| Evolução: caminhada_visto | 73 | 20.2% | 79 | 1.1 |
| Carta do dia (carta_do_dia_vista) | 64 | 17.7% | 70 | 1.1 |
| Carta raspada (carta_raspada) | 58 | 16.1% | 60 | 1.0 |
| Rotina: editou (rotina_editada) | 48 | 13.3% | 262 | 5.5 |
| SOS espinha (sos_iniciado) | 43 | 11.9% | 53 | 1.2 |
| Chat (chat_mensagem_enviada) | 31 | 8.6% | 262 | 8.5 |
| Grupos (qualquer ação) | 17 | 4.7% | 26 | 1.5 |
| Evolução: progresso_visto | 13 | 3.6% | 15 | 1.2 |
| Scan de pele no app | 13 | 3.6% | 13 | 1.0 |
| Story (share_story_aberto) | 4 | 1.1% | 5 | 1.2 |
| Rotina: rotina_passo_marcado | 0 | 0.0% | 0 | — |
| Dica do dia (dica_do_dia_vista) | 0 | 0.0% | 0 | — |
| Story (share_story_concluido) | 0 | 0.0% | 0 | — |
| Refeição (food_scan_completed) | 0 | 0.0% | 0 | — |

`lote_enviado` por origem: pos_compra_v2: 133, None: 3

`product_scan_completed` por origem: camera: 745, share_url: 5

`scan_completed` por origem: onboarding_rapida: 240, app: 13

**Abas vistas** (usuárias ativas): Home 99.7% · Protocolo 71.2% · Produtos 67.6% · Grupos 59.6% · Perfil 41.0% · NIKS Chat 13.0%

## F) Telas — Screen Viewed (1.66+)

**20 mais acessadas**

| # | tela | usuárias | views |
|---|---|---|---|
| 1 | Tela Inicial | 4,846 | 6,404 |
| 2 | Abertura | 4,703 | 5,843 |
| 3 | Nome | 4,520 | 5,479 |
| 4 | Desejo Real | 4,463 | 5,538 |
| 5 | Código do Grupo | 4,446 | 5,256 |
| 6 | Transformação Real | 4,436 | 5,361 |
| 7 | Sua Evolução (onboarding) | 4,433 | 4,984 |
| 8 | Data de Nascimento | 4,430 | 5,020 |
| 9 | Preocupações de Pele | 4,427 | 5,236 |
| 10 | Mapa do Rosto | 4,409 | 5,206 |
| 11 | Análise com IA | 4,389 | 5,346 |
| 12 | Scan - Câmera | 4,280 | 5,125 |
| 13 | Carta | 4,120 | 4,390 |
| 14 | Analisando Foto | 4,110 | 8,774 |
| 15 | Calma (solução) | 4,064 | 4,296 |
| 16 | Seu Caminho | 4,054 | 4,287 |
| 17 | Personalizar (transição) | 4,041 | 4,267 |
| 18 | Pergunta da Personalização | 4,040 | 34,783 |
| 19 | Demo Produto (transição) | 3,931 | 4,161 |
| 20 | Demo Scan de Produto | 3,912 | 4,310 |

**20 menos acessadas** (com pelo menos 1 acesso)

| tela | usuárias | views |
|---|---|---|
| Jornada do Grupo | 1 | 1 |
| Resultado da Refeição | 1 | 1 |
| Story - Adesivo | 1 | 1 |
| Compartilhar com o NIKS | 2 | 5 |
| Refeição - Câmera | 3 | 5 |
| Montar Rotina - Montando | 3 | 3 |
| Montar Rotina - Revisão | 3 | 4 |
| Ranking do Grupo | 3 | 3 |
| Detalhe do Check-in | 4 | 24 |
| Story - Colagem | 4 | 6 |
| Montar Rotina - Câmera | 5 | 7 |
| Definir Nome | 5 | 5 |
| Convidar para o Grupo | 7 | 7 |
| Check-in | 9 | 12 |
| Tutorial do Scan (app) | 10 | 11 |
| Seu Progresso | 13 | 20 |
| Resultado do Scan (relatório) | 13 | 13 |
| Analisando Pele (app) | 13 | 13 |
| SOS Espinha - Resultado | 18 | 23 |
| SOS Espinha - Analisando | 24 | 41 |

**Telas com zero acessos** (lista de `SCREEN_NAMES`)

- *Entrada*: Atualize o App
- *Onboarding — caminho atual*: Cupom, Sem Grupo, Boas-vindas 1 · Entrou, Boas-vindas 2 · Rotina, Boas-vindas 3 · Foto, Boas-vindas 4 · Projeção, Boas-vindas 6 · Recompensa, Boas-vindas 7 · Sequência, Boas-vindas 8 · Nível
- *Onboarding — telas fora do caminho* — esperado: fora do caminho atual: Olá, Seus Dados, Prazer (transição), Entendi, Gravidez, Alergias, Detalhe da Alergia, Tipo de Pele, Exposição Solar, Hidratação, Sono, Hidratação e Sono, Rotina Atual, Detalhe da Rotina Atual, Seu Potencial, Social Proof, Empatia, Idade da Pele, Transição para a Rotina, Horário da Rotina, Aviso de Lembretes, Pedido de Notificação, Protocolo Pronto, Rotina Pronta, Compromisso, Apresentação, Analisando Pele, Resultado do Scan, Avalie Nos
- *App*: Alarme, Dica do Dia, Resultado de Pele, Produto da Amiga, Revisão de Denúncias
- *Scans*: Scan - Câmera (6 fotos)

## G) Grupos (1.66+, usuárias ativas = 361)

| ação | usuárias | % das ativas | eventos |
|---|---|---|---|
| viu a aba Grupos | 215 | 59.6% | 648 |
| criou grupo (grupo_criado) | 11 | 3.0% | 11 |
| entrou com código (entrar_com_codigo) | 0 | 0.0% | 0 |
| aceitou convite (convite_aceito) | 0 | 0.0% | 0 |
| entrou com código OU convite | 0 | 0.0% | 0 |
| código no onboarding (codigo_digitado) | 9 | 2.5% | 9 |
| enviou convite (convite_enviado) | 6 | 1.7% | 6 |
| fez check-in (checkin_feito) | 6 | 1.7% | 8 |
| compartilhou no grupo (compartilhado) | 1 | 0.3% | 1 |

Resultado do código: ok: 15, invalido: 6

## H) Retenção por turma (todas as versões)

Turma = dia do `first_open`. Dn = abriu o app (`app_opened`) exatamente no n-ésimo dia depois. Pagante = plano `trial`/`pago` em algum evento, `purchase_completed`/`trial_started` ou `Subscription Start` ligado. "—" = o dia ainda não chegou.

| turma | pagantes | D1 | D3 | D7 | não pagantes | D1 | D3 | D7 |
|---|---|---|---|---|---|---|---|---|
| 26/11 | 0 | — | — | — | 1 | 0% | 0% | — |
| 27/11 | 19 | 47% | — | — | 482 | 7% | — | — |
| 28/11 | 136 | 51% | — | — | 1,621 | 6% | — | — |
| 29/11 | 219 | — | — | — | 2,355 | — | — | — |

## I) Erros (1.66+)

| erro | volume | tentativas | % |
|---|---|---|---|
| scan_failed (contexto=app) | 0 | 13 | 0.0% |
| scan_failed (contexto=onboarding_rapida) | 156 | 4476 | 3.5% |
| product_scan_failed | 1 | 751 | 0.1% |
| food_scan_failed | 2 | 2 | 100.0% |
| lote_erro (tentativa = enviado + erro antes do envio) | 9 | 145 | 6.2% |
| sos_erro | 18 | 41 | 43.9% |
| chat_resposta_recebida com erro | 2 | 277 | 0.7% |
| transaction_failed | 98 | 2471 | 4.0% |
| scan_nao_salvo (sobre scans do app) | 0 | 13 | 0.0% |

**erro_tela**: 7,851 eventos de 11 usuárias (3.0% das ativas; 0.4% de quem abriu a aba Rotina). Total de todas as versões no período: 21,275 eventos de 22 usuárias. Os 3 maiores volumes por usuária: 3,693, 1,512, 1,070 (o ErrorBoundary dispara em loop).

| tela | erro | mensagem | eventos | usuárias |
|---|---|---|---|---|
| protocolo | TypeError | undefined is not a function | 7,846 | 10 |
| protocolo | Error | Maximum update depth exceeded. This can happen when a component repeat | 4 | 2 |
| raiz | Error | Maximum update depth exceeded. This can happen when a component repeat | 1 | 1 |

Erros do chat: rede: 2

Motivos do scan_failed: 145× onboarding_rapida: foto_invalida; 11× onboarding_rapida: Network request failed

Motivos do sos_erro: precisa_foto: 18

## Eventos do plano zerados na 1.66+

| evento | nas versões antigas | diagnóstico automático |
|---|---|---|
| `nav_folha_reparada` | 1 | evento raro/condicional (sem tela de referência) |
| `atualizacao_aviso_visto` | 0 | evento raro/condicional (sem tela de referência) |
| `atualizacao_aviso_atualizar` | 0 | evento raro/condicional (sem tela de referência) |
| `atualizacao_aviso_agora_nao` | 0 | evento raro/condicional (sem tela de referência) |
| `onboarding_refeito_concluido` | 5 | evento raro/condicional (sem tela de referência) |
| `rotina_seguiu_para_o_app` | 0 | evento raro/condicional (sem tela de referência) |
| `rotina_adiada` | 0 | evento raro/condicional (sem tela de referência) |
| `rotina_recuperada` | 0 | evento raro/condicional (sem tela de referência) |
| `rotina_desistiu` | 0 | evento raro/condicional (sem tela de referência) |
| `trial_started` | 0 | nenhuma compra com teste grátis (`com_trial` sempre false) — oferta, não tracking |
| `purchase_restored` | 0 | evento raro/condicional (sem tela de referência) |
| `coupon_viewed` | 0 | tela "Cupom" sem acessos — falta de uso |
| `coupon_button_tapped` | 0 | evento raro/condicional (sem tela de referência) |
| `coupon_applied` | 0 | evento raro/condicional (sem tela de referência) |
| `coupon_rejected` | 0 | evento raro/condicional (sem tela de referência) |
| `coupon_error` | 0 | evento raro/condicional (sem tela de referência) |
| `convidada_assinou` | 0 | evento raro/condicional (sem tela de referência) |
| `convidada_carta_especial` | 0 | evento raro/condicional (sem tela de referência) |
| `convidada_perdeu_acesso` | 0 | evento raro/condicional (sem tela de referência) |
| `assinante_virou_convidada` | 0 | evento raro/condicional (sem tela de referência) |
| `scan_nao_salvo` | 0 | evento raro/condicional (sem tela de referência) |
| `food_scan_completed` | 0 | ⚠️ tela "Resultado da Refeição" vista por 1 usuárias — conferir tracking |
| `product_share_no_image` | 2 | evento raro/condicional (sem tela de referência) |
| `product_share_blocked_by_modal` | 18 | evento raro/condicional (sem tela de referência) |
| `rotina_passo_marcado` | 0 | fora do caminho do skincare desde as regras v2 (tracking-plan) — esperado |
| `nivel_subiu` | 1 | evento raro/condicional (sem tela de referência) |
| `share_story_concluido` | 0 | ⚠️ tela "Story - Adesivo" vista por 1 usuárias — conferir tracking |
| `dica_do_dia_vista` | 0 | tela "Dica do Dia" sem acessos — falta de uso |
| `entrar_com_codigo` | 1 | evento raro/condicional (sem tela de referência) |
| `convite_aceito` | 0 | evento raro/condicional (sem tela de referência) |
| `foto_bloqueada_filtro` | 0 | evento raro/condicional (sem tela de referência) |

**Eventos na 1.66+ que não estão no tracking-plan:** `bv_exclusivo_vista` (471), `compra_confirmada` (238), `boas_vindas_sequencia` (218), `boas_vindas_creditada` (202), `cortesia_aviso_visto` (178), `cortesia_dispensada` (49), `pos_compra_retomado` (35), `cortesia_aberta` (28), `boas_vindas_recusada` (12), `boas_vindas_dicas` (6), `boas_vindas_aviso_scan` (3), `produtos_casa_descartados` (1)
