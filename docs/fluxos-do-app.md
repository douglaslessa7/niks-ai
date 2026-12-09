# Fluxos do app

Conferido no código do `newdesign3` em 01/dez/2026, versão 1.67 (5). Itens "no servidor" foram lidos em produção na mesma data. Nada foi reexecutado no aparelho para escrever isto.

## Abertura e portão

`app/index.tsx` não tem interface, só decide o destino:

- sem sessão: pede a permissão de rastreamento (ATT) e vai para a abertura; se há compra pendente confirmada, volta ao pós-compra;
- com sessão: retoma o pós-compra se parou no meio, senão vai para a Home e o guard decide.

Ordem do guard (`app/(app)/_layout.tsx`): sessão → versão mínima → nome (`NameCapture`) → assinatura → convidada → sem assinatura. Quem não assina cai em `sem-grupo` (ex-convidada), `conta-sem-onboarding` ou no paywall.

Links externos passam por `app/+native-intent.tsx`. Telas de câmera, scan, share, foto e cadastro não abrem por link. **Tela nova em `(scan)`, `(share)` ou `(foto)` precisa entrar em `SEM_LINK`.**

Login por Apple, Google e e-mail. Apagar conta usa a função `delete-account`.

## Onboarding (antes da compra)

abertura (vídeo) → nome → código de grupo (só com o modo convidada ligado) → objetivo → transformação → evolução → nascimento → queixas (até 3) → mapa do rosto → preparação → câmera → analisando → carta (2) → solução → seu caminho (pode pedir avaliação da App Store, só Brasil) → perguntas → demo de scan → horário → notificações → comunidade → rotina pronta → paywall.

- Perguntas: tipo de pele, sol, protetor, ácidos, maquiagem, gravidez, isotretinoína, alergia, orçamento. O tipo de pele (Oleosa, Mista, Normal, Seca, Não sei) grava `skin_type`, como a tela antiga `skin-type`, que segue órfã; vai para `users.tipo_pele` e para a análise completa. Fica fora da numeração do funil (passo 0), como isotretinoína e orçamento.
- O consentimento de IA fica dentro da câmera.
- Antes da compra só roda `analise-rapida`. Análise completa e rotina vêm depois.
- São números fixos, não calculados: 40% e 30% das cartas, "200 mil" e os passos da rotina pronta.
- O funil tem 30 passos (`OB_STEPS`). O 23 nunca é emitido.

## Paywall

Ver [monetizacao.md](monetizacao.md).

## Pós-compra

Um só fluxo para todas, sem flag (`INICIO_DO_POS_COMPRA` em `lib/paywallFlow.ts`):

pc-boas-vindas → pc-criar-rotina → (pc-camera) → pc-gerando → pc-rotina-pronta → pc-foto → pc-projecao → bv-pacto → pc-recompensa → pc-sequencia → pc-tudo-pronto → pc-exclusivos.

- Saída: sem conta vai ao cadastro e depois a `loading-rotina`; já logada vai direto a `loading-rotina`; ex-convidada vai à Home e abre um scan novo.
- Produtos de casa: cada foto é identificada na hora; +20 pontos por produto reconhecido e único, até 7. A fila de envio vale 7 dias.
- Retomada: volta à tela em que parou. A ex-convidada nunca retoma. Limite real em [em-aberto.md](em-aberto.md).
- Lembrete local 10 minutos depois, só sem conta e com permissão já dada.

## Convidada e grupos por código

Ligado no servidor (`grupos_config.convidada_ligada`). A convidada entra com o código `NIKS-XXXXXX`, faz o mesmo onboarding, vê o paywall dela e, se não assinar, cria conta e vai para o grupo.

- Pode: Home, grupos, check-in, conquistas, caminhada, carta, perfil.
- Travado com cadeado: abas Rotina e Produtos, skincare, espinha, scans, chat, progresso, criar grupo, compatibilidade do produto da amiga. São travas de interface; só criar grupo tem trava no servidor.
- Ex-convidada é quem assinou pelo cadeado.

## Dentro do app

**Navegação.** Seis abas (`home`, `protocolo`, `recomendacao-produtos`, `grupos`, `niks-chat`, `perfil`). A barra mostra Casa, Rotina, Produtos e Grupos. Chat abre pela Home e pela espinha; Perfil, pela foto da Home e pela engrenagem de Grupos. Telas secundárias são pilha nativa. Liquid Glass no iOS 26.

**Home.** Herói do skincare, missões, pontos do dia, "Pra você" (espinha, scan, chat, progresso, produto, conquistas), grupo e produtos. O botão de skincare só acende na janela do horário dela.

