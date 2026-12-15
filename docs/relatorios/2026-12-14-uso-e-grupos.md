# Uso real do NIKS e dos grupos — 14/dez/2026

Período: compras de 15/out a 14/dez/2026 (60 dias), dias no horário de Brasília. Só leitura: nada foi alterado no banco, no código ou nas funções. Contas de `contas_teste` e e-mails internos (`EMAILS_INTERNOS`) ficaram de fora.

## Fontes e limites

| Fonte | O que deu | Limite |
|---|---|---|
| Banco (Supabase), leitura às 22h15 de 14/dez | Compras (`loja_eventos` `initial_purchase` de produção + `assinaturas_loja`), contas (`users`), rotina (`minha_rotina_passos`, `rotina_versoes`), sessões de skincare (`rotinas_concluidas`), check-ins (`checkins`), grupos (`grupos`, `grupo_membros`, `convites`, `checkin_grupos`, `compartilhamentos`) | Sessões registradas pelo app só desde 08/nov; de 15/out a 17/nov existem as importadas do histórico (`origem = 'historico'`). O banco não registra abertura de tela |
| Mixpanel (projeto NIKS AI), pelo conector | Instalações (`first_open`), fim do quiz (`paywall_viewed`), compra (`purchase_completed`), conta (`signup_completed`), abertura da Rotina (`Screen Viewed`, `screen_name = "Protocolo"`) | O projeto só tem eventos a partir de 24/nov. A JQL do script `scripts/relatorio-uso.py` respondeu **403** hoje: a conta de serviço perdeu acesso (CONFIRMAR COM FELIPE) |
| Paywallo | Nada | Conector sem autorização nesta sessão. **Instalações e canal (Meta Ads x orgânico) não puderam ser medidos por ele** |

Definições usadas:

- **Compra**: primeira `initial_purchase` de produção da conta. Todas as do período são pagas (`period_type = NORMAL`; 94 sem o campo vieram da importação antiga). Coorte = semana (segunda a domingo) dessa compra.
- **Usou** (banco): fez **sessão de skincare** (`rotinas_concluidas`) **ou check-in** (`checkins`, não removido) no dia. A abertura da Rotina vem do Mixpanel e está em tabela separada.
- **D1** = usou no dia seguinte à compra. **D7** = usou em algum dia entre o 7º e o 13º. **D30** = algum dia entre o 30º e o 36º. Só entram as compradoras cuja janela já terminou.

---

## Parte 1 · Grupos

### Tamanho do sistema

| Métrica | Valor |
|---|---|
| Grupos criados (total, desde 03/nov) | 149 (23 apagados) |
| Criados nos últimos 30 dias | 136 |
| Grupos que receberam alguém que **entrou** | 32 |
| Grupos vivos com 2+ integrantes hoje | 18 de 126 |
| Grupos vivos só com a criadora | 107 de 126 (85%) |
| Check-ins com foto (total) | 235, de 50 pessoas |
| Check-ins nos últimos 7 dias | 85 |

### Grupos ativos (2+ integrantes e 2+ integrantes postando check-in ou compartilhamento)

| Corte | Grupos ativos | Integrantes (média) | Check-ins por semana (média por grupo) | Fotos no período (média por grupo) |
|---|---|---|---|---|
| Últimos 7 dias | 3 | 34,7 (sem o grupo de 100: 2) | 16,0 | 17,3 |
| Últimos 30 dias | 6 | 18,3 (sem o grupo de 100: 2) | 5,7 | 33,2 |

Um único grupo, criado em 27/nov, tem 100 integrantes e 6 a 8 postando. Os outros ativos são duplas (2 integrantes), algumas muito constantes (36 e 53 check-ins no mês).

### Check-ins na última semana, por grupo vivo

| Check-ins | Grupos |
|---|---|
| 0 | 107 |
| 1 | 8 |
| 2–3 | 4 |
| 4+ | 7 |

### Convites

| Métrica | Valor | Fonte |
|---|---|---|
| Códigos/links de convite criados | 84 (em 81 grupos) | banco, `convites` |
| Convites compartilhados ou copiados (`convite_enviado`) | 105 nos últimos 30 dias | Mixpanel (só desde 24/nov) |
| Entradas em grupo por convite/código | 149 (110 convidadas sem assinatura, 39 assinantes) | banco, `grupo_membros` |
| Convidadas que assinaram depois de entrar | **6 de 110 (5%)** | banco, compra posterior à entrada |

### Alcance entre as assinantes

| Métrica | Valor |
|---|---|
| Assinantes com acesso hoje (assinatura ainda não expirou) | 3.218 |
| Em algum grupo vivo | 140 (4,4%) |
| Em grupo com 2+ integrantes | 40 (1,2%) |
| Em grupo ativo (7 dias) | 23 (0,7%) |

