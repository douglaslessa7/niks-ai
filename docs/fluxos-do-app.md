# Fluxos do app

Conferido no código do `newdesign3` em 01/dez/2026, versão 1.67 (5). Itens "no servidor" foram lidos em produção na mesma data. Nada foi reexecutado no aparelho para escrever isto.

## Abertura e portão

`app/index.tsx` não tem interface, só decide o destino:

- sem sessão: pede a permissão de rastreamento (ATT) e vai para a abertura; se há compra pendente confirmada, volta ao pós-compra;
- com sessão: retoma o pós-compra se parou no meio, senão vai para a Home e o guard decide.

Ordem do guard (`app/(app)/_layout.tsx`): sessão → versão mínima → nome (`NameCapture`) → assinatura → completar perfil → convidada → sem assinatura. Quem não assina cai em `sem-grupo` (ex-convidada), `conta-sem-onboarding` ou no paywall. Se a leitura da sessão ou da assinatura falhar (1.70 (1)), aparece "Não deu para abrir esta tela" com "Tentar de novo" e "Falar com o suporte", e o erro vai para `erros_app` com a tela `portao`. Erro nunca libera o acesso. Antes, a tela ficava em branco.

**Completar perfil** (build 1.70 (1); `lib/completarPerfil.ts`): a assinante sem resposta de gravidez (mesmo com queixas) não chega à Home. Vale nos dois ramos do guard (assinatura confirmada agora ou já nesta sessão), então cobre login, app já logado, compra retomada e "Restaurar compra"/"Usar nesta conta".
- Antes de decidir, as respostas do onboarding que ficaram no aparelho vão para a conta (`lib/respostasDoAparelho.ts`), só se a conta não tem gravidez e foi criada depois da primeira resposta (conta mais antiga pode ser de outra pessoa no aparelho), com até 30 dias. A compra pendente já ligada a esta conta também vale.
- Faltando a gravidez, abre `(completar)/completar-perfil`: "Falta só um pouco pra sua rotina ficar certa pra você" e as perguntas que faltam, com as telas do onboarding (`PerguntaEscolhaTela` e `AlergiaQual` de `(scan)/pergunta`, `TipoPeleTela`, `QueixasTela`, `IdadeTela`): gravidez (sempre), tipo de pele, queixas, idade, alergia (+ "qual ativo", só com reação) e isotretinoína. As outras só aparecem sem resposta na conta.
- No fim, `completar-salvando` grava só essas colunas (`update` no `id`, `lib/gravarPerfil.ts`) e relê. Na 1.70 e na 1.71 (1) era `upsert`, que esbarrava no NOT NULL de `users.email` e nunca gravou; consertado na 1.71 (2). O mesmo vale para as respostas do aparelho gravadas pela compra pendente (`lib/respostasDoAparelho.ts`). Sem a gravidez gravada, erro com "Tentar de novo", nunca a Home.
- Conta sem scan do rosto, sem `protocolos` e sem Minha rotina (1.71, `lib/regraContaVazia.ts`; ex.: comprou num aparelho e entrou com o login numa conta nova): depois de gravar, vai à Home e o scan do rosto abre (origem `completar_perfil_sem_scan`), como no `compra_sem_scan`. O primeiro scan in-app gera a rotina. Leitura que falha segue para a Home. Conta com o perfil já completo não passa por aqui.
- Leitura do perfil que falha deixa seguir para a Home (a trava do banco continua tratando o perfil incompleto como gestante).
- Grupo `(completar)` fora do `(onboarding)`, porque o layout do onboarding manda assinante de volta à Home. Por link só no Metro (`?demo=1` mostra o fluxo sem gravar).
- Depois de gravar: reaplica a trava na conta (`reaplicar_trava_da_conta`, migration `20261231320000`; se falhar, segue) e prepara a rotina nova como proposta em segundo plano (`lib/propostaRotina.ts`): com o último scan e o perfil novo, a `generate-protocol` gera a rotina ideal sem gravar. Sem scan ou com os mesmos passos, nada a propor. A proposta fica no aparelho por 7 dias e aparece na Home (`components/rotina/PropostaRotina.tsx`, mesmas condições do aviso de versão nova): o que entra e o que sai, "Usar a nova rotina" / "Manter a atual". Usar grava pela regeneração de sempre (`saveProtocol` com `regenerate`; `recomendar-produtos` remonta a Minha rotina da estante, com cópia antes, passos dela preservados e produto dela primeiro). Rotina mais nova na conta depois da proposta descarta a proposta. Textos do cartão aprovados em 14/dez/2026 (em inglês, "Entra"/"Sai" = "Added"/"Removed").

Regra única do perfil (`lib/perfilSeguranca.ts`): `perfilIncompleto` = sem gravidez e sem queixas, igual à trava. `onboardingFeito` (quem não assina) usa essa regra; antes, scan ou rotina também contavam como feito. O portão usa `faltaGravidez`, mais ampla, até a migration `20261231310000` levar a trava para a mesma regra.

Respostas do onboarding no aparelho: o store guarda `onboarding` no disco enquanto `respostasPendentesEm` existe (da primeira resposta até o perfil ser gravado numa conta, pelo `saveToSupabase`); depois o disco esquece. A foto continua só na memória. O `saveToSupabase` nunca grava resposta vazia por cima de resposta existente (`semRespostasVazias`).

Links externos passam por `app/+native-intent.tsx`. Telas de câmera, scan, share, foto, cadastro e "Completar perfil" (fora do Metro) não abrem por link. **Tela nova em `(scan)`, `(share)` ou `(foto)` precisa entrar em `SEM_LINK`.**

Login por Apple, Google e e-mail. Apagar conta usa a função `delete-account`.

Token recusado (401) com usuária logada: o app renova a sessão uma vez (`refreshSession()`) e repete o pedido (`lib/renovarSessao401.ts`, ligado em `lib/supabase.ts`). Vale para o banco, `rpc`, Storage e `functions.invoke` (pelo `global.fetch` do cliente), para os `fetch` manuais que mandam o token dela (`fetchComSessao`: scan de produto, link compartilhado, SOS espinha, cartas, grupos, assinatura, recomendação, protocolo, análise de pele e de comida, aprovação de troca no chat) e para o chat, que usa XHR (`tokenNovoApos401`, reenvia a mesma mensagem). Repete só uma vez. Pedidos só com a chave pública e os do próprio login (`/auth/v1/`) não passam por isso. Vários 401 juntos fazem uma renovação só; se ela não responder em 10 s, o 401 original volta para a tela. Motivo: relógio do aparelho atrasado (ver `docs/licoes-tecnicas.md`).

## Onboarding (antes da compra)

