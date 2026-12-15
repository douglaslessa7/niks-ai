# Uso, retenção e cancelamento — 15/dez/2026

Só leitura: nada foi alterado no banco, no código, nas funções, no Mixpanel ou no Superwall. Dias no horário de Brasília. Contas de `contas_teste` e e-mails internos (`EMAILS_INTERNOS`) ficaram de fora. Leitura do banco às 11h de 15/dez.

## Fontes e limites

| Fonte | O que deu | Limite |
|---|---|---|
| **Banco** (Supabase) | Compras, renovação desligada e reembolsos (`loja_eventos`, gravada pelo webhook do RevenueCat), pedidos de reembolso da Apple (`apple_pedidos_reembolso`), sessões de skincare (`rotinas_concluidas`, origem `app`), check-ins, scans de produto (`product_scans`), chat, SOS e scan do rosto (`ia_custos`), grupos (`grupo_membros`), produtos dela na rotina (`minha_rotina_passos` → `colecao_produtos` com origem `scan`), permissão de notificação (`users.push_token`), modo da rotina (`users.modo_rotina`) | Não sabe a versão do app nem registra abertura de tela ou de notificação |
| **Mixpanel** (projeto NIKS AI, pelo conector) | Funil por versão (`$app_version_string`), abertura da Rotina, fim do pós-compra, lembrete aberto (`push_aberto`) | Eventos só desde 24/nov. Sem JQL (a conta de serviço só envia eventos), então não dá para cruzar abertura de tela ou de lembrete por usuária com o banco |
| **Superwall** (CLI, tabela de receita) | Conferência dos totais de compra, renovação desligada e reembolso, e o valor em dólar | Recebe os mesmos eventos do RevenueCat e do App Store Connect; os totais batem com o banco (cancelamentos 2.076 x 1.931 por coorte; reembolsos 322 x 316) |
| **Adapty** | Nada | Sem conector nem acesso de leitura nesta sessão |

**Versões na loja.** Cada versão vendeu sozinha poucos dias (Mixpanel, `purchase_completed` por versão e dia): 1.67 até 10/dez, 1.68 em 11 e 12/dez, 1.69 em 13 e 14/dez, **1.70 desde hoje, 15/dez** (21 compras até a leitura). A consulta pública da Apple ainda mostrava 1.69 na hora da leitura.

---

## 1. Funil por versão

Compra (`purchase_completed`) → fim do pós-compra (`bv_tela_vista` em `/pc-exclusivos`) → abriu a Rotina (`Screen Viewed` "Protocolo") → tocou "Iniciar skincare" (`skincare_iniciado`) → concluiu a sessão (`skincare_concluido`). Fonte: **Mixpanel**. Percentuais sobre as compras.

### No mesmo dia (janela de 24 h), compras de 24/nov a 14/dez

| Versão | Compras | Fim do pós-compra | Abriu a Rotina | Iniciou skincare | Concluiu |
|---|---|---|---|---|---|
| 1.66 | 566 | 92% | 78% | 24% | 22% |
| 1.67 | 1.570 | 96% | 85% | 32% | 30% |
| 1.68 | 187 | 94% | 87% | 27% | 26% |
| 1.69 | 347 | 94% | 81% | **37%** | **34%** |
| **Total** | **2.671** | **95%** | **83%** | **31%** | **29%** |

### Em até 7 dias, compras de 24/nov a 08/dez

| Versão | Compras | Fim do pós-compra | Abriu a Rotina | Iniciou skincare | Concluiu |
|---|---|---|---|---|---|
| 1.66 | 542 | 94% | 80% | 32% | 29% |
| 1.67 | 1.259 | 96% | 88% | 43% | 40% |
| **Total** | **1.812** | **96%** | **85%** | **40%** | **37%** |

A 1.68 e a 1.69 ainda não têm 7 dias completos (5 e 6 compras na janela).

