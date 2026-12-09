# Em aberto

Atualizado em 09/dez/2026. Resolveu? Tire daqui e registre em `decisoes.md`.

## Antes de trabalhar no repo

- **Atualize o `newdesign3` antes de começar** (`git pull --ff-only`; worktree nova a partir de `origin/newdesign3`). Os PRs #11 a #15 entraram em 09/dez/2026 (ordem #12, #11, #15, #14, #13): branch antigo daqueles PRs está atrás.
- **Regra de publicação de Edge Function:** baixar a versão NO AR, conferir o registro aqui e em `servidor-e-funcoes.md`, aplicar só o próprio diff, conferir a checagem de login (`verify_jwt`) da função na lista e mantê-la, publicar e registrar a versão nova. Nunca publicar a pasta do repo inteira (ver a lista abaixo).

- **No `newdesign3` há mudanças antigas que NÃO estão no ar.** Publicar qualquer função a partir do repo leva junto o que o repo tem a mais nela. Não publicar sem testar:
  - Tradução para o inglês (estrutura de tradução, inglês desligado): termos em inglês no motor (`_shared/motor`: perfil, dores, detectar, conferência, produtos) e nos textos das funções.
  - Estante com tenho, acabou e quero no chat (`niks-chat`, consultas da estante).
  - Perfil incompleto conta como gestante no motor do scan e do lote (`analisar-produto`, `montar-rotina-com-produtos`); no lote, versão nova do prompt e do contexto.
  - Produto de casa primeiro no plano de ativos (`generate-protocol`, `recomendar-produtos`: `plano.ts`, `produtos.ts`, `recomendar.ts`, `gerar.ts`).
  - Texto novo da ferramenta de proposta do chat ("não chame no primeiro pedido") e remoção sem ingrediente (`approve-coach-protocol-change`, `niks-chat/proposta.ts`).
  - `assinatura.ts` mais novo que o de 09/nov (`assinatura`, `comprovar-assinatura` e as funções que o levam).
  - Registro de custo pelo formato novo (`analisar-produto`, `sos-espinha`).
- Conferido em 09/dez/2026, arquivo por arquivo nas 11 funções publicadas desde 08/dez: nenhuma linha do ar fica fora do repo; o que difere é código do repo ainda não publicado (lista acima) e partes de PR que não foram para todas as funções (o filtro de salicilato em `reacoes.ts`, que faltava no `generate-protocol` e no `recomendar-produtos`, foi publicado em 09/dez/2026: `generate-protocol` v70 e `recomendar-produtos` v47, sem mudança de resultado).

## Respondido pelo Felipe (01/dez/2026)

- O push da cortesia de boas-vindas **foi enviado** às usuárias.
- As tabelas `backup_protocolo_*` e o segredo `NIKS 2` **ficam por enquanto: não apagar**.

## Planejado