### Retenção: em grupo x fora de grupo (compradoras do período)

"Em grupo" = entrou, até o 6º dia depois da compra, num grupo que chegou a 2+ integrantes. Uso medido **só por sessão de skincare**, para o check-in do grupo não contar a favor do próprio grupo.

| Grupo | Compradoras | D1 | D7 | D30 |
|---|---|---|---|---|
| Em grupo até o dia 6 | 41 | 18/39 (46%) | 5/13 (38%) | sem dados |
| Fora de grupo | 3.287 | 785/2.987 (26%) | 214/1.190 (18%) | 17/101 (17%) |

Controle (só quem já fez sessão no dia da compra ou no seguinte, para tirar parte do efeito "quem entra em grupo já é engajada"):

| Grupo | Compradoras | D7 |
|---|---|---|
| Em grupo até o dia 6 | 28 | 5/10 (50%) |
| Fora de grupo | 1.167 | 158/405 (39%) |

Uso nos últimos 7 dias (sessão de skincare), assinantes com acesso hoje: em grupo ativo 16 de 23 (70%); em grupo de 2+ parado 6 de 17 (35%); fora de grupo 813 de 3.078 (26%).

**Leitura:** a diferença existe e vai na direção certa, mas a amostra é minúscula (13 e 10 pessoas no D7) e quem entra em grupo já tende a ser mais engajada. Não dá para afirmar que grupo causa retenção; dá para dizer que não há sinal contra.

---

## Parte 2 · Uso real do app

### Funil por semana — topo (Mixpanel)

"Onboarding concluído" aqui é chegar ao paywall do fim do quiz (`paywall_viewed`): no NIKS o quiz vem antes da compra, e o evento `onboarding_completed` só sai depois da conta criada. Janela de conversão de 7 dias.

| Semana | Instalações (`first_open`) | Fim do quiz (paywall) | Compra | Conta criada |
|---|---|---|---|---|
| 24–30/nov (projeto começou em 24/nov) | 7.417 | 5.902 (80%) | 396 (6,7% do paywall) | 359 (91%) |
| 1–7/dez | 23.672 | 18.928 (80%) | 1.242 (6,6%) | 1.153 (93%) |
| 8–14/dez (incompleta) | 17.782 | 13.862 (78%) | 993 (7,2%) | 887 (89%) |

No banco, 274 de 3.604 compras do período (7,6%) não estão ligadas a nenhuma conta: é a mesma perda de 7% a 11% entre compra e conta.

### Funil por semana — depois da compra (banco)

| Semana da compra | Compradoras com conta | Rotina criada | 1ª sessão de skincare | 1º check-in | Nunca usou* |
|---|---|---|---|---|---|
| 12/out (a partir de 15/out) | 20 | 17 (85%) | 7 (35%) | 0 | 13 (65%) |
| 19/out | 43 | 42 (98%) | 16 (37%) | 0 | 27 (63%) |
| 26/out | 29 | 29 (100%) | 15 (52%) | 2 (7%) | 14 (48%) |
| 02/nov | 10 | 9 (90%) | 6 (60%) | 0 | 4 (40%) |
| 09/nov | 52 | 50 (96%) | 27 (52%) | 0 | 25 (48%) |
| 16/nov | 298 | 281 (94%) | 144 (48%) | 3 (1%) | 154 (52%) |
| 23/nov | 623 | 619 (99%) | 268 (43%) | 9 (1%) | 355 (57%) |
| 30/nov | 1.089 | 1.085 (100%) | 481 (44%) | 15 (1%) | 608 (56%) |
| 07/dez | 1.058 | 1.050 (99%) | 447 (42%) | 5 (0%) | 611 (58%) |
| 14/dez (só domingo) | 108 | 108 (100%) | 29 (27%) | 0 | 79 (73%) |
| **Total** | **3.330** | **3.290 (99%)** | **1.440 (43%)** | **34 (1%)** | **1.890 (57%)** |

\* Nenhuma sessão de skincare nem check-in depois da compra. As coortes de out/nov são pequenas porque o volume de compras só cresceu a partir da segunda quinzena de novembro.

**Nunca usaram:** 1.890 de 3.330 compradoras (57%) nunca fizeram uma sessão de skincare nem check-in. Pelo Mixpanel (compras de 27/nov a 13/dez, janela de 30 dias), 84% das compradoras abriram a aba Rotina pelo menos uma vez, quase todas no dia da compra. Ou seja: a maioria chega à Rotina, mas não faz a primeira sessão.

### Retenção de quem comprou (banco: sessão de skincare ou check-in)