### 1.69 x 1.70

Ainda não dá para comparar. A 1.70 tem 21 compras, todas de hoje, e o dia não acabou. No mesmo dia: 20 terminaram o pós-compra, **8 abriram a Rotina (38%)** e 1 fez a sessão. Nas versões anteriores, 84% a 93% das que terminam o pós-compra abrem a Rotina no mesmo dia, em média 35 a 50 minutos depois. O número da 1.70 pode subir até a noite, mas é o primeiro ponto a olhar amanhã: a 1.70 trouxe o portão "Completar perfil" e a proposta de rotina, que ficam entre o pós-compra e a Rotina.

**Leitura:** a perda grande não muda de versão para versão. Ela está entre abrir a Rotina e iniciar o skincare: de cada 100 que abrem, 37 a 46 iniciam no mesmo dia. A 1.69 foi a melhor nesse passo (46% contra 38% da 1.67), mas com 2 dias de vendas. A 1.71 (sem trava de horário) mira exatamente esse passo.

---

## 2. O que as que ficam fazem de diferente

Coorte: 2.221 compradoras com conta, compras de 15/nov a 07/dez (todas já passaram do 7º dia). Fonte: **banco**.

- **Ficou** (404, 18%): fez sessão de skincare em algum dia entre o 7º e o 13º depois da compra.
- **Nunca voltou** (1.390, 63%): nenhuma sessão nem check-in depois do dia da compra.
- No meio (427): voltou, mas não estava no 7º–13º dia. Entra só na coluna de taxa.

"D7 com" e "D7 sem" = parte que ficou entre quem fez e quem não fez a ação.

| Ação nas primeiras 48 h | Ficou | Nunca voltou | D7 com | D7 sem | Vezes |
|---|---|---|---|---|---|
| Sessão de skincare em 48 h | 79% | 12% | 38% (836) | 6% (1.385) | **6,1×** |
| Sessão de skincare no dia da compra | 50% | 12% | 37% (534) | 12% (1.687) | 3,1× |
| Escaneou 1+ produto | 93% | 65% | 22% (1.673) | 5% (548) | 4,2× |
| Escaneou 3+ produtos | 89% | 58% | 23% (1.554) | 7% (667) | 3,3× |
| NIKS Chat | 21% | 6% | 36% (228) | 16% (1.993) | 2,3× |
| SOS espinha | 22% | 6% | 37% (238) | 16% (1.983) | 2,3× |
| Entrou num grupo | 6% | 2% | 30% (86) | 18% (2.135) | 1,7× |
| Novo scan do rosto | 1% | 1% | 32% (19) | 18% (2.202) | — (poucas) |
| Notificação permitida | 96% | 89% | 19% (2.022) | 9% (199) | 2,1× |
| 1+ produto dela na rotina (hoje) | 93% | 51% | 26% (1.455) | 4% (766) | 6,8× |
| 3+ produtos dela na rotina (hoje) | 87% | 37% | 29% (1.204) | 5% (1.017) | 5,5× |

Quantidade de produtos escaneados em 48 h: quem ficou escaneou mediana de 9; quem nunca voltou, 4.

| Produtos escaneados em 48 h | 0 | 1–2 | 3–5 | 6+ |
|---|---|---|---|---|
| Ficou no D7 | 5% (548) | 14% (119) | 14% (319) | **25%** (1.235) |

| Produtos dela na rotina (hoje) | 0 | 1–2 | 3+ |
|---|---|---|---|
| Ficou no D7 | 4% (766) | 10% (251) | **29%** (1.204) |

**Lembrete da rotina** (Mixpanel, compras de 24/nov a 12/dez): só **15%** das compradoras abrem um lembrete da rotina nas primeiras 48 h, e **77%** das que abrem concluem uma sessão logo depois. Permitir notificação, 89% a 96% permitem (banco), não é o gargalo: o lembrete chega, mas quase ninguém toca nele. Não dá para separar por "ficou x nunca voltou" sem cruzar por usuária (ver limites).

