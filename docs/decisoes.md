# Decisões

Só a decisão que vale hoje, com a data e o motivo. Quando uma for revertida, troque a linha. "Motivo não registrado" quer dizer que nem o README antigo nem o código dizem o porquê: complete, não deduza.

## Produto e jogo

| Data | Decisão | Motivo |
|---|---|---|
| 09/dez/2026 | Gravador único para todas as contas (22:44 UTC), com o vigia desligando a chave se aparecer erro, lote com erro ou proposta | Pedido do Felipe; 701 contas sem erro desde 17:50 |
| 09/dez/2026 | Reação no lote com a regra da régua: sem "forte" escrito, sai só o ingrediente e a família entra com ressalva | Mesma regra do scan e da recomendação; reação a glicólico tirava todo AHA |
| 09/dez/2026 | Estante, o que ficava sem passo: micelar e óleo de limpeza dela entram como pré-limpeza da noite; esfoliante 1x por semana à noite, numa noite sem ativo forte, e fora na gravidez/amamentação/tentante com ácido, barreira fragilizada, pele sensível e acne inflamada (com o motivo); máscara 1x por semana à noite; segundo creme de olhos fora, com "Você já usa o [produto] para isso." | Usar o máximo do que ela tem sem somar irritação: o esfoliante semanal numa noite sem outro forte não soma ao limite de 2 fortes |
| 09/dez/2026 | Etapa 4 (rotina a partir da estante; estabilidade: o produto dela que já está no passo fica, salvo outro dela que trate a preocupação principal e ele não; sérum dela sem passo entra como sérum extra ou em dias alternados sem tirar dias do plano): conta como produto dela, nesta ordem, (B) o produto num passo que ela montou (à mão, chat, scan avulso), (A) foto de lote/pós-compra ou marcado por ela, (C) "tenho" vindo de scan dela sem marcação, só em estante de até 40 itens "tenho" e, sem lista de ingredientes, só em passo básico. O "tenho" vindo do catálogo sem marcação não conta. Ativo forte sem lista nunca entra. Dois produtos dela no mesmo papel: o de prioridade maior, depois o critério do `casa.ts`; o outro sai com "Você já usa o [produto] para isso." | A build da loja não grava a marcação do "Tenho em casa"; o "tenho" do catálogo é quase sempre o recomendado posto num passo (ela queria comprar). O scan sem marcação pode ser de loja (caso Azelan), por isso fica atrás e não vira tratamento sem lista |
| 09/dez/2026 | Recomendado do catálogo posto num passo da rotina entra na estante como "Quero comprar" até ela tocar "Já comprei" | Virava "tenho" sozinho: ela não tem o produto |
| 09/dez/2026 | Produto dela com prioridade no lote e passo em dobro por categoria: passo dela e passo do motor do mesmo período e da mesma categoria (limpeza, demaquilante, tônico, hidratante, protetor, olhos) ou de mesmo nome viram um só, o dela se tiver produto dela, senão o do motor. Séruns diferentes convivem. Passo de scan avulso conta como dela. Produto que ela pôs num passo dela conta como marcado; produto que o motor deixou de fora por segurança fica no passo dela com o motivo visível. Demaquilante separado da limpeza; água termal, bruma, máscara, essência, labial e protetor em pó sem categoria (só pelo nome) | O lote trocava o produto dela por um do catálogo só pelo nome igual, e passos de mesmo papel com nomes diferentes (Hidratante × Hidratante Leve) ficavam em dobro. Dupla limpeza é do motor; os outros são passos à parte |
| 09/dez/2026 | Gravador único: toda troca da Minha rotina passa pela `aplicar_rotina`, com versão, atrás de uma chave (primeiro uma conta interna, depois todas). O lote e a fila da compra viram proposta quando a rotina mudou depois da base deles, só na build que mostra a proposta ("Usar a nova rotina" ou "Manter a atual"); na build antiga e sem rotina, aplicam direto. Até a etapa 4, o lote usa o que ela marcou "Tenho" ou fotografou (não o "tenho" automático) e preserva o que ela criou e o que pediu no chat | Etapa 1 do plano: o lote apagava os passos dela e as gravações não tinham versão nem base. Build antiga não mostra proposta. "Tenho" automático não quer dizer que ela tem |
| 09/dez/2026 | Busca da lista de ingredientes na internet: Haiku; sem conta da Anthropic, `gpt-6-luna` com a busca web da OpenAI (`ingredientes-busca` em `ia_modelos_config`), `gpt-5.4-mini` de reserva. Teto de 100 buscas por dia e US$ 3 por dia só para a reserva. Mesmas regras do texto e mesma conferência do código | Sem a Anthropic desde 07/dez, nenhuma lista nova entrava. No piloto (30 produtos com lista conferida), o luna achou 63%, sem nenhuma lista de outro produto, a US$ 0,023 por busca |
| 09/dez/2026 | Identificação do produto no scan: Haiku; sem resposta, `gpt-6-luna` (liberado aos poucos por `ia_modelos_config`) com o `gpt-5.4-mini` de reserva | No teste, o luna acertou marca e nome em 87% e o mini em 75%, e o luna é mais barato. Sem identificação, o scan perde a lista de ingredientes e a nota estável |
| 09/dez/2026 | Scan de produto com nota estável: o mesmo produto, da mesma usuária, com o mesmo perfil (respostas, flags de segurança, reações, último scan de pele, idioma), nos últimos 90 dias, devolve a análise guardada sem chamar a IA. O servidor aceita pedido de análise nova (`novaAnalise`), sem botão no app por enquanto. A rotina não entra na comparação: a decisão de rotina é conferida de novo contra a rotina de hoje | Em 30 dias, 71% dos scans repetidos do mesmo produto (mesma pele) saíram com outra nota, até 70 pontos de diferença, e 16% com outro veredito |
| 09/dez/2026 | A rotina passa a ser montada a partir da estante ("Tenho" e fotos do pós-compra), com um só gravador. A rotina ideal sai da tela. O esqueleto (o que entra, período, ordem, dias) é 100% código; a IA só escreve os textos. A primeira rotina da compra é aplicada direto, com "Montamos com X dos seus Y produtos" e "Ficaram de fora". Começa pelas etapas 0 e 1 do [plano](plano-rotina-estante.md) | Análise de 09/dez: rotina que não usa os produtos de casa, sobrescritas e nota instável |
| 08/dez/2026 | Scan de produto: o motor decide a segurança nos dois sentidos. Alerta de gravidez, isotretinoína, barreira ou vermelhidão sem base no motor vira "pode usar" 80 | A IA de reserva dava "evitaria" sem base (06/dez: niacinamida 10% para tentante recebeu 35) |
| 08/dez/2026 | Recorte do scan de produto sempre da foto nova, sem reaproveitar o de um scan anterior | Quem escaneava de novo continuava vendo o recorte antigo |
| 01/dez/2026 | Refeição aposentada | Gemini sem crédito, pouco uso |
| 01/dez/2026 | Alarme pausado (volta em breve); Dica do dia pausada | Motivo não registrado |
| 01/dez/2026 | Suporte só por e-mail; chat no app planejado | A usuária vai falar direto com a equipe |
| 01/dez/2026 | Pós-compra retoma na tela em que parou; cadastro continua no fim; ex-convidada não retoma | Compradoras que não viravam conta; a retomada levava a ex-convidada ao fluxo errado |
| 30/nov/2026 | Ponto só por produto de casa reconhecido e único, até 7 | Contava foto, não produto |
| 24/nov/2026 | 40% e 30% fixos nas cartas do onboarding | Pedido de produto; não vêm de dado da usuária |
| 23/nov/2026 | Ácido glicólico leve não bloqueia a família inteira | Motivo não registrado |
| 23/nov/2026 | Avaliação no onboarding só no Brasil, com chave | Motivo não registrado |
| 22/nov/2026 | Onboarding obrigatório para conta sem onboarding; assinante entra sempre | Decisão de produto; quem usa "Entrar" sem onboarding não ia ter respostas nem scan |
| 19/nov/2026 | Motor v2 para contas novas; no lote, o produto de casa vem primeiro | Motivo não registrado |
| 18/nov/2026 | Nota do produto só pela pele; rotina em bloco separado; foto só da frente | Motivo não registrado |
| 16/nov/2026 | Salicílico fora da gravidez; medicamento nunca é recomendado | Segurança (bateria de 26 cenários) |
| 16/nov/2026 | Água sai e isotretinoína e orçamento entram nas perguntas | Alimentar o motor da rotina |
| 14/nov/2026 | Modo convidada ligado para todas | Pedido do dono depois dos testes no iPhone |
| 13/nov/2026 | Convidada não cria grupo (trava no servidor) | Pedido do produto; antes só o app travava |
| 12/nov/2026 | Modo pontos: skincare dá ponto direto; carta só de poder | Pedido do produto |
| 10/nov/2026 | Faixa de preço por marca, obrigatória | Motivo não registrado |
| 09/nov/2026 | "Iniciar skincare" travado pelo horário | Fim do modo de teste para o lançamento |
| 09/nov/2026 | Avatar só com foto escolhida, nunca foto de scan | Consentimento e moderação |
| 08/nov/2026 | Aviso de dermatologista desligado no SOS | Pedido do produto |
| 08/nov/2026 | Quatro desafios; medalhas como níveis | Motivo não registrado |
| 07/nov/2026 | Compromisso sai do onboarding (fica no pós-compra) | Pedido do produto |
| 06/nov/2026 | Análise completa só depois da compra | Cerca de 93% do custo era de quem não comprava |
| 05/nov/2026 | Caminho único do skincare; check-in opcional | Pedido do produto |
| out/2026 | Minha rotina separada da ideal; a ideal só muda no primeiro scan do app | Motivo não registrado |
| out/2026 | Scan do app: 3 fotos, a cada 7 dias; galeria fora | Motivo não registrado |
| out/2026 | OAuth do Mercado Livre não será feito agora | O OAuth exige renovar token no servidor; a WebView invisível é o plano vigente |