- **Régua da nota de compatibilidade: no ar para todas no scan desde 09/dez/2026 21:25 UTC e no `recomendar-produtos` desde ~21:56 UTC (v50).** Código em `_shared/motor/regua.ts`, `ficha.ts`, `regua-config.ts`, `regua-dados.ts` e `analisar-produto/regua.ts` (PR `feat/nota-regua`). Com OK do Felipe em 09/dez, nesta ordem: migration `20261231270000_nota_regua_config` aplicada e registrada às 21:23 UTC (a 0%; renumerada porque a `20261231260000` é a `rotina_regenerar_estante` da etapa 4); `analisar-produto` v60 às ~21:24 UTC (v59 do ar + só o diff da régua: `index.ts`, `conferir.ts` com os textos exportados, `regua.ts` e os quatro arquivos novos de `_shared/motor`; checagem de login desligada como na v59; conferido depois: código no ar igual à pasta publicada, OPTIONS 200, sem login 401); `nota_regua_config` em 100% às 21:25:37 UTC (direto, sem passar por 10%, decisão do Felipe). Os `_shared` do ar no `analisar-produto` são mais antigos que os do repo (sem os termos em inglês do detector e sem `perfilIncompleto`); os testes da régua passam com eles (a régua usa só a gestação declarada). Backup da v59, pasta publicada, diff e vigia: `~/Developer/niks-ai-backups/2026-12-09_regua_scan/`. Voltar: `update nota_regua_config set percentual = 0;` (sem republicar); voltar a função, só manual e com OK: publicar a pasta `ar-v59`.
  - **`analisar-produto` v61 (09/dez/2026, ~21:52 UTC)** = v60 do ar + só a fragrância do scan de rosto (`ficha.ts`, `regua.ts`): a contraindicação "produtos_com_alta_fragrancia" (e qualquer outra de fragrância) só conta para pele sensível ou com reação declarada E com a fragrância antes da linha de ~1% (o 1º conservante, espessante ou quelante; nome com tradução entre parênteses também marca). Sem lista, não conta. Simulado antes nos 11.936 scans de 25/nov a 09/dez: 200 perdem essa ressalva, 70 passam de "com ressalva" a "pode usar", nenhum bloqueio de segurança muda; nos 6 scans desde 21:25, nenhum muda. Checagem de login como na v60; conferido depois: código no ar igual à pasta publicada, OPTIONS 200, sem login 401. Voltar: publicar a pasta `conf_v60` do backup.
  - Vigia até 10/dez/2026 21:25 UTC (a cada 5 min): volta a régua para 0% (só configuração, nunca publica) se aparecer gestante (grávida, amamentando, tentando) com "pode usar" em produto com retinoide, salicílico, peróxido ou hidroquinona; se a régua não for aplicada em mais de 1% dos scans (com 100 ou mais); ou se a mediana do tempo do scan subir mais de 1 s no mesmo modelo (30 ou mais antes e depois). Erro novo de scan em `erros_app` só vira aviso no log (decisão de 09/dez/2026, ver "Vigias: cada um volta só o que é dele"). Erro da API conta como leitura que falhou. Log: `vigia/vigia.log` na pasta do backup. Comparação antes x depois devida em 10/dez.
  - A chave vale para as duas funções: `update nota_regua_config set percentual = 0;` desliga a régua no scan e na recomendação juntos.
  - Pendente:
  - **`recomendar-produtos` v50 no ar (09/dez/2026, ~21:56 UTC), régua para todas (chave a 100%).** = v49 do ar (etapa 4 da sessão de consertos, publicada às 21:47 UTC: pré-limpeza, esfoliante, máscara e segundo creme de olhos) + só o diff da régua com a reserva e a regra da fragrância. O diff encaixou limpo (as mesmas linhas do diff preparado sobre a v48). Checagem de tipos igual à v49; testes do motor: 167 passam, 1 falha que já falha igual na v49 pura (`adotar_test`, mandélico no lugar do azelaico, arquivo de teste da branch de consertos). Conferido logo antes de publicar que o ar seguia na v49 com o mesmo código; depois: código no ar igual à pasta publicada, OPTIONS 200, sem login 401, checagem de login desligada como na v49 (a função confere a sessão dentro). **Quem for mexer no `recomendar-produtos` parte da v50.** Backup da v49, pasta publicada, diff e testes: `~/Developer/niks-ai-backups/2026-12-09_regua_recomendar/` (`ar_v49`, `novo_v50`, `diff_v49_v50.diff`). Voltar só a régua na recomendação sem republicar não dá (a chave é a mesma do scan); voltar a função, só manual e com OK: publicar `ar_v49`.
  - Reserva (aprovada em 09/dez/2026): quando nenhum produto do passo chega a 75, entra só o de maior nota entre os "com ressalva", nunca um "evitaria". Simulado nas 1.244 recomendações de 02 a 09/dez (números aprovados): 3.328 dos 17.641 produtos recomendados saem (19%; 1.179 dos 6.081 principais), nenhum passo fica vazio, 464 passos usam a reserva (salicílico, olhos com cafeína, retinoide e AHA em pele sensível), 888 ficam com menos de 3 opções, nenhum "evitaria" recomendado. A recomendação salva só muda quando é refeita (scan novo ou troca de perfil).
  - O que a régua muda no `recomendar-produtos` (só para quem cai na chave `nota_regua_config`; fora dela, nada): `_shared/motor/produtos.ts` ganha o filtro `pelaRegua` (só entra produto com nota ≥ 75, ordenado pela nota); `_shared/motor/recomendar.ts` aplica esse filtro aos candidatos de cada passo no motor v2; `recomendar-produtos/index.ts` aplica no caminho antigo e passa a ler também `dor_principal` e `isotretinoina` de `users`; `_shared/motor/regua-dados.ts` lê as listas do catálogo (`produtos_ingredientes.produto_id`, status ok) e a estante; `_shared/motor/regua-config.ts` lê a chave. Arquivos novos que vão junto: `regua.ts`, `ficha.ts`, `remedio.ts` (já existente).
  - Remédio de receita (aprovado em 09/dez/2026): hidroquinona e remédio pelo nome (`remedio.ts`) dão "evitaria" só para gestante, tentante ou amamentando (e retinoide/peróxido de receita com isotretinoína); para o resto, "com ressalva" com o aviso "Use como seu dermatologista orientou." (ressalva `medicamento`, que "já usa sem reação" não tira).
  - "Indicado pela dermatologista": a função aceita (`indicadoDermato`, piso 85, barreira e rosácea viram aviso), mas não há campo no app. Fica para a build.
  - Textos dos motivos aprovados pelo Felipe em 09/dez/2026 (o de quando a régua libera o que a IA tinha cortado: "Pela composição, este produto combina com a sua pele."). Pesos aprovados como ponto de partida, a revisar com dermatologista.
  - A tela do scan não mostra `ressalvas`: com a régua, o texto de cada motivo também vai para `avisos`. O resumo escrito pela IA não é reescrito quando só muda entre "pode usar" e "com ressalva".
  - Códigos novos de ressalva (`sensibilidade_fragrancia`, `sensibilidade_oleo`, `sensibilidade_alcool`, `reacao_familia`, `gestacao_sem_resposta`, `medicamento`): conferir se algum relatório ou o app depende da lista fechada antiga.