abertura (vídeo) → nome → código de grupo (só com o modo convidada ligado) → objetivo → transformação → evolução → nascimento → queixas (até 3) → mapa do rosto → preparação → câmera → analisando → carta (2) → solução → seu caminho (pode pedir avaliação da loja, só Brasil: App Store no iPhone, Google Play no Android) → perguntas → demo de scan → horário → notificações → comunidade → rotina pronta → paywall.

- Perguntas: sol, tipo de pele (a tela antiga `skin-type.tsx`, sem mudança, aberta por `(scan)/pergunta?q=tipoPele`; grava `skin_type` → `users.tipo_pele` no cadastro; traduzida para o inglês só no que aparece, textos aprovados em 09/dez/2026), protetor, ácidos, maquiagem, gravidez, isotretinoína, alergia, orçamento. O orçamento ("Como você quer montar sua rotina?", 1 a 3 = faixa de preço do catálogo, em `users.orcamento_faixa`) é preferência na escolha dos produtos, nunca filtro: entre os aprovados pela régua, o que cabe vem primeiro, depois a nota e as dores tratadas, sem mudar o tipo de produto do passo; sem nenhum que caiba, entra o melhor acima e a Rotina mostra "Não achamos um produto para … dentro do seu orçamento" (15/dez/2026, `recomendar-produtos` v61).
- O consentimento de IA fica dentro da câmera.
- Antes da compra só roda `analise-rapida`. Análise completa e rotina vêm depois.
- Análise rápida com a internet caindo (1.69, `lib/regraTentativaRede.ts`): erro de rede ("Network request failed") tenta até 4 vezes, esperando 2 s, 4 s e 8 s, com a barra andando; outro erro tenta 2 vezes. Só depois disso aparece "Confira a internet e tire a foto de novo".
- São números fixos, não calculados: 40% e 30% das cartas, "200 mil" e os passos da rotina pronta.
- O funil tem 30 passos (`OB_STEPS`). O 23 nunca é emitido.

## Paywall

Ver [monetizacao.md](monetizacao.md).

## Pós-compra

Um só fluxo para todas, sem flag (`INICIO_DO_POS_COMPRA` em `lib/paywallFlow.ts`):

pc-boas-vindas → pc-modo-rotina → pc-criar-rotina → (pc-camera) → pc-gerando → pc-rotina-pronta → pc-foto → pc-projecao → bv-pacto → pc-recompensa → pc-sequencia → pc-tudo-pronto → pc-exclusivos.

- Modo da rotina (`pc-modo-rotina`, build 1.70 (1)): "Como você quer que a NIKS monte sua rotina?", com a etiqueta "ÚLTIMO AJUSTE" e o layout das perguntas do onboarding. "Com o que eu já tenho" ('casa') e "Meus produtos + melhorias" ('misto') seguem para "Vamos ver o que você já tem"; "Do zero" ('zero') pula o scan dos produtos e vai direto a `pc-gerando`, como "Não tenho produtos agora". Quem escolheu 'casa' ou 'misto' e depois toca "Não tenho produtos agora" passa a 'zero'. A escolha vai para `users.modo_rotina` (`lib/modoRotina.ts`): com conta, na hora; sem conta, com as respostas do aparelho, gravada à parte no cadastro (coluna ausente não quebra o cadastro). A retomada do pós-compra conhece a tela.
- Foto de partida (`pc-foto`, 1.71): o disparo só funciona com a câmera pronta e espera a foto até 8 s. Depois do primeiro erro da câmera, ou de 10 s na tela, aparece "Pular por agora"; pulada, a foto do dia fica para o fim do primeiro skincare (pela Home). O erro vai para `erros_app` (tela `pc-foto`). Antes, um erro da câmera deixava a tela sem saída, e reabrir o app voltava para ela.
- Saída: sem conta vai ao cadastro e depois a `loading-rotina`; já logada vai direto a `loading-rotina`; ex-convidada vai à Home e abre um scan novo.
- Scan perdido entre a compra e o cadastro (sem foto nem relatório no aparelho e nenhum scan na conta): a compra grava o resto, mas não termina como "ok". Da `loading-rotina` ela vai à Home e o scan do rosto abre; em segundo plano, a aba Rotina mostra "Escanear minha pele".
- Produtos de casa: cada foto é identificada na hora; +20 pontos por produto reconhecido e único, até 7. A fila de envio vale 7 dias.
- Retomada: volta à tela em que parou. A ex-convidada nunca retoma. Limite real em [em-aberto.md](em-aberto.md).
- Lembrete local 10 minutos depois, só sem conta e com permissão já dada.
- Primeira rotina = resultado do lote (branch `rotina-guiada`, 1.69): quem mandou fotos espera o lote na `loading-rotina` por até 45 s, com "Encaixando seus {{n}} produtos na sua rotina…", e cai no `lote-resultado` em modo primeira rotina (`?primeira=1`): título "Montei sua rotina com {{usados}} dos seus {{total}} produtos", sem "Usar a nova / Manter a atual", "Continuar" e o X levam à Home. Nenhum produto reconhecido: "Não consegui reconhecer seus produtos pelas fotos." e "Montei sua rotina com sugestões. Escaneie um produto quando quiser e eu troco." O servidor fecha esse lote como `erro` ("nenhum produto identificado"), e a espera trata esse erro como resultado (`loteSemProdutoReconhecido`, `lib/rotinaLotes.ts`): a tela mostra só o aviso e "Continuar". Produtos reconhecidos mas nenhum entrou na rotina (o motor recusou todos): "Nenhum dos seus produtos entrou na rotina agora" e "Veja abaixo o motivo de cada um. Eles continuam na sua estante.", com a lista "Ficaram de fora". Os passos da primeira rotina vêm da Minha rotina como ficou (a mesma fonte da aba Rotina), não da rotina gravada no lote: a espera também aguarda a recomendação refeita (até 30 s, `esperarRecomendacaoDoLote`), e o resultado lê `listarMinhaRotina`; "Ficaram de fora" vem do lote, sem o que estiver na Minha rotina. Sem Minha rotina legível, os passos do lote, como antes. Passou de 45 s ou o lote deu outro erro: Home como antes (aviso do topo e push). Lote pronto do pós-compra (aplicado ou igual): a recomendação de produtos é refeita uma vez com `regenerate` e o `lote_id` (`lib/loteDoPosCompra.ts`), porque a primeira foi feita com a estante vazia; com o `lote_id`, o que o lote deixou de fora não volta na rotina (`recomendar-produtos` v54).
- "Não tenho produtos agora" (branch `rotina-guiada`): na 1ª abertura da Rotina, no lugar do tutorial, desce o aviso "Montei com sugestões do catálogo. / Tem produtos em casa? Escaneie e eu reorganizo sua rotina com eles." com "Escanear" (abre o lote e grava a intro como `escanear`); deslizar para cima dispensa e grava `depois`. Marca no aparelho, por conta (`lib/avisoSemFotos.ts`). Textos do pedido de 10/dez; o rótulo "Escanear" do botão: CONFIRMAR COM FELIPE.