| Semana da compra | D1 | D7 (7º–13º dia) | D30 (30º–36º dia) |
|---|---|---|---|
| 12/out | 3/20 (15%) | 6/20 (30%) | 2/20 (10%) |
| 19/out | 14/43 (33%) | 14/43 (33%) | 9/43 (21%) |
| 26/out | 10/29 (34%) | 11/29 (38%) | 6/29 (21%) |
| 02/nov | 4/10 (40%) | 4/10 (40%) | 0/9 (0%) |
| 09/nov | 16/52 (31%) | 6/52 (12%) | — |
| 16/nov | 81/298 (27%) | 59/298 (20%) | — |
| 23/nov | 146/623 (23%) | 101/623 (16%) | — |
| 30/nov | 285/1.089 (26%) | 19/129 (15%) | — |
| 07/dez | 245/864 (28%) | — | — |
| **Total** | **804/3.028 (27%)** | **220/1.204 (18%)** | **17/101 (17%)** |

O D30 só existe para as coortes de outubro (101 pessoas), com sessões vindas da importação do histórico: leia como indicação, não como número firme.

### Retenção por abertura da Rotina (Mixpanel)

Compra (`purchase_completed`) → abriu a aba Rotina (`Screen Viewed`, `screen_name = "Protocolo"`), média das coortes diárias de 27/nov a 13/dez:

| Dia 0 | Dia 1 | Dia 2 | Dia 3 | Dia 5 | Dia 7 |
|---|---|---|---|---|---|
| 85% | 22% | 14% | 11% | 8% | 8% |

Aqui cada coluna é um único dia (não a janela do 7º ao 13º).

### Assinantes ativas hoje

| Grupo | Total | Usaram nos últimos 7 dias (sessão ou check-in) |
|---|---|---|
| Com acesso (assinatura ainda não expirou, inclusive canceladas) | 3.218 | 885 (28%) |
| Só status `ativa` (vai renovar) | 1.617 | 593 (37%) |

### Por idioma e país

Canal (Meta Ads x orgânico) **não foi medido**: só o Paywallo tem essa informação e o conector não está autorizado. Idioma vem de `users.idioma`; país, da loja da compra.

| Segmento | Compradoras | D1 | D7 | D30 | Nunca usou |
|---|---|---|---|---|---|
| Idioma PT | 2.885 | 713/2.594 (27%) | 196/836 (23%) | 11/35 (31%) | 1.602 (56%) |
| Idioma EN | 85 | 33/81 (41%) | 7/36 (19%) | 2/5 | 34 (40%) |
| Sem idioma gravado | 360 | 58/353 (16%) | 17/332 (5%) | 4/61 (7%) | 254 (71%) |
| Loja Brasil | 3.206 | 773/2.904 (27%) | 186/1.083 (17%) | — | 1.817 (57%) |
| Loja fora do Brasil | 30 | 3/30 (10%) | 2/27 (7%) | — | 18 (60%) |

EN e fora do Brasil têm amostras pequenas demais para concluir. As contas sem idioma gravado retêm bem menos; por que o idioma ficou vazio: CONFIRMAR COM FELIPE.

---

## Conclusões

1. **A perda maior é logo depois da compra, não no topo.** 99% das compradoras têm rotina criada e 84% abrem a Rotina, mas só 43% fazem a primeira sessão de skincare. 57% nunca fazem nenhuma.
2. **O hábito não pega na primeira semana.** Abertura da Rotina cai de 85% no dia da compra para 22% no dia seguinte e 8% no dia 7; por sessão ou check-in, 27% no D1 e 18% no D7. Só 28% das assinantes com acesso usaram o app nos últimos 7 dias.
3. **Grupo parece ajudar, mas ainda é pequeno demais para provar.** Quem está em grupo até o 6º dia volta mais (D7 38% contra 18%; 50% contra 39% entre as já engajadas), com 10 a 13 pessoas na conta e viés de seleção. Hoje só 4% das assinantes estão em algum grupo e 0,7% em grupo ativo.
4. **O gargalo dos grupos é ter a segunda pessoa.** 85% dos grupos vivos só têm a criadora; quando há dupla, ela posta com constância. Convite como aquisição rende pouco: 6 de 110 convidadas assinaram.
5. **O que eu atacaria primeiro: a primeira sessão de skincare, no dia da compra.** Levar as 57% que nunca fazem a primeira sessão até ela (sessão guiada direto ao terminar o pós-compra, lembrete no horário escolhido para a noite do dia 0 e para a manhã do dia 1). Grupo entra depois, como alavanca do D7: convidar uma amiga para formar dupla, medido com teste A/B e não por correlação.

Pendências para fechar o relatório: autorizar o Paywallo (instalações e canal) e a permissão de JQL do Mixpanel (dá o funil completo por pessoa, juntando com o banco).