- Alarme volta em breve.
- Chat de suporte no app ([servidor](servidor-e-funcoes.md#suporte-planejado)).
- Rotina a partir da estante: [plano](plano-rotina-estante.md), aprovado em 09/dez/2026. Etapa 0 (`fix/consolidar-ar`) no `newdesign3`. Etapa 1 (`feat/rotina-gravador-unico`): migration e as três funções no ar em 09/dez, chave em 10% das contas desde 09/dez/2026 17:50 UTC (701 sorteadas, sem contas internas; monitor diário em `scripts/monitor/gravador-unico.sql`). Em 09/dez, das 18:55 às 18:59 UTC, a lista ficou vazia por alarme falso do vigia automático (resposta 502 da API do Supabase lida como disparo; o grupo não tinha erro). Voltou com o mesmo sorteio: as mesmas 701 contas, lista de ids guardada na pasta de backups do gravador único; build e `todas` depois.
- **Produto dela com prioridade e passo em dobro por categoria: no ar desde 09/dez/2026** (migration `20261231250000_rotina_produto_dela` aplicada às 20:27 UTC; `montar-rotina-com-produtos` v41). Aprovado em 09/dez/2026. Acompanhar `rotina_produto_dela_mantido` em `rotina_eventos`. Vale só para as contas do gravador único, quando o lote (novo ou antigo) ou a compra regrava a rotina (`rotina_com_preservados`).
  1. Passo dela (`usuaria`, `chat` ou `scan_avulso`, que ela escaneou e pôs na rotina) e passo da lista nova fazem o mesmo papel quando têm o mesmo período e a mesma categoria (`categoria_passo`: limpeza, demaquilante, tônico, hidratante, protetor, olhos) ou o mesmo nome. Sérum/tratamento só pelo mesmo nome: séruns diferentes convivem. Sem categoria (água termal, bruma, máscara, essência, labial, protetor em pó): só pelo nome. A dupla limpeza da noite do motor (demaquilante + limpeza) são duas categorias.
  2. Mesmo papel: fica um só. O dela, na posição do do motor, se tiver produto dela ("tenho"); senão o do motor. Um segundo passo dela com produto dela para o mesmo papel fica também (escolha dela).
  3. Produto que ela pôs num passo dela (inclusive pelo scan avulso) conta como marcado para o lote (`fichasDaEstante`).
  4. A trava continua valendo. O lote grava em `rotina_lotes.resultado.fora_colecao` o que o motor deixou de fora por segurança (e o ativo forte sem lista); o passo dela com um desses produtos fica, com o motivo no aviso do passo (aviso forte da trava não é rebaixado).
  5. Evento `rotina_produto_dela_mantido` em `rotina_eventos` quando o passo dela fica no lugar do do motor.
  - Medida no grupo de 701 (09/dez/2026, rotina de hoje, simulando a regra como se a lista atual do motor fosse a do próximo lote): 118 passos em dobro em 26 contas (90 dela × dela, 26 dela × motor, 2 motor × motor). A regra tira 14 e zera o dela × motor; sobram 104 em 17 contas, quase todos passos repetidos dela com produto dela, e 2 do próprio motor.
  - Aviso do passo quando o produto tem ativo forte e não achamos a lista (aprovado em 09/dez/2026): "Não conseguimos conferir todos os ingredientes deste produto. Se ele tiver ácidos ou retinol, use só à noite e com protetor solar de dia."
  - Afeta só as contas da chave do gravador (`usa_gravador_unico`): as duas funções que chamam `rotina_com_preservados` checam a chave no começo.
- **Passos repetidos criados por ela mesma (investigar a causa).** Em 09/dez/2026, 3 contas do grupo do gravador tinham dezenas de passos dela repetidos (ex.: 8 "Sérum de Tratamento" no mesmo período, cada um com um produto). A regra do produto dela não mexe nisso (escolha dela). Ver de onde vêm (app duplicando ao adicionar? chat?).
- **Pedido de produto: "Montar minha rotina com o que eu tenho" a qualquer momento**, com botão na aba Rotina e na Estante, não só depois da compra. Hoje a única entrada permanente é a 1ª opção da folha de início do chat ("Monte uma rotina para mim com os produtos que eu tenho em casa."), que só aparece numa conversa nova ("Conversas anteriores" → "Nova conversa"); a outra é o "Escanear meus produtos" do tutorial da Rotina, que some depois de respondido. O card da Rotina saiu em 10/out/2026. Sem deep link: `lote-camera` está em `SEM_LINK`. Texto e lugar do botão pedem OK do Felipe.
- **Próxima build — tipo de pele** (aprovado em 09/dez):
  - Pergunta "Tipo de pele" (Oleosa, Mista, Normal, Seca, Não sei) como a primeira da personalização depois do scan (`components/onboarding/personalizacao.ts`), com os textos da tela antiga, gravando `skin_type`. Código na branch `feat/pergunta-tipo-pele`, sem PR e sem merge. Antes da build: testar o onboarding no simulador até a compra e conferir `users.tipo_pele` gravado. O tipo declarado passa a valer no lugar do detectado (aviso "Feito pra outro tipo de pele", recomendação de produtos, etiquetas da rotina pronta): é o efeito desejado. A tela antiga `skin-type` continua órfã.
  - As contas criadas de 16/nov até essa build ficam sem tipo declarado. Resolver com a tela "Editar perfil" (pedido de 8 usuárias), na mesma build.

## Pedidos da build 1.68 para o servidor

Escrito em 09/dez/2026 pela sessão do app (itens da próxima build, PRs sem merge). Nada aqui está no ar. Cada pedido traz o que o app manda e o que espera receber. Quem implementar: troque "pedido" por "no ar (versão, data)" e avise a sessão do app se o contrato mudar. Número da build: CONFIRMAR COM FELIPE.

### S1. O app saber se a conta está no gravador único

Hoje `usa_gravador_unico(uid)` só roda com `service_role`. O app precisa dessa resposta para mostrar "Usar o que já está na estante" (item 2). Fora do gravador, o app mostra só "Fotografar mais produtos" até a chave ir para `todas` (decisão do Felipe, 09/dez/2026).

- App: `supabase.rpc('minha_conta_no_gravador')`, sem parâmetros.
- Servidor: função `security definer` que devolve `usa_gravador_unico(auth.uid())`, com `grant execute` para `authenticated`. Sem sessão: `false`.
- Resposta: `boolean`. Erro ou função inexistente: o app trata como `false` (mostra só o lote com fotos).

### S2. Refazer a rotina a partir da estante, com proposta e teto diário

Botões "Montar minha rotina com o que eu tenho" (aba Rotina e Estante) e "Refazer minha rotina" (item 2). Hoje o `regenerate` do `recomendar-produtos` aplica direto, sem proposta e sem teto.

- App: `POST /functions/v1/recomendar-produtos`, com JWT. Corpo:
  ```json
  {
    "refazer_rotina": true,
    "modo": "propor",
    "motivo": "botao_rotina",
    "base_em": "2026-12-10T12:00:00.000Z",
    "idioma": "pt"
  }
  ```
  - `modo`: `propor` (guarda a rotina montada como proposta, sem mexer na atual) ou `aplicar` (aplica direto; usado só com `motivo: "perfil"`, ver S3).
  - `motivo`: `botao_rotina`, `botao_estante`, `perfil_menos_restritivo` ou `perfil`.
  - `base_em`: quando o app leu a rotina que está mostrando.
- Servidor:
  - só para contas do gravador, menos `motivo: "perfil"` (S3);
  - monta pela estante (etapa 4, `regenerar_minha_rotina`) sem trocar a rotina ideal, e grava `motivo_fora_rotina` como hoje;
  - teto: 1 por dia (fuso de Brasília) somando os botões; `perfil` e `contas_teste` ficam fora do teto;
  - `propor`: grava em `rotina_versoes` com `status = 'proposta'` (origem nova, por exemplo `refazer`); sem rotina ainda, aplica sempre;
  - `aplicar_proposta(versao)` e `recusar_proposta(versao)` já servem para a versão (o update em `rotina_lotes` não acha linha e não faz nada);
  - registra em `ia_custos`, sem `await`, se chamar IA.
- Resposta 200:
  ```json
  {
    "status": "proposta",
    "versao_id": "uuid ou null",
    "usados": 4,
    "total": 6,
    "passos": [
      { "periodo": "manha", "ordem": 1, "nome": "Limpeza", "dias": null,
        "produto": { "colecao_id": "uuid", "produto_id": null, "marca": "…", "nome": "…" },
        "da_estante": true, "aviso_nivel": null, "aviso_texto": null }
    ],
    "fora": [ { "colecao_id": "uuid", "marca": "…", "nome": "…", "motivo": "…" } ],
    "saiu": []
  }
  ```
  - `status`: `proposta`, `aplicada`, `igual` (nada mudaria) ou `vazia` (estante sem produto que sirva; a rotina atual fica).
  - `usados` e `total`: alimentam o texto aprovado "Montamos uma rotina com {{usados}} dos seus {{total}} produtos. Sua rotina atual não foi alterada." (`total` = itens "tenho" considerados).
  - `da_estante`: produto que veio da estante dela (selo "da sua estante", item 10).
  - `saiu`: só para `motivo: "perfil"` (S3).
- Erros:
  - 409 `{ "erro": "fora_do_gravador" }`;
  - 429 `{ "erro": "teto_do_dia", "proximo_em": "ISO" }`;
  - 422 `{ "erro": "sem_rotina_ideal" }`, se faltar o protocolo.

### S3. Refazer quando o perfil fica mais restritivo (segurança)

Decisão do Felipe (09/dez/2026): quando o perfil fica mais restritivo (gestante, tentante, amamentando, isotretinoína `sim`, reação nova), a rotina é refeita **sem perguntar**, e o app mostra o que saiu e por quê. Quando fica menos restritivo, o app só pergunta se ela quer refazer (S2 com `motivo: "perfil_menos_restritivo"` e `modo: "propor"`). Liga com "A trava não revê a rotina quando o perfil muda" em Segurança.

- App: depois de gravar o perfil em `users`, chama S2 com `{ "refazer_rotina": true, "modo": "aplicar", "motivo": "perfil", "idioma": "pt" }`.
- Servidor:
  - vale para **todas as contas**, dentro ou fora do gravador (é segurança);
  - sem teto;
  - refaz primeiro a rotina ideal (`protocolos`) e a recomendação (`recomendacoes_produtos`) com o perfil novo, depois a Minha rotina;
  - passo dela (`usuaria`) com produto contraindicado: tirar ou manter com aviso forte. CONFIRMAR COM FELIPE (ver Segurança, item 4);
  - grava pela `aplicar_rotina` (origem `perfil`), então a anterior fica em `rotina_versoes`.
- Resposta: a mesma de S2, com `status: "aplicada"` e `saiu`:
  ```json
  [ { "nome": "Sérum de ácido salicílico",
      "produto": { "marca": "…", "nome": "…" },
      "motivo_codigo": "gestacao",
      "motivo": "Ácido salicílico não é indicado na gestação." } ]
  ```
  - `motivo_codigo`: `gestacao`, `tentante`, `amamentando`, `isotretinoina` ou `reacao`;
  - `motivo`: texto pronto para a usuária, com o idioma pedido.
  - O app monta o aviso com essa lista.
- Rede de segurança no banco: o gatilho `after update` em `users` da proposta de Segurança continua necessário para builds antigas e quando o app falha na chamada.

### S4. `analisar-produto` com o produto corrigido pela usuária

Item 7: depois do scan, "Identificamos X. É esse?", com alternativas e busca por nome. Hoje `productName` é só uma dica "não verificada" e não troca a identificação.

- Resposta do scan, campo novo: `alternativas` com até 3 outras leituras da identificação.
  ```json
  "alternativas": [ { "marca": "…", "nome": "…", "produto_id": "uuid ou null" } ]
  ```
  Sem alternativas: `[]`.
- Corrigir: o app reenvia o mesmo corpo de hoje (`images`, `clientScanId` novo, `idioma`) com:
  ```json
  "novaAnalise": true,
  "corrige_scan_id": "uuid do scan anterior",
  "produtoCorrigido": { "produto_id": null, "marca": "…", "nome": "…", "variante": "…" }
  ```
  - `produto_id`: só quando ela escolheu do catálogo.
- Servidor:
  - pula a identificação por IA e usa `produtoCorrigido` para `produto_chave`, para a busca da lista de ingredientes e para a análise;
  - grava um scan novo com um vínculo ao corrigido (coluna nova, por exemplo `corrige_de`).
- Resposta: igual à de hoje, mais `produto_corrigido: true`.
- Busca por nome: no começo o app busca só no catálogo (`produtos`, leitura que o app já faz). Uma busca mais ampla (tabela de ingredientes) fica para depois: a busca está desligada até o OK (regra da `produtos_ingredientes`: busca e integração só com OK do Felipe).

### S5. Coluna de variante na estante

Item 7, editar produto da estante: nome, marca e foto o app já consegue gravar (`colecao_produtos.nome`, `marca`, `imagem_url`, `product_scan_id`; RLS de update da dona). Falta a variante (cor, FPS, tamanho).

- Migration: `alter table colecao_produtos add column variante text;` (sem índice).
- O app só lê ou grava `variante` depois da migration aplicada (o PostgREST recusa o select inteiro com coluna que não existe). Até lá, o campo não aparece.

### S6. `delete-account` apagar tudo das tabelas novas

"Excluir minha conta e meus dados" (item 8) usa a `delete-account` (v23), que apaga os arquivos e o usuário do Auth; as tabelas dependem da cascata.

- Conferir em produção (com uma conta de teste criada para isso, listando antes) que nada sobra com o `user_id` dela em:
  - `rotina_versoes`, `rotina_estado`, `rotina_lotes` (e o bucket `rotina-lotes`), `rotina_eventos`;
  - `minha_rotina_backup`, `minha_rotina_passos`, `colecao_produtos` (e o bucket `colecao`);
  - `product_scans` (atenção ao `cache_de`, que aponta para outro scan);
  - `ia_custos`, `erros_app`, `suporte_mensagens` e as tabelas de grupos.
- `ia_custos`: apagar ou anonimizar. CONFIRMAR COM FELIPE.
- Lembrar a armadilha dos gatilhos AFTER que gravam em tabela com FK para `users` durante a cascata (`licoes-tecnicas.md`).
- Contrato com o app: o mesmo de hoje. `functions.invoke('delete-account')` devolve 200 quando apagou tudo e erro quando não; o app só sai da conta se não houve erro.

## Decisões de produto em aberto

- **"Esqueceu sua senha?"** não tem ação no login.
- **Aviso de versão nova** nunca apareceu porque a loja publica "1.0.67". Resolve-se quando a loja publicar "1.67", igual ao binário.
- **Retomada do pós-compra**: o progresso vale 7 dias, mas o sinal de compra vale 24 h. Sem conta, pela leitura do código, o limite real é 24 h. Não testado.
- **`pc-camera`** não está em `SEM_LINK` (`app/+native-intent.tsx`).
- **Textos propostos**: aviso de troca de produtos (há registro de aprovação em 01/dez; o comentário no código não mudou e o texto não tem inglês), perguntas e demo do onboarding, que usa uma marca real.
- **SOS espinha** sem revisão médica dos prazos. Números ("200 mil", "237.887"), depoimentos e fotos: confirmar fonte e autorização.
- **Funções do repo não publicadas**: publicar ou manter a diferença documentada.
- **"Tenho" que veio do catálogo posto num passo** (bug corrigido no #11; os dados ainda não foram mexidos). Em 09/dez, entre os 1.719 itens do catálogo com "tenho":
  - 898 (567 contas) nasceram na estante no mesmo instante, até 2 min, em que entraram num passo: é o caminho do bug;
  - 242 entraram num passo depois;
  - 579 estão só na estante: provavelmente "Tenho em casa".

  Proposta de correção: aprovada em princípio pelo Felipe em 09/dez, **ainda não rodar**:
  1. backup dos 898 (id e status);
  2. `update colecao_produtos set status = 'quero_comprar' where id in (<lista>)`, só pela lista de ids e só nos que continuam `tenho` sem `marcado_em`.

  **Condição:** rodar depois que a build nova (com o conserto) estiver na loja. Antes disso, a 1.66 continua criando itens assim, e a correção teria de ser repetida.

  Conferido em 09/dez: a 1.66 (versão mínima) já exibe "quero_comprar":
  - estante: item apagado, com ponto rosa;
  - passo da rotina: selo "Quero comprar";
  - já existem 7.044 passos de 1.542 contas apontando para itens "quero_comprar", criados pelo motor novo.

  Efeitos de virar "quero_comprar" (o passo continua com o produto):
  - `recomendar-produtos`: o item deixa de contar como "de casa"; o produto ainda pode ser recomendado como do catálogo;
  - `niks-chat` e `analisar-produto`: o passo vai para a IA com "(ela ainda não tem, quer comprar)";
  - `sos-espinha`: o produto entra na lista "não tem agora";
  - app: o item sai da lista "Da sua estante" na escolha de produto do passo;
  - missões: 73 contas ficam sem nenhum "tenho" e a missão de produto de casa volta a aparecer.
- **Estante sem a marca dela:** hoje, 15.836 dos 20.905 itens "tenho" (1.963 de 2.284 contas) não têm a marca e ficam fora do paliativo do lote. 1.242 contas ficam só com as fotos do próximo lote. A marca vai se acumulando com a build nova; a confirmação da estante entra na etapa 5.
- **Versão mínima 1.67** (`grupos_config.versao_minima`, linha 1; hoje `'1.66'`): subir quando a 1.67 estiver na loja. As builds antigas já gravam pela `aplicar_rotina` desde a etapa 1. Só as edições manuais diretas continuam.

## Segurança (prioridade alta)

- **A trava não revê a rotina quando o perfil muda.** O gatilho `minha_rotina_trava` só confere um passo quando ele é gravado (insert, ou update de produto, nome ou ingrediente). Se o perfil passa a gestante, amamentando, tentante, isotretinoína ou ganha uma alergia, os passos que já estão na Minha rotina ficam como estavam, sem aviso. Não há gatilho em `users` que refaça a conferência. Achado em 09/dez/2026 no teste do gravador único: um sérum de ácido salicílico continuaria na rotina de uma conta marcada como gestante (pela decisão de 16/nov, salicílico fica fora da gravidez).
  - Tamanho em 09/dez/2026 (conta por baixo: só nome e ingrediente do passo e produto do catálogo, sem os scans): 36 contas e 49 passos que a trava barraria hoje, 32 deles sem aviso. São 6 contas com gravidez, tentativa ou amamentação declarada e 1 com isotretinoína; o resto entra pela regra de perfil incompleto.
  - **Proposta (não implementada):**
    1. Uma função `rever_rotina_por_perfil(uid)` com a mesma regra da trava (`perfil_seguranca`, `codigos_contraindicados`, `texto_contraindicado`, `seguro_gestante`). Passo contraindicado sai; passo cujo problema é só o produto fica, sem o produto. Grava pela `aplicar_rotina` (origem nova `perfil`), então a rotina anterior fica em `rotina_versoes` para voltar quando o perfil voltar.
    2. Chamada por um gatilho `after update` em `users` quando o perfil fica mais restritivo (`pregnancy_status`, isotretinoína, alergia) e, com o mesmo critério, sobre a rotina ideal (`protocolos`) e o cache de `recomendacoes_produtos`.
    3. Evento `rotina_revista_perfil` com a lista do que saiu e um aviso para ela no app (algo como "Por causa da gestação, tiramos X da sua rotina"). Texto pede OK do Felipe.
    4. Passo que ela mesma escolheu (`usuaria`): decidir entre tirar ou só marcar com o aviso forte, como a trava já faz quando ela escolhe pelo app. CONFIRMAR COM FELIPE.
    5. Uma passada única nas contas de hoje, com lista e OK antes, e backup.

## Técnico

- `montar-rotina-com-produtos`, `approve-coach-protocol-change` e `niks-chat` foram publicadas em 09/dez/2026 como a versão que estava no ar mais o diff do PR #11 (gravador único), não a partir do `newdesign3`. O repo continua à frente do ar nessas três ([servidor-e-funcoes.md](servidor-e-funcoes.md#repo--ar)). O próximo deploy delas a partir do `newdesign3` leva junto o que ainda não foi publicado: tradução para inglês (etapa 3), estante separada em tenho, acabou e quero no chat, `rotina: 'ideal'` no contexto do lote e o `assinatura.ts` novo. Testar isso antes de publicar.
- **Troca para o `gpt-6-luna` (09/dez/2026): no ar a 100% nas quatro funções.**

  | Função | Antes | Versões publicadas | `ia_modelos_config` |
  |---|---|---|---|
  | `analisar-produto` | 53 | 54 (luna), **57** (effort pela config) | 100%, `esforco = 'low'` desde 19:29 UTC |
  | `analyze-skin` | 61 | 62 (luna), 63 (effort pela config), **64** (prompt do tipo de pele) | 100%, `esforco = 'low'` desde 19:48 UTC |
  | `analyze-skin-app` | 28 | 29 (luna), 30 (effort pela config), **31** (prompt do tipo de pele) | 100%, `esforco = 'low'` desde 19:48 UTC |
  | `analise-rapida` | 15 | **16** | 100%, effort padrão |

  - Linha do tempo (UTC): 0% ao publicar; 10% às 18:32; 100% às 18:37. Migrations `20261231200000_ia_modelos_config` e `20261231240000_ia_modelos_esforco` (coluna `esforco`; vazio = padrão do modelo) aplicadas e registradas.
  - A v57 do `analisar-produto` é a v56 do ar (v55 da nota estável + reserva da busca de ingredientes, da outra sessão) mais só o meu diff: `esforco` em `_shared/modelo-novo.ts` e `reasoning_effort` no `roteador.ts`. Só o modelo novo recebe o effort; o mini de reserva segue sem. Conferido depois de publicar: OPTIONS 200, sem login 401, `produto_chave` e `perfil_hash` gravando, identificação pelo luna. **Quem for mexer no `analisar-produto` parte da v57.**
  - Por que `low` no scan (teste offline, 40 produtos × 3 perfis × 3 rodadas): 7,5 s de média e p90 de 9,4 s, contra 12,4 s e 17,1 s do luna padrão (`medium`). Qualidade quase igual à do padrão e bem melhor que a do mini: falso alarme para gestante 3 de 119 (mini 14), veredito mudou entre rodadas 6% (mini 16%).
  - Rosto com `low` (teste offline no `analyze-skin`, 60 selfies × 3 rodadas): 14,1 s de média e p90 de 15,5 s, contra 23,3 s e 26,9 s do padrão, com consistência parecida. Mais peles classificadas como normal e menos como mista; a concordância com a produção não piorou. Aplicado: v63 e v30 são a v62 e a v29 do ar mais só o diff do `esforco` (igual ao do scan), conferidas depois de publicar (OPTIONS 200, sem login 400 como antes, análise real respondida pelo luna). Nas 5 primeiras análises reais com `low` (até 20:23 UTC): todas no luna com `low`, nenhuma na reserva, média de 14,1 s e 13,0 s. **Quem for mexer no `analyze-skin` ou no `analyze-skin-app` parte da v64 ou da v31.**
  - Vigia até 10/dez 21:00 UTC: volta as quatro funções para 0% (só configuração, nunca publica) se a reserva passar de 20% ou o tempo médio passar do tempo-limite numa função com ≥ 5 tentativas, ou se aparecer erro novo em `erros_app` no scan, no rosto ou na rápida. Erro da API conta como leitura que falhou, nunca como disparo. Log: `~/Developer/niks-ai-backups/2026-12-09_luna/vigia/vigia.log`.
  - Backups: v53/v61/v28/v15 em `~/Developer/niks-ai-backups/2026-12-09_luna/ar/`; v56 em `~/Developer/niks-ai-backups/2026-12-09_luna_esforco/ar-v56/`. v62/v29 em `~/Developer/niks-ai-backups/2026-12-09_luna_esforco_rosto/ar/`. Voltar o effort: `update ia_modelos_config set esforco = null where funcao in ('analisar-produto','analyze-skin','analyze-skin-app');`
- **Tipo de pele instável no rosto** (`analyze-skin` e `analyze-skin-app`): em ~1/4 a 1/3 das análises repetidas da mesma selfie o tipo de pele muda, em todos os modelos. O prompt atual dá critérios vagos (mista e normal se sobrepõem) e manda ignorar o tipo declarado ("Nunca priorize o declarado sobre o visível").
  - Teste offline de 09/dez (luna `low`, 3 rodadas, 60 selfies sorteadas + 30 de quem declarou o tipo; US$ 0,87): prompt novo com critérios em passos e "foto ambígua → vale o declarado". Com tipo declarado, a troca entre rodadas caiu de 30% para 0% e a concordância com o declarado subiu de 62% para 100% (antes: Oleosa 37%, Seca 33%, Normal 72%, Mista 100%). Sem gabarito de dermatologista, não dá para saber se alguma dessas deveria ter contrariado o declarado.
  - **Sem tipo declarado ou "Não sei", a troca mista↔normal continua em ~1/4 (28,6% → 25%), e nenhuma versão do prompt resolveu** (uma variante sem "poros fazem oleosa" foi a 39%).
  - Decisão de 09/dez: prompt novo só para quem declarou Oleosa, Mista, Normal ou Seca (comparação exata; o tipo detectado de um scan anterior, minúsculo, não conta); o resto segue com o prompt de antes. Publicado com OK em 09/dez: `analyze-skin` v64 (da v63) e `analyze-skin-app` v31 (da v30), só o diff do prompt. Conferido depois de publicar: OPTIONS 200, sem login 400 como antes, e duas análises reais respondidas pelo luna `low` (declarou Oleosa → "oleosa"; sem tipo → "normal"). Teste `tipo_pele_test.ts` nas duas: o texto novo só entra com Oleosa/Mista/Normal/Seca. Backups da v63/v30, diff e testes em `~/Developer/niks-ai-backups/2026-12-09_prompt_tipo_pele/`.
- **Tela "Tipo de Pele" órfã no onboarding desde ~16/nov/2026**: 0 de ~3.700 contas criadas desde 16/nov têm `tipo_pele` (de 28/set a 08/nov, entre 38% e 71% por semana). No commit `6aac4a5` (08/nov, "novo fluxo, scan inicial e boas-vindas"), a idade (`birthday.tsx`) passou a levar a "o que mais te incomoda" e ao mapa do rosto, em vez de gestação → alergias → "Seu potencial" → tipo de pele. Gestação, alergia, sol e protetor foram para a personalização depois do scan (`components/onboarding/personalizacao.ts`); o tipo de pele não foi, e nenhum commit, comentário ou doc registra a saída como decisão. Sem ele, a análise de rosto não recebe tipo declarado. Não foi de propósito (Felipe, 09/dez). Volta na próxima build (ver Planejado).
- **`analisar-produto` no ar: v61 (09/dez/2026, ~21:52 UTC) é a versão de referência. Quem for mexer no `analisar-produto` parte da v61.** A v61 é a v60 mais só a regra da fragrância do scan de rosto na régua; a v60 é a v59 mais só a régua da nota (ver Planejado). A v59 é a v58 (v57 + detector em português) mais só a lista inteira na conferência: com a lista de ingredientes conferida (a IA confirmou que é o produto da foto, `ingredientes_fonte`), os bloqueios de gestação, isotretinoína e reação do `conferir.ts` olham todos os ingredientes, não só os ativos que a IA listou. Ácido lático, glicólico, málico ou tartárico depois da linha de ~1% (conservante, fragrância, espessante, quelante) é ajuste de pH e não conta. Barreira e rosácea continuam só pelos ativos da IA. Checagem de login do gateway desligada, como na v58 (a função confere a sessão dentro). Conferido depois de publicar: código no ar igual à pasta publicada, OPTIONS 200, sem login 401. Nos 3.649 scans dos últimos 90 dias que usaram lista, 2 mudariam de veredito (mesma conta tentante, produto com salicílico no meio da lista). Backup da v58, pasta publicada, diff e testes: `~/Developer/niks-ai-backups/2026-12-09_lista_inteira/`. Voltar: publicar a pasta `ar-v58` do backup.
  - Fica de fora: produto cuja lista existe na tabela mas não chegou à IA (identificação falhou) ou que a IA recusou. Ali a conferência continua só com os ativos que a IA leu.
  - Quando o ativo vem só da lista, o aviso usa o nome curto da família (ex.: palmitato de retinila aparece como "retinol").
- **Vigias: cada um volta só o que é dele (combinado em 09/dez/2026, sessões [MODELOS] e régua).** Hoje dois vigias olham o mesmo sinal, erro novo de scan em `erros_app`, e cada um voltaria a sua mudança por um erro da outra: o do luna (`2026-12-09_luna/vigia`) poria as quatro funções do luna a 0% por um erro da régua, e o da régua (`2026-12-09_regua_scan/vigia`) poria a régua a 0% por um erro do luna. `erros_app` não diz qual mudança causou o erro. Daqui em diante:
  - Cada vigia só dispara pelo sinal que é só dele: o do luna pela reserva e pelo tempo do modelo; o da régua por gestante com "pode usar" em produto de risco, por scan sem a régua e pelo tempo do scan no mesmo modelo.
  - Erro novo de scan em `erros_app` vira aviso no log dos dois vigias, sem voltar nada sozinho; quem vê o aviso descobre a causa e avisa o Felipe.
  - Os vigias que já estão rodando seguem como estão até mudarem por decisão do Felipe; nenhum vigia mexe na configuração do outro.
- **Regra para as duas sessões (09/dez/2026), `analisar-produto`:** antes de publicar, baixar a versão no ar, conferir o registro neste arquivo e aplicar só o próprio diff em cima. Depois de publicar, registrar aqui a nova versão (número, data e o que mudou). Voltar versão de função é só manual, com OK do Felipe: os vigias automáticos só mudam configuração (percentual em `ia_modelos_config`).
- **Busca de ingredientes com reserva da OpenAI (09/dez/2026 19:20 UTC): `analisar-produto` v56 e `montar-rotina-com-produtos` v39.** As duas são a versão anterior (v55 e v38) mais só a reserva da busca (`busca_reserva.ts`, `ingredientes.ts`, `_shared/modelo-novo.ts` no montar-rotina). **O `analisar-produto` já está na v57 (item acima); o `montar-rotina-com-produtos` parte da v39.** Backup das anteriores: `~/Developer/niks-ai-backups/2026-12-09_nota_estavel/analisar-produto_v55` e `~/Developer/niks-ai-backups/2026-12-09_busca_reserva/`. Reserva a 100%. Pendente:
  - As linhas presas ("buscando" de 07 a 09/dez) estão sendo buscadas em lotes pela função temporária `ingredientes-piloto`, até 70 buscas por dia. **Apagar a `ingredientes-piloto` quando a fila esvaziar.**
  - Acompanhar até 10/dez: vigia volta a reserva da busca para 0% se o gasto do dia passar de US$ 3, se mais de 70% das listas achadas forem reprovadas pela conferência ou se aparecer erro novo de tela. Não republica versão.
  - O texto da busca manda copiar a lista "como está na página": site brasileiro com a lista em português sai em português (4 dos 19 achados no piloto). A conferência aceita isso só para site oficial `.br`. Decidido (09/dez/2026): a lista em português serve, desde que o detector reconheça os ativos de risco em português (`detectar.ts`, `casa.ts`, teste `detectar_pt_test.ts`). Publicado em 09/dez/2026: `analisar-produto` v58 (v57 + português, versão de referência no ar), `montar-rotina-com-produtos` v40, `generate-protocol` v69, `recomendar-produtos` v46 e `identificar-produto-casa` v4 (as três últimas também com o filtro de salicilato de filtro solar). Depois, só com o filtro de salicilato no `reacoes.ts`: `generate-protocol` v70 e `recomendar-produtos` v47. Checagem de login do gateway igual à de antes em cada uma.
- **`analisar-produto` v55 no ar desde 09/dez/2026 18:48 UTC (PR #13, branch `feat/scan-nota-estavel`).** É a v54 (troca do `gpt-6-luna`) mais: nota estável (`cache.ts`), reserva da identificação (`identificar_reserva.ts`), salicilato de filtro solar que não conta como ácido salicílico e remédio de receita igual ao lote (`_shared/motor/remedio.ts`). **Quem for mexer no `analisar-produto` parte da v55.** Backup da v54 e diff: `~/Developer/niks-ai-backups/2026-12-09_nota_estavel/`. Migrations `20261231210000_scan_nota_estavel` e `20261231220000_ia_modelos_identificar` aplicadas e registradas em 09/dez. Identificação (`analisar-produto-identificar`) ligada a **100%** às 18:51 UTC, tempo-limite 8 s.
  - Acompanhar até 10/dez: vigia automático volta a identificação para 0% se ela cair na reserva em mais de 20% dos scans, se somar mais de 10 s ao scan ou se aparecer erro novo de tela ligado ao scan em `erros_app`. Não republica versão.
  - O luna na análise do scan está a 100% desde 18:37 UTC (outra sessão) e levou 11–16 s nas primeiras análises, contra 4,4 s do `gpt-5.4-mini`. O scan ficou mais lento por isso, não pela identificação. CONFIRMAR COM FELIPE se mantém.
  - Voltar: `update ia_modelos_config set percentual = 0 where funcao = 'analisar-produto-identificar';` Voltar a função: publicar a pasta `analisar-produto_v54` do backup.
- **Botão "Analisar de novo" no resultado do scan (build futura).** O servidor já aceita `novaAnalise: true` (análise nova de propósito, sem o cache da nota estável); nada no app manda hoje. Texto do botão: CONFIRMAR COM FELIPE.
- Apagar `motor-teste` (era temporária).
- Cupom aposentado: desligar a campanha no Superwall, as funções e a tela.
- Refeição aposentada: remover `analyze-food`, `food-camera` e `food-report` quando nenhuma versão em uso chamar.
- Trazer a migration `20261025120000` (`create_suporte`) para o repo.
- Primeira build na pasta oficial: preparar o `ios/` ([operacao.md](operacao.md#branch-e-pastas)) e depois apagar as worktrees antigas.
- `.claude/settings.json` local tem permissões com ids de contas: não enviar ao GitHub sem limpar.
- **Anthropic: desde 07/dez/2026 nenhuma conta atende.** Contas 1 e 2 sem crédito, conta 3 no limite do ciclo. Chat, scan e SOS no `gpt-5.4-mini`, e o scan sem lista de ingredientes. A conta 1 renova no dia 17; a promoção da conta 3 acaba em 24/dez/2026.
- Registrar a migration `20261231160000` (lote antigo, já no banco desde 08/dez) com `migration repair`, sem reaplicar. Aguarda OK.
- Usuárias que ficaram sem rotina da noite pelo lote antigo antes de 08/dez (18, segundo a migration): reparadas? CONFIRMAR COM FELIPE. Em 09/dez, na Minha rotina: 1 com manhã sem noite, 12 com noite sem manhã.
- Mixpanel: a service account passou a ser só de ingestão (a JQL dá 403), e `scripts/relatorio-uso.py` parou. Quem mudou: CONFIRMAR COM FELIPE.
- `montar-rotina-com-produtos` e `analisar-produto` no ar sem "perfil incompleto conta como gestante". No que é gravado, os gatilhos do banco cobrem; o veredito exibido pelo scan, não.
- A geração sob demanda da aba Rotina não usa `comTravaDaRotina`.
- **Segurança no lote (prioridade alta), no branch `fix/seguranca-lote-medicamento`, `montar-rotina-com-produtos` v38 publicada e migration `20261231180000` aplicada em 09/dez/2026:** remédio de receita (tretinoína, Vitacid, Epiduo) saía "pode usar" no lote de gestante, tentante, amamentando ou com isotretinoína, porque o remédio era conferido antes da gravidez. Agora a gravidez e a isotretinoína vêm antes, e remédio sem contraindicação sai "com ressalva" ("Use como seu dermatologista orientou."), nunca "pode usar". Com isotretinoína, retinoide e peróxido levam aviso forte; AHA e salicílico, leve. Junto: salicilato de filtro solar (ethylhexyl salicylate, homosalate, octisalate) deixa de contar como ácido salicílico no motor e no banco (`texto_contraindicado`). Em 09/dez, nas contas que o banco trata como de risco, isso tirou a marca de 3 passos e 21 scans (93 → 90 e 512 → 491). Cópias do detector que continuam com a regra antiga (não pegam "salicylate", então sem falso positivo): `protocol-write.ts` e `recomendar-produtos`.
- **Rotinas já gravadas com produto contraindicado (corrigido em 09/dez/2026, contas que declararam gravidez, tentante, amamentação ou isotretinoína):** produto colocado pelo app (lote, catálogo) saiu do passo por `aplicar_rotina` com origem `seguranca` (migration `20261231190000`) e o motivo na versão; onde ela tinha na estante um produto seguro para o mesmo papel, ele entrou no lugar. Passo de ácido salicílico sem produto saiu ou foi renomeado, e as instruções que citavam o salicílico foram reescritas. Produto que ela mesma pôs (passo dela, ou "adicionar à rotina" depois do scan) ficou, todos com aviso forte. 12 contas, 18 passos e mais 4 instruções reescritas. Fica de fora: contas que só entram por "perfil incompleto". As instruções que citavam o salicílico foram reescritas com texto aprovado.
- **Avisar as 12 usuárias da correção acima por que o produto saiu da rotina** (mensagem no chat ou aviso na build nova). Nada foi enviado. Como e quando: CONFIRMAR COM FELIPE.
- Travas da convidada são só de interface, menos criar grupo.
- `AvisoCadeado.tsx` registra o paywall sem `syncSuperwallAttributes`.
- `analyze-skin` sem teto na chamada da OpenAI.
- "Próximas conquistas" mostra progresso zero para todas em produção.
- Horário noturno entre 00:00 e 03:59 quebra o herói da Home (a roda do Perfil deixa escolher).
- Perfil sem Termos e sem "Restaurar compra", que uma mensagem de erro manda usar.
- "Agora não" na pergunta da assinatura só vibra.
- Em `loading-rotina`, os botões "Tentar de novo" e "Entrar no app" são código morto.
- `grupo.tsx` usa `ActionSheetIOS` sem alternativa no Android.
- A trava de 7 dias do scan não existe no servidor.
- Telas e componentes órfãos (lista em [fluxos-do-app.md](fluxos-do-app.md#escondido-desligado-ou-sem-entrada)).
- E-mails ainda em código e migrations: `lib/mixpanel/perfil.ts`, `_shared/scanCutout.ts`, `20261122120000`, `20261210120000`, `20261231150000`.
- Comentários no código citam seções do README antigo: ver [historico/README.md](historico/README.md).
- Da varredura de 01/dez ([histórico](historico/varredura-2026-12-01.md)): possível travamento na câmera do scan; app fechado à força no paywall; tutorial da Rotina que some; crédito do Gemini; `share_story_concluido` que nunca chegou.
- Sentry: criar a conta e pôr o DSN no `.env`. `.env.example` não lista `EXPO_PUBLIC_SENTRY_DSN` nem `EXPO_PUBLIC_PAYWALL_REAL`.
- Pós-compra: [pendencias-pos-compra-v2.md](pendencias-pos-compra-v2.md).