## Convidada e grupos por código

Ligado no servidor (`grupos_config.convidada_ligada`). A convidada entra com o código `NIKS-XXXXXX`, faz o mesmo onboarding, vê o paywall dela e, se não assinar, cria conta e vai para o grupo.

- Pode: Home, grupos, check-in, conquistas, caminhada, carta, perfil.
- Travado com cadeado: abas Rotina e Produtos, skincare, espinha, scans, chat, progresso, criar grupo, compatibilidade do produto da amiga. São travas de interface; só criar grupo tem trava no servidor.
- Ex-convidada é quem assinou pelo cadeado.

## Dentro do app

**Navegação.** Seis abas (`home`, `protocolo`, `recomendacao-produtos`, `grupos`, `niks-chat`, `perfil`). A barra mostra Casa, Rotina, Produtos e Grupos. Chat abre pela Home e pela espinha; Perfil, pela foto da Home e pela engrenagem de Grupos. Telas secundárias são pilha nativa. Liquid Glass no iOS 26. Com a carta aberta por cima do app, `router.push`/`navigate` para tela do app é ignorado (toque por baixo da carta enquanto ela abre: empilhava a "folha"); a carta sai antes de navegar.

**Home.** Herói do skincare, missões, pontos do dia, "Pra você" (espinha, scan, chat, progresso, produto, conquistas), grupo e produtos. O herói mostra o período de agora (das 04:00 às 17:00, manhã; das 17:00 às 04:00, noite) e o botão de skincare nunca trava por horário: só apaga com a rotina daquele período feita hoje. Antes do horário dela, o rótulo fica "Skincare matinal/noturno" (sem o "Hora do…") (1.71). A contagem de passos da manhã e da noite conta só os passos da Minha rotina que valem hoje (`contarPassosMinhaRotina` com o dia da sessão, que vira às 04:00), a mesma conta da aba Rotina (1.70 (1)).

**Tutorial da Home (1.72, branch `feature/tutorial-home-v2`, ainda sem build).** Substitui o tour de 6 paradas e, para quem passa por ele, o tutorial da Rotina inteiro (com a pergunta "Quer usar o que já tem em casa?"). Componentes: `components/coach/TutorialHomeV2.tsx` (os balões), `components/coach/BalaoAcao.tsx` (véu, recorte do alvo, balão com botão e links; tocar no véu não faz nada) e `lib/tutorialHomeV2.ts` (estado). Produtos, Scan e Grupos ficam como estão. O caminho sai do `users.modo_rotina`, lido na consulta da Home:
- Balão 1, nos dois caminhos: 1ª entrada na Home de conta nova (armado no fim do onboarding, como o tour antigo; `users.home_tutorial_seen_at` vazio), só o cartão da rotina de hoje aceso, título "Sua pele dos sonhos começa hoje ✨" e link "Fazer depois". As duas respostas gravam `home_tutorial_seen_at` como antes e não abrem os desafios (o balãozinho das missões continua ao lado do botão; a dica do 1º desafio abre no fim do passeio, abaixo).
- Caminho "fazer" (`casa`, `misto` ou sem modo), 2 balões na Home:
  - Balão 1: "Sua rotina da {manhã|noite} está pronta: {N} passos, uns {N×3} minutos." Botão "Começar minha rotina da {manhã|noite}" abre `/skincare` com `auto=1`, que começa a sessão guiada sozinha (sem passos ou já feita, fica na lista). O período é o do cartão (04:00–17:00 manhã, senão noite).
  - Balão 2: na volta à Home (rotina feita, depois da carta e da comemoração de sempre, ou logo depois do "Fazer depois"), com a Home sem nada por cima ou a caminho. "Quer que eu te lembre da rotina da {próximo período} às {horário}?": o próximo período de hoje ainda não feito, senão a manhã de amanhã; o horário é o do onboarding. Links "Outro horário" (abre o Alarme) e "Agora não".
- Caminho "conhecer" (`zero`, ainda sem produtos): 1 balão na Home e 2 na aba Rotina.
  - Balão 1: "Montamos sua rotina com os produtos certos pra sua pele. Vem conhecer." Botão "Conhecer minha rotina" abre a aba Rotina, sem iniciar a sessão; lá sobe a tela "Por que essa rotina é sua" (abaixo), e os balões 2 e 3 vêm quando ela fecha.
  - Balão 2 (Rotina), no 1º passo do período: "Cada passo tem um produto escolhido pra sua pele. Toque pra ver por que ele é ideal pra você." Botão "Próximo". Tocar no passo aceso abre a ficha do produto como de costume, e o balão 3 vem na volta.
  - Balão 3 (Rotina), no "Iniciar skincare" (com a rotina de hoje feita, no meio da tela): "Quando tiver seus produtos, é só tocar aqui pra começar. Quer que eu te lembre amanhã?" Link "Agora não". Se o passeio ainda não passou, as duas respostas voltam para a Home, onde ele vem.
  - Os balões 2 e 3 só aparecem com a lista pronta e nada por cima (aviso "Montei com sugestões do catálogo", editor, guia, sessão). Depois do "Fazer depois", esperam a próxima visita à aba Rotina.
