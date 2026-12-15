# Pesquisa: geral do app, 25/nov a 09/dez/2026 (foco na 1.67, desde 02/dez)

**Resumo.** A 1.67 está estável: nenhum erro de tela desde 05/12 e funis no mesmo patamar de antes. Os dois problemas novos que mais pesaram vieram de fora do app. Em **07/12, das 9h às 11h**, a OpenAI ficou sem crédito, a análise do onboarding falhou para 231 pessoas e só 35% delas voltaram a tentar. Em **08/12, das 21h às 23h**, a Apple recusou compras de 48 pessoas, com "Não foi possível completar o pedido". Fora isso há sinais menores: a medição de subida de nível quase nunca dispara, o envio de fotos do lote às vezes falha por rede e a foto sem fundo falha em alguns scans. Quase todo login entra numa conta sem onboarding: é comportamento de uso, não bug.

- **Fontes:** Mixpanel (projeto 4009822) e Supabase só leitura (`erros_app`, `ia_custos`, `product_scans`, `rotina_lotes`, `rotina_eventos`, contas, chat, Minha rotina) e logs das Edge Functions. Horários do Mixpanel no fuso do projeto (Brasília, conferido pelos logs).
- **Filtro:** sem internos (evento, perfil e os 2 e-mails de `EMAILS_INTERNOS`). Contagens em pessoas, salvo onde diz "eventos".
- **Versões:** 1.67 (5) desde 02/12; em 08/12 eram 4.912 pessoas na 1.67, 21 na 1.66 e 1 na 1.65.
- **Código:** não li código para estes achados; as causas abaixo vêm dos dados e dos logs.
- **Não deu para medir:** idioma (não há propriedade de idioma nos eventos, e o inglês está desligado no app) e tempo em tela (o `Screen Viewed` não tem duração). No lugar de "saiu em poucos segundos", olhei telas abertas muitas vezes pela mesma pessoa.
- **Já conhecidos:** os itens da lista do pedido não são repetidos aqui.

## Bugs novos

| # | O que acontece | Evidência | Gravidade | Provável causa | App ou servidor |
|---|---|---|---|---|---|
| 1 | Em 07/12, das 9h às 11h, a análise da selfie no onboarding falhou com "Erro ao analisar a foto". Scans de produto, de rosto no app, SOS e chat também falharam | 231 pessoas com HTTP 502 na `analise-rapida` (logs: 2.384 respostas 502 entre 9h30 e 11h30); 15 pessoas no scan de produto; 8 no scan de rosto do app; 6 no chat. Das 231, só 82 completaram o scan depois e 6 compraram (normal ~7% de quem abre a câmera). Perda estimada: cerca de 8 a 10 compras | Alta (aconteceu; pode repetir) | Logs: "You have no credits remaining" da OpenAI, no mesmo dia em que a Anthropic também estava sem crédito, sem reserva que funcionasse | Servidor / conta da OpenAI. Falta alerta de crédito |
| 2 | Em 08/12, das 21h às 23h, a compra falhou na folha da Apple | 170 falhas de 48 pessoas em 2 h (o normal é 5 a 15 por dia). `erro_detalhe` = "Não foi possível completar o pedido" nos dois paywalls. Compras caíram de ~20/h para 4 a 9/h | Média | Instabilidade da App Store ou do Superwall nesse horário (o app só repassa o erro) | Externo. Conferir o status da Apple e o painel do Superwall para 08/12 21h |
| 3 | A medição de subida de nível quase nunca dispara | `nivel_subiu`: 2 pessoas em 20 dias, com 116 a 171 cartas raspadas e 287 a 373 skincares por dia | Baixa (medição) | Pelo tracking-plan, o evento só sai ao raspar carta. No modo pontos, o nível sobe com o skincare, sem carta | App (medição) |
| 4 | O envio das fotos do "Montar minha rotina" falha por rede | `lote_erro` etapa `envio`: 30 pessoas em 02 a 09/12, quase tudo "Network request failed"; mais 3 com erro do servidor e 5 no teto do dia | Baixa (cerca de 3% dos lotes) | Rede da usuária durante o upload; precisa conferir se a fila tenta de novo depois do 2º erro | App |
| 5 | A foto sem fundo falha e o produto aparece com a foto original | Supabase: 49 scans desde 02/12 (21 "conversão WebP: HTTP 400", 21 "Object not found", 4 erro 520) | Baixa | A conversão de imagem do Storage recusa ou não acha o arquivo temporário | Servidor |
| 6 | 4 contas pagas fizeram onboarding e scan, mas estão sem Minha rotina | Supabase, contas criadas desde 02/12 | Média | Pode ser o "Carregando…" infinito já conhecido; não conferido conta a conta | A confirmar |
| 7 | O vigia da pilha ainda precisa consertar a tela "em folha" | `nav_folha_reparada`: 1 a 4 pessoas por dia na 1.67 | Baixa | Algum caminho ainda empilha uma 2ª cópia do app; o vigia conserta | App |