**Rotina.** A ideal (`protocolos`) é só leitura e nasce na compra, é refeita uma vez no primeiro scan dentro do app e quando a aba abre sem rotina. A Minha rotina (`minha_rotina_passos`) é a que ela edita. A sessão vai de `/skincare` a `/skincare-sessao`, check-in e carta ou pontos. Horários só se editam no Perfil. O banco tira contraindicações antes de gravar (ver [servidor](servidor-e-funcoes.md#trava-de-contraindicação)).

**Lote.** Monta a rotina com até 7 produtos de casa, um lote por dia. Entradas: primeira opção do chat, tutorial da Rotina, atalho do guia e os botões "Refazer minha rotina" (Rotina) e "Montar minha rotina com o que eu tenho" (Estante) (`MontarComOQueTenho`, branch `feat/botao-montar-rotina`). Com o S2 no ar e conta do gravador, o botão oferece antes "Usar o que já está na estante", que volta como proposta (`rotina-proposta`). Só a frente do produto.

Com o gravador único ([servidor](servidor-e-funcoes.md#gravador-único-da-minha-rotina); no branch `feat/rotina-gravador-unico`, ainda não publicado):

- Só para contas liberadas na chave `rotina_config.gravador`.
- O motor decide também com o que ela marcou "Tenho" na estante (toque dela ou foto de lote), não só com as fotos do lote.
- O que ela criou ou pediu no chat fica na rotina.
- Se ela mudou a rotina enquanto o lote montava, a montada vira proposta (só na build nova; a antiga aplica direto).
  - Título "Montamos uma nova rotina para você" (quando aplica direto, continua "Sua rotina está pronta"); texto "Montamos uma rotina com {{usados}} dos seus {{total}} produtos. Sua rotina atual não foi alterada."
  - Botões: "Usar a nova rotina" e "Manter a atual". "Manter a atual" registra a recusa e fecha; o X fecha sem decidir.
  - Erro ao aplicar: "Não deu certo. Tentar de novo". Textos do Felipe (09/dez).
- "Tenho em casa", "Já comprei" e "Comprei de novo" gravam a marca dela (`marcado_em`). Produto que entra na estante sozinho, ao ser posto num passo, não grava.
- Recomendado do catálogo posto num passo entra na estante como "Quero comprar" (antes virava "tenho" sozinho). Vira "tenho" quando ela toca "Já comprei". Se já estava na estante, fica com o status que tinha.
- A fila do pós-compra manda a data das fotos. Se a rotina dela mudou depois disso, também vira proposta.
- Sem rotina ainda, aplica direto.
- A tela do lote lista só os produtos fotografados. Os da estante entram na Minha rotina sem aparecer ali.

**Produtos.** Estante (tenho, quero, acabou), recomendados por passo, escaneados, faixa de preço por marca e aviso de troca de produto.

**Scan de produto.** Câmera, Share Extension e Action Extension (só iOS). A nota considera só a pele dela; a rotina entra num segundo bloco. Nota estável (no branch `feat/scan-nota-estavel`, ainda não no ar): o mesmo produto com o mesmo perfil volta com a análise guardada por 90 dias. O app ainda não tem como pedir uma análise nova.

**Scan de pele.** Três fotos com giro, uma vez a cada 7 dias. A trava é só no app. Exceções decididas no servidor: poder de scan antecipado, contas de teste e `contas_scan_ilimitado`.

**SOS espinha.** Foto, orientação com os produtos dela, conversa de acompanhamento. 5 por dia. Aviso de dermatologista desligado.

**Chat.** Texto, até 5 fotos, proposta de mudança de rotina em cartão que ela aprova. A NIKS nunca diz que alterou a rotina; quem confirma é o servidor.

**Check-in.** Assinante faz pelo fim do skincare; convidada, pelo botão do grupo. Foto moderada antes de publicar.

**Grupos.** Mural, duelo, ranking, jornada, convite, produto compartilhado, denúncia, bloqueio. Até 100 pessoas. Campeã definida segunda às 04:05; empate premia todas.

**Compartilhar score.** Colagem e adesivo, só pela tela de progresso.

**Avisos.** Lembretes da rotina são locais (manhã, noite e "ainda dá tempo"). Do servidor: grupo, falta você, espinha, scan disponível, lote, denúncia, resumo diário.

**Editar perfil** (Perfil › "Seu perfil de pele"; branch `feat/editar-perfil`, com a pergunta do tipo de pele). Todas as respostas do onboarding numa tela, com as mesmas opções e valores gravados: gestação primeiro, tipo de pele, preocupações (até 3), alergia e reação (com "qual ativo"), isotretinoína, sol, protetor, ácidos, maquiagem e orçamento. Ao salvar, grava em `users`, relê para conferir e classifica a mudança (`lib/perfilRestricao.ts`):
- mais restritiva (gestação, tentante, amamentando, isotretinoína, pele sensível, reação nova): refaz a rotina sem perguntar e mostra o que saiu e por quê (pedido S3 ao servidor). Enquanto `REFAZER_NO_SERVIDOR` (`lib/refazerRotina.ts`) estiver `false`, só confere os passos com a regra de aviso do app e mostra os que pedem cuidado (nada é gravado);
- menos restritiva ou outra resposta: pergunta "Quer refazer sua rotina?"; sim abre a proposta (S2) ou, sem o S2, o lote com fotos.
- A tela `rotina-proposta` mostra a rotina refeita pelo servidor: proposta com os textos aprovados do lote, "Da sua estante" no produto dela e "Ficaram de fora". Textos novos PROPOSTO.

**Suporte.** Só pelo e-mail do NIKS (Perfil). Planejado: chat no app para a usuária falar com a equipe (ver [servidor](servidor-e-funcoes.md#suporte-planejado)).

**Idiomas.** Português e inglês. Qualquer idioma do celular que não seja português vira inglês.

**Erros.** ErrorBoundary na raiz e por aba, tabela `erros_app`, evento `erro_tela`.

## Regras de jogo

Valores de `cartas_config`, lidos em produção. Mudam sem deploy.

| Ação | Pontos |
|---|---|
| 1º skincare do dia | 10 a 50 |
| 2º skincare | 15 a 30 |
| Check-in no grupo (1 por dia) | 10 a 20 |
| Produto no grupo | 10 a 20 |
| Scan de rosto (a cada 7 dias) | 40 a 60 |
| 4 desafios | 20, 20, 30, 30 |
| Boas-vindas | 100 + 20 por produto, até 7 |

- Raridade multiplica por 3 (marcos de 7, 14 e 30 dias, campeã, dia 7 e 10% de sorte). Pontos em dobro multiplica por 2 por 2 dias.
- No modo pontos (o app manda `regras: 3`) só existem cartas de poder: proteção de sequência e pontos em dobro.
- O dia vira às 04:00 (Brasília).
- Níveis, só status: Bronze 1–3, Prata 1–3, Ouro 1–3, Diamante 1–3, NIKS. Curva: 0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3300, 4300, 5600, 7400.
- O nome na tela é sempre "NIKS Points".
- Medalhas das conquistas: "em breve".

## Escondido, desligado ou sem entrada

| Item | Situação |
|---|---|
| Refeição | **Aposentada.** `MOSTRAR_REFEICAO = false`; `analyze-food` sem crédito do Gemini; nenhum scan nos 30 dias até 01/dez |
| Alarme | **Pausado, volta em breve.** Tela no repo, sem navegação; hoje só liga e desliga uma chave local |
| Dica do dia | **Pausada.** Tela e catálogo no repo, sem navegação |
| Aviso de dermatologista (SOS) | `MOSTRAR_AVISO_DERMATOLOGISTA` e `MOSTRAR_DERMATOLOGISTA` em `false` |
| Checklist e guia antigos da Rotina | Mortos por `CAMINHO_UNICO = true` |
| Carta da idade | `CARTA_IDADE_NO_ONBOARDING = false` |
| Sentry | Sem `EXPO_PUBLIC_SENTRY_DSN` |

Telas órfãs: `(app)/skin-result`; em `(scan)`: `camera-multi`, `loading`, `results`, `rate-us`; em `(onboarding)`: `bv-entrou`, `bv-rotina`, `bv-foto`, `bv-projecao`, `bv-recompensa`, `bv-sequencia`, `bv-nivel`, `rotina-pronta`, `plan-preview`, `compromisso`, `apresentacao`, `aviso-lembretes`, `permitir-notificacoes`, `empatia`, `entendi`, `ola`, `prazer`, `seus-dados`, `idade-pele`, `transicao-rotina`, `horario-rotina`, `social-proof`, `goal-validation`, `pregnancy`, `allergies`, `allergies-detail`, `skin-type`, `sun-exposure`, `hydration`, `hydration-sleep`, `sleep`, `skincare-routine`, `skincare-routine-detail`.

## Outras flags do app

`true`: `PERGUNTA_ASSINATURA_LIGADA`, `IDENTIFY_LIGADO`, `INGLES_LIGADO`, `VIDRO_NAVBAR`, `BORDA_NO_VIDRO`, `GROW_SHELVES`, `SHOW_ADD_SLOT`. `false`: `SKINCARE_SEMPRE_DISPONIVEL`, `CARTA_ALERTA_SEM_NUMERO`, `DEPOIMENTOS_SAO_PROVISORIOS`, `PILL_PINK`. `PULAR_PAYWALL` só em desenvolvimento. Session Replay do Mixpanel: 40% das sessões reais, imagens mascaradas.

## Android

**Pausado**, ainda não está ativo. Preparado em parte: sem Share Extension, sem login Apple, sem módulos nativos de câmera. As 6 assinaturas de Android no banco são de antes de 03/nov.

## Design

Fonte: Claude Design. Os projetos Figma Make são históricos. Cor principal `#FF5EA8`, fonte do sistema (SF Pro), estilos com `StyleSheet`. Kit do onboarding em `components/onboarding/kit.tsx`.