- "Sim, me lembra" (balão 2 do "fazer" e balão 3 do "conhecer"): permissão nunca pedida, pede; recusada, pede de novo se o iOS ainda deixa (e grava o token); se o iOS não deixa mais pedir (recusou no pop-up do sistema), abre os Ajustes do app. Com a permissão, agenda os lembretes diários da manhã e da noite nos horários dela, o de amanhã incluído (`syncRoutineReminders`).
- Passeio do app (`PasseioV2`), uma vez por pessoa, na Home, qualquer que seja a resposta aos balões. No "fazer": depois do balão do lembrete (qualquer resposta; com "Outro horário", na volta do Alarme; depois do "Fazer depois" do balão 1, o lembrete e logo o passeio). No "conhecer": na primeira vez que ela está na Home depois do balão 1 ("Fazer depois", voltar à Home no meio da parte da Rotina, ou o balão 3, que volta para a Home); a tela "Por que essa rotina é sua" e os balões 2 e 3 continuam esperando a primeira visita à aba Rotina, e depois deles a Rotina não volta para a Home. Fechou o app no meio do passeio, ele volta na próxima vez na Home; respondido ("Entendi" ou "Pular"), não volta mais. A fila da Home (lembrete e passeio) e a da aba Rotina (balões 2 e 3) são separadas (`useBalaoPendenteHome`, `useBalaoPendenteRotina`). Mesmo visual dos balões, com "1 de 5", "Próximo" e "Pular" em todas as paradas e "Entendi" na última; o recorte desliza de um alvo para o outro. Paradas: 1) cartão do skincare: "Aqui fica o seu skincare de hoje. Cada um vira NIKS Points e sobe o seu nível."; 2) carta do dia: "O primeiro skincare do dia libera uma carta pra raspar 🎁" (modo pontos: "O primeiro skincare do dia vale até 50 NIKS Points."); 3) aba Rotina: "Sua rotina da manhã e da noite, montada pra sua pele."; 4) aba Produtos: "Escaneie qualquer produto e veja se ele combina com a sua pele."; 5) aba Grupos: "Faça skincare junto com as amigas e veja quem já fez hoje.". "Entendi" no "fazer" abre a dica do 1º desafio (`comecarDesafios`, como o tour antigo: uma vez por conta, só se o desafio não foi feito); no "conhecer", não. Os tutoriais próprios de Produtos e Grupos continuam na primeira visita a cada aba.
- Cada balão uma vez por pessoa: as respostas e o caminho ficam no aparelho, por conta (`tutorial-home-v2` no AsyncStorage). Saiu sem responder, volta na próxima vez.
- Tela "Por que essa rotina é sua" (`app/(app)/por-que-rotina.tsx`, dados em `lib/porQueRotina.ts`), em páginas que ela passa de lado. Aberta sozinha (1ª vez), não tem X nem gesto de fechar (nem o voltar do Android): só sai pelo botão da última página. Pelo link, tem X:
  - Abre sozinha na 1ª visita à aba Rotina depois do balão 1 (os dois caminhos), uma vez por pessoa (marca no aparelho, por conta). Quem não passou pelo balão 1 só abre pelo link "Por que essa rotina?" no topo da Rotina, que fica sempre.
  - Visual do pós-compra. Páginas: 1) hook com o fundo e a entrada da tela "Parabéns" (sem bandeirinhas nem confete): "{nome}, chegou a hora!" / "Conheça a rotina perfeita que montamos pra você", pílulas com o tipo de pele (`users.tipo_pele`, senão o do último scan) e as queixas do quiz, e as fotos dos produtos; botão "Conhecer meus produtos". 2) Um cartão por produto da Minha rotina (manhã e noite, sem repetir), no visual da "Sua rotina está pronta": faixa rosa com o passo e "Manhã e noite · n de N", foto no selo branco, marca, nome, selo de preço com 3 barrinhas e o nome da faixa (`produtos.faixa_preco`, por marca: 1 até R$ 150, 2 de R$ 150 a R$ 250, 3 acima de R$ 250; só produto do catálogo, direto ou pela estante; sem faixa, sem selo), "Para que serve na sua pele" (`o_que_faz` do scan ou "por que é especial" do catálogo) e "Por que escolhemos pra você" (as linhas do "Por que" da ficha); sem texto, só o produto. 3) "Como escolhemos": foto e respostas, ingredientes, travas de segurança (sem citar gestação nem condição de saúde). 4) "O que esperar com uso diário": 3 fases (primeiras semanas, 1 mês, 2 a 3 meses), frases das 2 primeiras queixas dela (sem queixa reconhecida, as gerais), sempre como expectativa, e "Resultados variam de pessoa pra pessoa.". Pontinhos de página acima do botão. Abre já animando: quem abre a tela (balão 1 do "conhecer", a aba Rotina com ela pendente, o link) pré-carrega os dados (`preCarregarPorQue`, 2 min por conta); a entrada do hook começa quando a tela termina de subir, e as páginas dos produtos e o botão entram depois dela (1,2 s), sem remontar o hook. Textos de 15/dez: CONFIRMAR COM FELIPE.
  - Botão final: caminho "conhecer", "Ver minha rotina" (volta à Rotina); os outros, "Começar meu skincare" (sessão guiada do período de agora, como o balão 1 do "fazer").
- Só em desenvolvimento: Perfil → "Primeira entrada (tutorial v2)" pede o modo (Casa, Misto ou Zero, só para o ensaio), esquece as respostas da conta (a tela "Por que essa rotina é sua" volta a abrir sozinha) e reabre o balão 1 na Home, sem escrever no banco (até fechar o app, a Home ignora o `home_tutorial_seen_at`; no fim do passeio, a dica do 1º desafio abre mesmo com os desafios já feitos, sem gravar nada). Também volta como "não visto" o tutorial de Produtos e o dos Grupos (em memória, sem ler nem gravar as colunas da conta, até fechar o app) e o do Scan (flag local do aparelho). Começa na Home: o pós-compra regravaria perfil, rotina e foto.