**Ficha do produto:** existe só na 1.70. Ainda sem dados.

**Modo da rotina (casa, misto, zero):** existe desde 14/dez; 18 contas escolheram até agora (9 zero, 8 misto, 1 casa). Cedo para medir retenção.

**Cuidados na leitura:**

- É correlação, não causa: quem já está motivada faz tudo mais.
- "Produtos dela na rotina" é o estado de hoje. Quem ficou também teve mais tempo para colocar produtos.
- O sinal mais limpo é a sessão em 48 h, porque é medida antes do D7.

**As ações do começo que mais andam junto com voltar:**

1. Fazer a primeira sessão nas primeiras 48 h (6×).
2. Ter produtos dela na rotina e escanear 6 ou mais produtos (4× a 7×).
3. Usar o Chat ou o SOS (2×). Pouca gente usa (10%), mas quem usa volta o dobro.

---

## 3. Cancelamento da renovação

Compras pagas de 15/nov a 14/dez: **3.440** (3.214 com conta). Todas pagas na hora (`period_type = NORMAL`, sem teste grátis); 85% anuais. Fonte: **banco** (`loja_eventos`), conferido no **Superwall**.

### Quantas desligaram e quando

**1.931 de 3.440 (56%)** desligaram a renovação (`cancellation` com motivo `UNSUBSCRIBE`). Mediana: **1 h 51 min** depois da compra. Só 10 religaram depois.

| Tempo até desligar | Pessoas | % das que desligaram | % de todas as compras |
|---|---|---|---|
| Até 1 h | 898 | 47% | **26%** |
| 1 a 24 h | 401 | 21% | 12% |
| 1 a 7 dias | 462 | 24% | 13% |
| Depois de 7 dias | 170 | 9% | 5% |

| Plano | Compras | Desligaram | Em até 1 h | Reembolso |
|---|---|---|---|---|
| Anual (R$ 99, 129, 149) | 2.929 | 55% | 27% | **11%** |
| Mensal (R$ 39 e v2) | 511 | 64% | 19% | **1%** |

Por semana de compra, a parte que desliga em 24 h ficou entre 34% e 40%, sem tendência clara.

### O que fizeram antes de desligar (1.758 com conta)

- 98% tinham a rotina criada.
- 65% escanearam produto, quase sempre os do pós-compra.
- **Só 21% fizeram uma sessão de skincare** antes de desligar.
- 6% usaram o chat.
- Das 774 que desligaram em até 1 h, **4% tinham feito uma sessão**.

Desligou em até 7 dias, pelo que fez nas primeiras 24 h (compras de 15/nov a 07/dez com conta):

| Nas primeiras 24 h | Fez | Não fez |
|---|---|---|
| Sessão de skincare | 41% desligaram | 59% desligaram |
| Escaneou produto | 50% | 60% |
| Usou o chat | 42% | 54% |

O tempo de app antes de desligar não pôde ser medido: só existe no Mixpanel, que não cruza com o banco por usuária.

### Reembolsos

| | Número | Fonte |
|---|---|---|
| Compras do período reembolsadas | **318 (9%)**: 141 em 24 h, 156 entre 1 e 7 dias, 21 depois | Banco |
| Reembolsos ocorridos no período (qualquer compra) | 316 (Superwall: 322) | Banco e Superwall |
| Valor reembolsado em 30 dias | **US$ 6.674** de US$ 67.714 em compras novas (**10%**), cerca de US$ 1.560 por semana | Superwall |
| Compras com pedido de reembolso à Apple | 425 (12%): 297 concedidos, 100 negados, 28 sem resposta | Banco (`apple_pedidos_reembolso`; 1.450 avisos, várias por pedido) |