## Assinatura

| Data | Decisão | Motivo |
|---|---|---|
| 01/dez/2026 | Cupom de influenciadora aposentado | Não é mais usado |
| 01/dez/2026 | RevenueCat fica como reserva legada, sem mudanças. Não é mais pago nem fonte principal (nov/2026) | Decisão do dono; a remoção foi preparada e arquivada (PR #7) |
| 01/dez/2026 | Trava de assinatura nas IAs continua só avisando | Motivo não registrado |
| 01/dez/2026 | Versão mínima 1.66 | 1.365 usuárias presas na 1.65 |
| 28/nov/2026 | Convidada no mesmo funil: anual 149 e mensal, com downsell | Motivo não registrado |
| 26/nov/2026 | Compra não confirmada espera 30 s pelo servidor | O aparelho às vezes não confirma a compra feita |
| 19/nov/2026 | Responder reembolso da Apple no próprio servidor | Motivo não registrado |
| 09/nov/2026 | Compra só muda de conta com compra ou restauração na sessão | Incidente de transferência indevida |
| 08/nov/2026 | Portão Superwall → servidor → RevenueCat | Motivo não registrado |
| out/2026 | Cadastro só com assinatura confirmada; sem restauração automática | Restauração automática dava acesso com assinatura antiga do Apple ID |
| out/2026 | Usar o evento `transactionAbandon` | O placement exige plano pago |

## Técnica e processo

| Data | Decisão | Motivo |
|---|---|---|
| 09/dez/2026 | `gpt-6-luna` no scan (depois do Sonnet), nas análises de pele e na análise rápida, com `gpt-5.4-mini` de reserva e liberação gradual por `ia_modelos_config` (10% primeiro). Chat, motor da rotina, recomendação e identificação ficam como estão | Teste de 09/dez: qualidade igual ou melhor que o mini, custo ~7× menor. Tempo maior (p90: scan 17 s, rosto 26 s, rápida 6 s), por isso o tempo-limite com reserva |
| 01/dez/2026 | Design só no Claude Design; Figma Make é histórico | Decisão do dono |
| 01/dez/2026 | `motor-teste` era temporária: a apagar | Decisão do dono |
| 01/dez/2026 | Oficial é o `newdesign3` do GitHub, na pasta `~/Developer/niks-ai`; uma sessão gera builds por vez; worktrees são temporárias | Builds de bases diferentes |
| 01/dez/2026 | Quem aprova textos e publicações é o Felipe | Decisão do dono |
| 01/dez/2026 | Android pausado | Ainda não está ativo |
| 01/dez/2026 | Trava de contraindicação no banco; perfil incompleto conta como gestante | Caso de suporte de 30/nov |
| 01/dez/2026 | Docs curtos por assunto no lugar do README único | O README tinha 1 MB e estava desatualizado |
| 23/nov/2026 | Todo custo de IA em `ia_custos`, separado por parte | Saber onde se gasta |
| 10/nov/2026 | Versão em 2 partes; abas + pilha nativa | "1.0.60" virava "1.060" |
| 20/out/2026 | Claude no chat e no produto, gpt de reserva; projeto fora do iCloud | Nome estável evita cards duplicados; o iCloud travava os builds |
| 12/out/2026 | Lembretes locais no lugar dos crons | Push em massa falhava |
| 14/out/2026 | Sem ARKit | Recusa da Apple |
| 16/out/2026 | `NSPrivacyTracking: false` | Recusa ITMS-91064 |
| set/2026 | React Native compilado do fonte | O binário pronto não linka o dev client |
| out/2026 | SDK do Expo alinhado só em parte | `--fix` sobe o React Native |