## Comportamento e UX (não são bugs)
- **Login em conta vazia:** de 02 a 09/12, 504 dos 527 logins (96%) entraram numa conta sem onboarding (`login_sem_onboarding`), 294 por Apple e 232 por Google. Quase todos são pessoas novas tocando em "Já tem conta? Entrar". Depois seguem pela tela rosa e pelo onboarding, sem travar. Cadastro por e-mail é raro: 78 de 1.404.
- **Contas sem nada:** 521 contas criadas desde 02/12 não têm respostas, scan nem assinatura (Supabase). É o mesmo fenômeno; ligado ao item de LGPD do `em-aberto.md`.
- **"Agora não" repetido:** na pergunta "Você já tem uma assinatura", a mesma pessoa tocou em "Agora não" até 12 vezes (cerca de 4 a 7 pessoas por dia). Confirma o item "Agora não só vibra" que está no `em-aberto.md`, fora da sua lista.
- **Queda de volume em 09/12 à tarde:** câmera aberta e paywall caíram para 1/4 depois das 13h, mas o `first_open` caiu junto, e as taxas seguem iguais. É menos gente chegando (anúncios), não erro.
- **Luna (desde 15:37 de 09/12):** da câmera ao resultado, o scan de produto converteu igual ao de antes (cerca de 85 a 90%), e o scan de rosto também. A `analise-rapida` dobrou de tempo (mediana de 1,8 s para 3,6 s) e a análise depois da compra foi a 14,6 s de mediana (p90 22,7 s). Ainda são poucas horas de dado.
- **Reembolsos em alta:** o evento `Refund` (servidor do Superwall) subiu para 29 a 31 por dia em 07 e 08/12, contra 6 a 16 por dia antes. Em proporção das assinaturas iniciadas, foi de ~10% para ~15%. Vale olhar no Superwall por produto e por motivo.
- **Convite de grupo cresceu:** códigos digitados foram de 5 a 12 por dia para 31 a 67, e contas de convidada de 2 a 8 por dia para 21 a 32 desde 06/12. Não é erro.

## Funis (pessoas)

| Etapa | 29/11 | 02/12 (1.67 entrando) | 05/12 | 07/12 | 08/12 | 09/12 até ~20h |
|---|---|---|---|---|---|---|
| Abriu a câmera do scan (`camera_aberta`) | 2.320 | 2.524 | 4.187 | 3.660 | 3.714 | 1.503 |
| Scan pronto / câmera | 96% | 95% | 95% | **90%** (falta de crédito) | 95% | 95% |
| Paywall / scan pronto | 90% | 89% | 90% | 90% | 90% | 88% |
| Compra / paywall | 6,8% | 4,3% | 7,4% | 6,6% | 6,5% | 7,5% |
| Cadastro / compra | 92% | 100% | 95% | 107% (convidadas) | 113% (convidadas) | 106% |
| Skincare concluído / iniciado | 90% | 94% | 92% | 92% | 91% | 86% |
| Resultado do produto / câmera do produto | 89% | 94% | 91% | 92% | 89% | 89% |

- **Antes e depois de 07/12:** só o 07/12 sai do padrão, por causa da falha de crédito; nos outros dias as taxas se mantêm.
- **02/12, dia da troca de versão:** a compra sobre o paywall caiu para 4,3% e voltou a 6% a 7% em 03 e 04/12.

## Eventos que pararam ou mudaram de volume
- **`erro_tela`:** 0 desde 05/12. Toda a 1.67 está sem erro de tela, também no `erros_app`. Até 04/12, eram 41 pessoas na 1.65 e na 1.66, todas na aba Rotina (crash já conhecido). A 1.67 tem o registro ativo e a permissão do banco está certa, então o zero deve ser real.
- **`nivel_subiu`:** quase nunca dispara (achado 3).
- **`sos_erro`:** caiu de 15 para 0 por dia.
- **`cortesia_aviso_visto`:** vem caindo, como esperado.
- **Sumiram por decisão:** `food_scan_failed`, `boas_vindas_tela` e `share_salvo_galeria`.
- **`product_scan_failed`:** 0 fora de 07/12.
- **Chat:** erro de resposta em 1 a 6 pessoas por dia, quase todo de rede; o pico de 6 por HTTP foi em 07/12.

## Os 5 mais urgentes
1. **Alerta de crédito e reserva entre provedores de IA (achado 1):** a falta de crédito simultânea derrubou o onboarding por 2 h. Servidor e financeiro.
2. **Contas pagas sem rotina (achado 6):** conferir as 4 uma a uma.
3. **Falha da Apple em 08/12 (achado 2):** confirmar se foi da Apple ou do Superwall, e se as 48 pessoas conseguiram comprar depois.
4. **Reembolsos subindo:** olhar no Superwall por produto e motivo.
5. **Medição de nível (achado 3):** sem ela não dá para medir a gamificação. Próxima build.