**Rotina.** A ideal (`protocolos`) é só leitura e nasce na compra, é refeita uma vez no primeiro scan dentro do app e quando a aba abre sem rotina. A Minha rotina (`minha_rotina_passos`) é a que ela edita. A sessão vai de `/skincare` a `/skincare-sessao`, check-in e carta ou pontos. Horários só se editam no Perfil. Sem trava de horário (1.71): a aba abre no período de agora (04:00–17:00 manhã, senão noite), o seletor troca para o outro e os dois podem ser feitos a qualquer hora; só a rotina já feita hoje não reabre. A noite antes do horário dela mostra "Ideal à noite, mas você pode fazer agora." na aba e na lista; a manhã antes do horário mostra só "Lembrete às H:MM" na aba. A dica "Seu skincare abre às…" do desafio 4 não dispara mais. O servidor (`concluir_rotina`, `concluir_rotina_v2`) nunca conferiu horário. A leitura da rotina tem tempo-limite (20 s; Minha rotina 30 s; geração 90 s): estourou, a tela de erro de sempre, com "Tentar novamente". Sem usuária com a aba na tela: sem sessão vai ao login, senão à mesma tela de erro. Na lista, só o passo que vale hoje leva número (1…n, o mesmo n do contador "k/n"); o de outro dia, apagado, fica com o círculo vazio e não vira check na rotina concluída. O banco tira contraindicações antes de gravar (ver [servidor](servidor-e-funcoes.md#trava-de-contraindicação)).
- Ficha do produto (build 1.70 (1); `app/(app)/ficha-produto.tsx`, dados em `lib/fichaProduto.ts`): tocar num passo da Minha rotina COM produto abre a ficha no lugar do card que expandia (passo sem produto continua expandindo como antes). Abre e fecha como o detalhe do check-in: zoom a partir da miniatura do produto, puxar para baixo para sair (casca compartilhada `components/ui/TelaZoom.tsx`). Referência: `docs/design/ficha-produto/`. Duas variações pelo status do produto: "Sugestão · você ainda não tem" (quero comprar) e "Na sua estante · você já tem" (tenho ou escaneado; "Acabou" mostra a tag "Acabou"). Blocos, todos com dado já gravado; bloco sem dado some:
  - Abre já preenchida: os dados saem da mesma base de produtos da folha "Escolher produto" (pele, estante, escaneados, recomendação, catálogo e faixas de preço; guardada 2 min e pré-carregada quando a aba Rotina ganha foco). A ficha monta tudo na hora e confere em silêncio depois, redesenhando só se algo mudou. Sem a base ainda (tocou logo ao abrir o app), mostra o carregando até a mesma leitura terminar. Faixa de preço só aparece em item que está na recomendação. Depois de "Já tenho esse" ou de uma troca, a base é relida e a ficha passa ao produto novo de uma vez (o botão mostra o carregando enquanto isso).
  - Nota "N% compatível com a sua pele": sugestão = `compatibilidade` do recomendado; estante = nota do item; escaneado = nota do scan.
  - "Por que é bom pra sua pele" (sugestão) / "Por que entrou na sua rotina" (estante): hoje uma linha só, com a frase do recomendado (`copy`) ou "por que é especial" do catálogo; no produto escaneado, "o que esperar pra você" (ou "o que faz") com "Sua análise: …" = as queixas que a régua diz que ele trata. Pronta para várias linhas `beneficios: [{ queixa, texto }]` no recomendado, quando o servidor gravar.
  - "Fique de olho": aviso do produto no passo, avisos do scan e o texto de reserva.
  - "Como usar": dias do passo (sem dias = todo dia), a instrução e o passo a passo numerados; legenda "Depois de {passo anterior}" no 1º e "Espere {tempo de espera}" no último.
  - "Opções parecidas" (as 3 primeiras) e "Ver todas as opções (N)" (folha com a lista inteira): itens "tenho" da estante da mesma categoria, pela nota; depois os recomendados do mesmo passo e os da mesma categoria em toda a recomendação, pela nota; cada um com nota e faixa de preço. Sai o que tem aviso forte e, com gestação declarada ou sem resposta, o que não é seguro na gestação. Tocar numa opção pede confirmação ("Trocar por {marca · nome}?" / "Ele passa a ser o produto do passo {n} da sua rotina.", "Trocar" ou "Cancelar"); confirmado, o produto vai para o passo pela estante (recomendado entra como "Quero comprar", como em toda escolha), a ficha mostra o produto novo na variação certa e aparece "Produto trocado!".
  - Botões: Sugestão, "Fechar" e "Já tenho esse" (põe o produto na estante como "tenho", com a marca dela; o passo passa a usar esse item; a ficha vira "Na sua estante" sem fechar e aparece "Pronto! Marcamos que você já tem."). Estante: só "Fechar". A troca de produto pela folha "Escolher produto" continua no modo Editar da rotina.
  - Visual: estrutura da referência, com a fonte, os tamanhos e as cores do app (título 28/700, seção 20/600, texto 16/600, legenda 13/500 #8A8387, rosa #FF5EA8, fundo #F9F2F5, cards brancos de canto 22, botão de 48 de altura, tag de status igual à da Rotina). A porcentagem é verde (75 ou mais), âmbar (40 a 74) ou vermelha (abaixo de 40), na ficha e nas opções.
  - Modo produto (aba Produtos): a mesma ficha abre em "Detalhes" do produto da estante, ao tocar num "Recomendados pra você" e num escaneado (busca, carrossel e "Ver todos"). Recomendado ou escaneado que já está na estante abre como o item dela. Sem miniatura medida, entra e sai com fade e escala. No desafio 2 do guia e no scan sem resultado, o escaneado continua abrindo a análise direto. Diferenças do modo da Rotina:
    - Cabeçalho: a categoria do produto; se ele já é o produto de um passo, o passo ("Passo n · Período", n = posição no período) e "Como usar" desse passo. Fora de um passo, "Como usar" some.
    - Embaixo da nota, o veredito: o da análise do scan; sem ele, pela nota ("Pode usar" 75+, "Use com ressalva" 40 a 74, "Eu evitaria" abaixo de 40).
    - "Fique de olho" leva o aviso do produto pra pele dela (`avaliarProduto`), no lugar do aviso gravado no passo.
    - Título do "Por que": sugestão = "Por que é bom pra sua pele"; num passo = "Por que entrou na sua rotina"; fora = "Pra sua pele".
    - "Na sua rotina" no lugar de "Opções parecidas", lendo a Minha rotina (cache da aba Rotina; sem ele, do servidor). Uma linha por passo da manhã e da noite da mesma categoria (a do produto do passo; sem ela, pelo nome do passo), com a foto e o nome do produto que ela usa nele, o que o NIKS acha da troca e uma frase com as notas: "O NIKS recomenda a troca" (nota deste 5 pontos ou mais acima), "Tanto faz" (até 4 de diferença, dizendo qual fica um pouco à frente), "O NIKS não recomenda a troca" (abaixo), "O NIKS recomenda" (passo vazio), "Já está na sua rotina" (já é o produto do passo). Sem passo da categoria: "Sua rotina não tem um passo de {categoria}." Produto com aviso forte ou não seguro na gestação (gestação declarada ou sem resposta): "O NIKS não recomenda a troca" com o aviso, sem botão.
    - Botão "Trocar por este" (rosa cheio quando o NIKS recomenda; claro nos outros casos) ou "Colocar neste passo" (passo vazio): confirmação "Trocar por {marca · nome}?"; o produto vai para o passo pela estante (recomendado como "Quero comprar", escaneado como "tenho"), com o aviso dele, e aparece "Produto trocado!".
    - Escaneado: "Ver análise completa" fecha a ficha e abre a análise (`ProductAnalysis`). Escaneado fora da estante fica sem tag.
    - "Já tenho esse" (sugestão ou escaneado fora da estante) só põe o produto na estante como "tenho"; não mexe na rotina.
- Mesmo produto em dois passos do mesmo período (1.69, `lib/minhaRotina.ts`, `tirarDosOutrosPassos`): pôr um produto num passo o tira do outro passo da manhã (ou da noite) em que estava. Vale para toda escolha de produto (folha de escolher, scan de produto, estante, recomendação). O outro período não muda. A aba Rotina já mostra o passo antigo vazio na hora.

**Lote.** Monta a rotina com até 7 produtos de casa, um lote por dia. Entradas: primeira opção do chat, tutorial da Rotina e atalho do guia. Só a frente do produto. Cada foto tenta subir até 3 vezes quando a rede cai ou o servidor responde 5xx/408/429 (espera de 0,8 s e 2 s, `lib/reenvioRede.ts`); só então aparece o erro. Vale para a aba Rotina e para a fila do pós-compra.

Reenvio da fila do pós-compra (branch `rotina-guiada`, 1.69; `lib/envioFilaCasa.ts`): os caminhos das fotos no bucket ficam na fila antes de iniciar o lote. Se a resposta do servidor se perde, o reenvio procura em `rotina_lotes` um lote da conta com esses caminhos e trata como enviado; sem lote, reaproveita as mesmas fotos. No teto do dia, um lote de hoje criado depois da fila conta como o dela (`lote_enviado` com `retomado`), sem `lote_erro`. As fotos do bucket só saem quando o servidor responde com erro, nunca em falha de rede. Teste no simulador: arquivo `Documents/niks-dev-perder-resposta-lote` (só em desenvolvimento, vale uma vez) cria o lote e devolve erro de rede ao app.

Com o gravador único ([servidor](servidor-e-funcoes.md#gravador-único-da-minha-rotina); no branch `feat/rotina-gravador-unico`, ainda não publicado):

- Só para contas liberadas na chave `rotina_config.gravador`.
- O motor decide também com o que ela marcou "Tenho" na estante (toque dela ou foto de lote), não só com as fotos do lote.
- O que ela criou ou pediu no chat fica na rotina.
- Se ela mudou a rotina enquanto o lote montava, a montada vira proposta (só na build nova; a antiga aplica direto).
  - Título "Montamos uma nova rotina para você" (quando aplica direto, continua "Sua rotina está pronta"); texto "Montamos uma rotina com {{usados}} dos seus {{total}} produtos. Sua rotina atual não foi alterada."
  - Botões: "Usar a nova rotina" e "Manter a atual". "Manter a atual" registra a recusa e fecha; o X fecha sem decidir. Fechou no X: as entradas do lote (tutorial, chat, guia) reabrem o resultado para ela decidir, em vez do aviso "Você já montou uma rotina hoje".
  - O aviso do topo, nesse caso, diz "Montamos uma nova rotina para você" (antes dizia "Sua rotina está pronta", mas nada tinha sido trocado).
  - Erro ao aplicar: "Não deu certo. Tentar de novo". Textos do Felipe (09/dez).
- "Tenho em casa", "Já comprei" e "Comprei de novo" gravam a marca dela (`marcado_em`). Produto que entra na estante sozinho, ao ser posto num passo, não grava.
- Recomendado do catálogo posto num passo entra na estante como "Quero comprar" (antes virava "tenho" sozinho). Vira "tenho" quando ela toca "Já comprei". Se já estava na estante, fica com o status que tinha.
- A fila do pós-compra manda a data das fotos. Se a rotina dela mudou depois disso, também vira proposta.
- Sem rotina ainda, aplica direto.
- A tela do lote lista só os produtos fotografados. Os da estante entram na Minha rotina sem aparecer ali.

Fluxo guiado na Rotina (branch `rotina-guiada`, 1.69):

- Produto do catálogo num passo sai como `quero_comprar` (antes `tenho`) e mostra a tag "Sugestão · você ainda não tem" (cor da "Quero comprar"). Na 1.70 (1) (14/dez/2026) a tag e o selo de frequência ("3x por semana · …", "Hoje não · Use só …") saíram do card do passo e ficam só na ficha do produto. Vale também para o item da estante que veio do catálogo e está como "quero comprar": é assim que o motor grava as sugestões dele (o passo aponta para a estante). Item escaneado ou que ela marcou "Acabou" mostra o rótulo de sempre.
- Folha de troca de produto: Da sua estante → Seus escaneados → recomendados do tipo do passo → Recomendados pra você.
- Tutorial, tela 1: "Sua rotina está montada" / "Cada passo já tem um produto escolhido pra sua pele. Quer trocar algum? É só tocar."
- Passo sem produto (card e guia passo a passo): "Ver sugestões", no lugar de "Escolher produto".

Na 1.70 (1): o balão da espinha não aparece na aba Rotina, e o fim da lista tem espaço para o último passo não ficar atrás da barra de abas. O erro ao carregar a rotina tem também "Falar com o suporte".
- Sem o subtítulo "3 de 4 passos da manhã" no desafio 3: ninguém vê texto de "falta escolher".

**Produtos.** Estante (tenho, quero, acabou), recomendados por passo, escaneados, faixa de preço por marca e aviso de troca de produto.

Compartilhar a estante (para a 1.72, ainda sem build; `components/product/CompartilharEstante.tsx`): pílula "Compartilhar" (36 de altura, texto 14) centralizada logo abaixo da estante (some com a estante vazia). O topo da estante ficou sem botões: o compartilhar redondo e o "Editar" saíram. Remover produto continua na tela do produto; reorganizar, segurando e arrastando. O passo do tutorial de Produtos que apontava para o "Editar" saiu junto (o tutorial ficou com 3 paradas). Abre uma folha com a prévia da imagem no topo, que muda ao vivo com as opções:
- Estilo: "Estante" (a foto da estante, tirada pelo `Shelf`, `capturar`) ou "Lista" (grade com foto, marca e nome, na ordem das prateleiras; o que não cabe vira "+N").
- Tamanho: "Story" (9:16, 1080 × 1920) ou "Publicação" (4:5, 1080 × 1350).
- Nota de compatibilidade (só na Lista): "N%" nos produtos que têm nota; sem nota, nada.
- Seu nome: foto e primeiro nome no topo da imagem (padrão: mostrar).
- A imagem leva a marca NIKS (logo rosa #FF5EA8, a do splash), "Minha estante", quantos produtos e, no rodapé, a mesma marca e "Baixe o NIKS na App Store".
- Saídas: "Compartilhar" (folha do iOS com a imagem e o texto "Montei minha rotina de skincare com o NIKS ✨ Baixe: <link da App Store>", sem rastreio), "Salvar imagem" (galeria) e "Instagram" (Stories). O Instagram só aparece com o App ID da Meta no `.env` (`EXPO_PUBLIC_META_APP_ID`), o módulo nativo `modules/niks-instagram-stories` na build e o Instagram instalado; Story vai como fundo, Publicação como adesivo sobre o degradê rosa. Sem o App ID: CONFIRMAR COM FELIPE quando ele passar.

Nota e reserva gravadas pela `recomendar-produtos` desde a v56 (14/dez/2026); a tela que mostra o selo está na 1.70 (1):
- Cada recomendado guarda a nota da régua (`compatibilidade`), e o card e o detalhe mostram "{{compat}}% compatível" (o card já mostra nas builds da loja). As recomendações de antes ganharam a nota por um recálculo único em 14/dez.
- Recomendado que entrou abaixo de 75 (a reserva, o melhor que o catálogo tem para o passo) vem com `reserva: true`. O detalhe mostra o selo "Melhor opção disponível" no lugar da porcentagem e o texto "Entre os produtos que temos para este passo, este é o que mais combina com a sua pele. Se quiser, toque em "Trocar produto" para ver outras opções." (em inglês, "Best available option" e o botão "Change product").
- Motivos gravados pelo motor desde 14/dez/2026 (`montar-rotina-com-produtos` v49, `recomendar-produtos` v57): sem passo para o tipo do produto, "Sua rotina ainda não tem um passo para esse tipo de produto. Se quiser usar, toque em "Colocar na rotina"."; remédio de receita, "É um medicamento de receita, então não entra na rotina. Use como seu dermatologista orientou."
- Folha do produto da estante: produto "tenho" que ficou fora da rotina mostra "Ficou fora da sua rotina" e o motivo gravado pelo motor (`colecao_produtos.motivo_fora_rotina`). Não aparece se o produto está num passo.
- Escaneou de novo um produto que já estava na estante: a foto e o recorte da estante passam a ser os do scan novo (`atualizarFotoDaEstante`).

**Scan de produto.** Câmera, Share Extension e Action Extension (só iOS). A nota considera só a pele dela; a rotina entra num segundo bloco. Régua da nota (no ar para todas desde 09/dez/2026, `analisar-produto` v60): veredito e nota saem de critérios fixos (bloqueio de segurança → "evitaria" com nota fixa; sem ressalva → 75 + benefício; com ressalva → entre 40 e 70), a mesma nota da recomendação de produtos; sem lista de ingredientes, a nota é "estimada" (`nota_estimada`). Produto na estante como "tenho" há 21 dias ou mais, sem reação registrada, perde as ressalvas de sensibilidade, tipo de pele, fototipo e barreira leve, com nota mínima 80. Nota estável (no ar desde a v55): o mesmo produto com o mesmo perfil volta com a análise guardada por 90 dias. O app ainda não tem como pedir uma análise nova.

**Scan de pele.** Três fotos com giro, uma vez a cada 7 dias. Dica da câmera (1.70 (1)): "Fique num lugar com boa luz natural, sem sol direto no rosto. Rosto limpo e sem maquiagem, sem óculos e com o cabelo preso. Siga a instrução embaixo do círculo e mova a cabeça devagar." A trava é só no app. Exceções decididas no servidor: poder de scan antecipado, contas de teste e `contas_scan_ilimitado`.

**SOS espinha.** Foto, orientação com os produtos dela, conversa de acompanhamento. 5 por dia. Aviso de dermatologista desligado.

**Chat.** Texto, até 5 fotos, proposta de mudança de rotina em cartão que ela aprova. A NIKS nunca diz que alterou a rotina; quem confirma é o servidor. Quando a trava de segurança barra um passo ou tira o produto dele, a confirmação diz isso, com o período da sugestão (`approve-coach-protocol-change` v41, desde 14/dez/2026; `confirmacao.ts`): "Atualizei sua rotina da noite, mas o passo "X" não entrou: por segurança para o seu momento, ele não pode entrar agora."; "O passo "X" entrou sem produto: … Toque em "Ver sugestões" no passo para ver outras opções."; e, se nada mudou, "Não consegui aplicar essa mudança: por segurança para o seu momento, o passo "X" não pode entrar na sua rotina agora." Com mais de um passo, o plural.

**Check-in.** Assinante faz pelo fim do skincare; convidada, pelo botão do grupo. Foto moderada antes de publicar.

**Grupos.** Mural, duelo, ranking, jornada, convite, produto compartilhado, denúncia, bloqueio. Até 100 pessoas. Campeã definida segunda às 04:05; empate premia todas.

**Compartilhar score.** Colagem e adesivo, só pela tela de progresso.

**Avisos.** Lembretes da rotina são locais (manhã, noite e "ainda dá tempo"). Do servidor: grupo, falta você, espinha, scan disponível, lote, denúncia, resumo diário.

**Suporte.** Pelo e-mail do NIKS (Perfil). Na 1.70 (1): as telas de erro (raiz, aba, Rotina e portão) têm "Falar com o suporte", que abre o e-mail com o assunto "Erro no app NIKS" e, no corpo, a versão do app, o ID da conta e a tela onde deu o erro (`lib/suporte.ts`). "Restaurar compra" continua fora do Perfil (decisão de 14/dez). Planejado: chat no app para a usuária falar com a equipe (ver [servidor](servidor-e-funcoes.md#suporte-planejado)).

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

- Desafios: 1 escanear um produto, 2 colocar na estante, 3 "Fazer sua primeira rotina", 4 fazer o skincare. No branch `rotina-guiada` o app considera o 3 feito quando ela conclui a rotina de um período (marcou todos os passos), o mesmo dado do 4 (`rotinas_concluidas`). O servidor ainda calcula e paga o 3 pela regra antiga (todos os passos de um período com produto) até a migration da regra nova ter OK. Guia do 3: aba Rotina → "Marque cada passo conforme for fazendo. Marcou todos, sua primeira rotina está feita." → "Pronto! Você fez sua primeira rotina."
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

Telas órfãs: `(app)/skin-result`; em `(scan)`: `camera-multi`, `loading`, `results`, `rate-us`; em `(onboarding)`: `bv-entrou`, `bv-rotina`, `bv-foto`, `bv-projecao`, `bv-recompensa`, `bv-sequencia`, `bv-nivel`, `rotina-pronta`, `plan-preview`, `compromisso`, `apresentacao`, `aviso-lembretes`, `permitir-notificacoes`, `empatia`, `entendi`, `ola`, `prazer`, `seus-dados`, `idade-pele`, `transicao-rotina`, `horario-rotina`, `social-proof`, `goal-validation`, `sun-exposure`, `hydration`, `hydration-sleep`, `sleep`, `skincare-routine`, `skincare-routine-detail`.

## Outras flags do app

`true`: `PERGUNTA_ASSINATURA_LIGADA`, `IDENTIFY_LIGADO`, `INGLES_LIGADO`, `VIDRO_NAVBAR`, `BORDA_NO_VIDRO`, `GROW_SHELVES`, `SHOW_ADD_SLOT`. `false`: `SKINCARE_SEMPRE_DISPONIVEL`, `CARTA_ALERTA_SEM_NUMERO`, `DEPOIMENTOS_SAO_PROVISORIOS`, `PILL_PINK`. `PULAR_PAYWALL` só em desenvolvimento. Session Replay do Mixpanel: 40% das sessões reais, imagens mascaradas.

## Android

**Em preparação como app novo** (decisão de 15/dez/2026), pacote `com.niksaiapp.app` (`app.json` → `android.package`), no branch `android-lancamento`. O iOS continua `br.com.niksai.app`. Sem Share Extension e sem login Apple (o botão só aparece no iOS). O espelho da câmera na colagem ainda é só do iOS. As 6 assinaturas de Android no banco são do app antigo, de antes de 03/nov. O que falta para a primeira build: [em-aberto.md](em-aberto.md#android-lançamento-como-app-novo).

O que é diferente no Android (tudo atrás de `Platform.OS === 'android'` ou em arquivo `.android.tsx`):

- Scan do rosto: a mesma tela e o mesmo fluxo do iPhone (`app/(scan)/camera.tsx`), com o módulo `modules/niks-face-tracker/android/` em Kotlin no lugar do Swift. `NiksFaceMPView.kt` abre a câmera frontal (CameraX, quadro 1920×1080), roda o mesmo modelo `face_landmarker.task` (MediaPipe Tasks Vision 0.10.35 no Android; o iPhone segue na sua versão) e desenha a mesma malha da grade `niks_face_grid.json` em OpenGL ES 3, com os mesmos tempos, cores e filtro. Os dois arquivos vêm de `ios/MediaPipe/` na compilação. A foto sai do último quadro ao vivo em pé e sem espelhar, em JPEG 92, e passa pela mesma recompressão do iPhone (0,7; até 1080 de largura no onboarding e 1200 no app). A luz vem da exposição da câmera (Camera2), na mesma escala do iPhone. `NiksFaceTrackerModule.kt` confere o rosto e os pontos do rosto na foto com o mesmo modelo, e os acessórios com o ML Kit (rótulos de imagem no aparelho): óculos e chapéu/boné/gorro/capacete. O ML Kit não tem rótulo de máscara, então o aviso de máscara não aparece no Android. Sem o MediaPipe, a tela cai direto no plano B guiado por tempo, porque o Android não tem o Vision da Apple (nível 2 do iPhone).
- Desfoque (`components/Desfoque.tsx`): no Android o `BlurView` só desfoca o que estiver dentro de um `BlurTargetView`. Os cabeçalhos fixos de Progresso, Perfil e Dica do dia envolvem o fundo e a rolagem num alvo e desfocam a partir do Android 12; antes disso aparece o véu rosado. O texto escondido das cartas (idade da pele, bolhas do chat, nomes da rotina) usa o desfoque em todas as versões, para não ficar legível. Os cartões de vidro (Perfil, Alarme, Horários) ficam com o véu, porque o fundo atrás deles é um degradê liso. Ainda sem desfoque no Android: o fundo da carta que voa (`app/(carta)/carta.tsx`, outra tela por baixo) e o fundo da ficha do produto na estante (`ProdutoEstanteOverlay`, dentro de um `Modal`), porque o alvo não alcança outra tela nem outra janela.
- Aviso de versão nova (`components/AvisoAtualizacao.tsx`): mesmo pop-up e mesmas regras do iPhone. A consulta vai ao Google Play pela API oficial de atualização dentro do app (`modules/niks-atualizacao`, só Android), e "Atualizar" abre a página do NIKS no Google Play. A API só responde em app instalado pela loja, então no APK de teste o aviso não aparece.
- Pedido de avaliação no onboarding (`lib/avaliacaoOnboarding.ts`): mesmas regras do iPhone (chave `avaliacao_onboarding` = 'brasil', conta da loja do Brasil e um pedido por aparelho), com o pop-up nativo do Google Play. O país vem do RevenueCat e, no Android, pode vir 'BR'. O pop-up só aparece em app instalado pela loja; no APK de teste, a decisão vai para o Mixpanel mas a janela não abre.
- Sombras com `boxShadow` valem nas duas plataformas (nova arquitetura), inclusive a do botão dos balões do tutorial (`components/coach/BalaoAcao.tsx`).
- Folhas de opções no lugar da `ActionSheetIOS`: uma folha própria (`components/grupos/EscolherIntegrante.android.tsx`), com as opções num cartão e "Cancelar" separado. No grupo, Denunciar/Bloquear/Remover integrante, com título. No chat, câmera ou galeria, e no Perfil, foto ou nome, as duas sem título, como no iPhone.
- Compartilhar a estante: a imagem vai pela folha do sistema (`expo-sharing`), sem o texto com o link. O botão do Instagram existe, com as mesmas condições do iPhone (App ID da Meta e Instagram instalado), pelo módulo `modules/niks-instagram-stories/android` (Intent oficial `com.instagram.share.ADD_TO_STORY`, imagem por FileProvider próprio, só o cache do app). "Story" vai como fundo e "Publicação" como adesivo sobre o degradê.
- Links da loja (`lib/linksLoja.ts`): a tela "Atualize" abre o Google Play; o convite de grupo leva os dois links (Google Play e App Store), porque quem recebe pode ter iPhone. A imagem da estante diz "Baixe o NIKS no Google Play". Os links só funcionam depois que o app estiver publicado.
- Paywall do onboarding (`paywall-soft`): o voltar do sistema não faz nada, como no iPhone, onde o onboarding não tem gesto de voltar. O voltar dentro do paywall do Superwall (tela nativa por cima) ainda precisa ser conferido na primeira build: deve contar como fechar (downsell e depois o paywall de novo).
- Apagar conta sem assinatura (`app/(onboarding)/apagar-conta.tsx`, só no Android; no iPhone a rota volta para o início): com sessão, confirma e apaga pela mesma `delete-account` do Perfil; sem sessão, pede para entrar (Google ou e-mail) e depois confirma. Entradas: "Quero apagar minha conta" no login, "Apagar minha conta" na tela "sem grupo" e a ação `apagarConta` dos paywalls do Android (o link no Superwall ainda não existe).
- Permissões (`app.json` → `android.permissions` e `blockedPermissions`; manifesto gerado com `npx expo prebuild -p android --clean` em 15/dez/2026): ficam câmera, internet, notificações, vibrar, iniciar com o aparelho (lembretes), ajuste de áudio, ID de publicidade (`AD_ID`, Paywallo e Meta) e leitura/gravação de arquivos até o Android 12. Bloqueadas: `READ_MEDIA_*`, `ACCESS_MEDIA_LOCATION`, `FOREGROUND_SERVICE_*` (mídia, sincronização, microfone, câmera, gravação de tela), microfone e sobrepor apps. A galeria é aberta pelo seletor do sistema (sem permissão); salvar imagem (colagem, estante) pede só gravação. Somam-se na compilação as permissões das bibliotecas nativas (cobrança do Google Play, estado da rede e, possivelmente, as do WorkManager); conferir o manifesto final da primeira build.
- Textos que citam Apple, Apple ID, App Store ou iPhone têm versão Android em português e inglês ("Voltar para o Google", "Baixe o NIKS no Google Play", confirmação e assinatura "do Google Play", apagar conta com o caminho do Google Play, "Abrir configurações"). Aprovados pelo Felipe em 15/dez/2026.

## Design

Fonte: Claude Design. Os projetos Figma Make são históricos. Cor principal `#FF5EA8`, fonte do sistema (SF Pro), estilos com `StyleSheet`. Kit do onboarding em `components/onboarding/kit.tsx`.