Das reembolsadas, **100% tinham desligado a renovação antes**, com mediana de **16 minutos** depois da compra. Só 19% fizeram uma sessão de skincare antes do reembolso. No anual, quem fez sessão nas primeiras 24 h teve **metade do reembolso** (7%, contra 14% de quem não fez).

**Leitura para a receita:** no anual pago na hora, desligar a renovação não tira dinheiro agora; tira a renovação de 2027. O dinheiro que sai agora é o reembolso, e ele vem quase todo do anual, de quem desliga nos primeiros minutos sem ter feito a primeira sessão. O mensal quase não pede reembolso (1%).

---

## 4. As 5 maiores perdas

Base: **836 compras por semana** (média de 17/nov a 14/dez, banco). As perdas se sobrepõem (a mesma pessoa pode estar em mais de uma).

| # | Perda | Pessoas por semana | Como contei |
|---|---|---|---|
| 1 | Não faz a primeira sessão nas primeiras 48 h | **~520** (62%) | Banco, coorte 15/nov–07/dez |
| 2 | Desliga a renovação nas primeiras 24 h | **~315** (38%) | Banco, compras 15/nov–14/dez |
| 3 | Faz a primeira sessão, mas some antes do 7º dia | **~195** (23%) | Banco: 518 das 836 que fizeram sessão em 48 h, sobre a coorte |
| 4 | Pede reembolso | **~77** (9%), cerca de US$ 1.560 | Banco e Superwall |
| 5 | Compra sem conta ligada | **~55** (7%) | Banco: 226 das 3.440 compras sem conta |

**O que eu mudaria no app:**

1. **Primeira sessão (~520).**
   - O último passo do pós-compra leva direto para a sessão de skincare, com "Fazer agora (3 min)". Hoje o "Começar!" dos Exclusivos leva à Home, e a sessão fica a mais dois ou três toques (Home ou Rotina → lista → "Iniciar skincare").
   - Uma primeira sessão curta (só limpeza e hidratante, ou os passos que ela já tem em casa).
   - Se não fizer até 2 h depois da compra, um lembrete do mesmo dia.
   - A 1.71 já tira a trava de horário; isto é o passo seguinte.
2. **Renovação desligada em 24 h (~315).**
   - O app não intercepta o cancelamento (é na Apple), mas o motivo aparece nos dados: quem desliga não viu valor nenhum ainda (4% fizeram sessão).
   - O que muda o número é a perda 1: entregar a primeira sessão e o primeiro resultado nos primeiros 15 minutos.
   - Testar no paywall um anual com menos peso (a diferença de reembolso entre anual e mensal, 11% x 1%, sugere arrependimento do valor cheio). É decisão de monetização: CONFIRMAR COM FELIPE.
3. **Some antes do D7 (~195).**
   - O lembrete chega a 89%+, mas só 15% tocam nas primeiras 48 h. Quem toca faz a sessão (77%).
   - Mudaria o texto e o horário do lembrete: o horário dela e uma segunda chance 1 h depois, com o nome do passo da noite.
   - Mostraria a sequência ("dia 2 de 7") na Home logo nos 3 primeiros dias.
4. **Reembolso (~77, US$ 1.560 por semana).**
   - O mesmo de 1 e 2: no anual, quem fez sessão em 24 h pediu metade.
   - A `apple-notificacoes` já manda à Apple o uso da conta (scans, rotinas geradas e feitas, mensagens do chat). Com pouca sessão feita, a resposta tem pouco a mostrar: 100 pedidos foram negados e 297 concedidos.
5. **Compra sem conta (~55).**
   - Hoje a conta é criada depois da compra e 7% se perdem.
   - Criar a conta com "Entrar com a Apple" em um toque, logo na primeira tela depois da compra.
   - Manter o lembrete de 10 minutos do pós-compra sem conta.

**Para olhar amanhã:** a abertura da Rotina na 1.70 (8 de 20 no mesmo dia, contra 84% a 93% antes).
