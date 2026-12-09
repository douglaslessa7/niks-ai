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

- Alarme volta em breve.
- Chat de suporte no app ([servidor](servidor-e-funcoes.md#suporte-planejado)).
- Rotina a partir da estante: [plano](plano-rotina-estante.md), aprovado em 09/dez/2026. Etapa 0 (`fix/consolidar-ar`) no `newdesign3`. Etapa 1 (`feat/rotina-gravador-unico`): migration e as três funções no ar em 09/dez, chave em 10% das contas de 09/dez/2026 17:50 UTC às 21:53 UTC (701 sorteadas, sem contas internas) em 50% de 21:53 a 22:01 UTC (3.515, mesmo sorteio, com as 701 dentro) e de volta às 701 desde 22:01 UTC, para a noite sem vigia (o Mac desligado para os vigias). Voltar a 50% depois do acompanhamento: lista `lista_50pct_3515_contas.txt`. O vigia do gravador, se disparar, põe `gravador = 'desligado'`; monitor diário em `scripts/monitor/gravador-unico.sql`). Em 09/dez, das 18:55 às 18:59 UTC, a lista ficou vazia por alarme falso do vigia automático (resposta 502 da API do Supabase lida como disparo; o grupo não tinha erro). Voltou com o mesmo sorteio: as mesmas 701 contas, lista de ids guardada na pasta de backups do gravador único; build e `todas` depois.
- **Produto dela com prioridade e passo em dobro por categoria: no ar desde 09/dez/2026** (migration `20261231250000_rotina_produto_dela` aplicada às 20:27 UTC; `montar-rotina-com-produtos` v41). Aprovado em 09/dez/2026. Acompanhar `rotina_produto_dela_mantido` em `rotina_eventos`. Vale só para as contas do gravador único, quando o lote (novo ou antigo) ou a compra regrava a rotina (`rotina_com_preservados`).
  1. Passo dela (`usuaria`, `chat` ou `scan_avulso`, que ela escaneou e pôs na rotina) e passo da lista nova fazem o mesmo papel quando têm o mesmo período e a mesma categoria (`categoria_passo`: limpeza, demaquilante, tônico, hidratante, protetor, olhos) ou o mesmo nome. Sérum/tratamento só pelo mesmo nome: séruns diferentes convivem. Sem categoria (água termal, bruma, máscara, essência, labial, protetor em pó): só pelo nome. A dupla limpeza da noite do motor (demaquilante + limpeza) são duas categorias.
  2. Mesmo papel: fica um só. O dela, na posição do do motor, se tiver produto dela ("tenho"); senão o do motor. Um segundo passo dela com produto dela para o mesmo papel fica também (escolha dela).
  3. Produto que ela pôs num passo dela (inclusive pelo scan avulso) conta como marcado para o lote (`fichasDaEstante`).
  4. A trava continua valendo. O lote grava em `rotina_lotes.resultado.fora_colecao` o que o motor deixou de fora por segurança (e o ativo forte sem lista); o passo dela com um desses produtos fica, com o motivo no aviso do passo (aviso forte da trava não é rebaixado).
  5. Evento `rotina_produto_dela_mantido` em `rotina_eventos` quando o passo dela fica no lugar do do motor.
  - Medida no grupo de 701 (09/dez/2026, rotina de hoje, simulando a regra como se a lista atual do motor fosse a do próximo lote): 118 passos em dobro em 26 contas (90 dela × dela, 26 dela × motor, 2 motor × motor). A regra tira 14 e zera o dela × motor; sobram 104 em 17 contas, quase todos passos repetidos dela com produto dela, e 2 do próprio motor.
  - Aviso do passo quando o produto tem ativo forte e não achamos a lista (aprovado em 09/dez/2026): "Não conseguimos conferir todos os ingredientes deste produto. Se ele tiver ácidos ou retinol, use só à noite e com protetor solar de dia."
  - Afeta só as contas da chave do gravador (`usa_gravador_unico`): as duas funções que chamam `rotina_com_preservados` checam a chave no começo.
- **Etapa 4: rotina montada a partir da estante: no ar desde 09/dez/2026, só para as contas da chave do gravador único** (PR `feat/rotina-da-estante`). Aprovada em 09/dez/2026 (regra A + B + C, esqueleto, lote, geração pós-compra e regeneração, só contas da chave). Código: `_shared/motor/estante.ts`; lote em `montar-rotina-com-produtos/v2.ts`; geração em `_shared/motor/recomendar.ts` (`montarProdutosV2`, função `recomendar-produtos`); migration `20261231260000_rotina_regenerar_estante` (`regenerar_minha_rotina`: troca só os passos do motor e preserva os dela). Publicado em 09/dez/2026, nesta ordem e com OK: migration `20261231260000` aplicada; `montar-rotina-com-produtos` **v42** (21:26 UTC, v41 + o diff da etapa 4); `recomendar-produtos` **v48** (21:30 UTC, v47 + o diff da etapa 4, mais `casa.ts`, `lote.ts`, `estante.ts` e `_shared/ingredientes.ts`, que o pacote não tinha). Checagem de login do gateway desligada nas duas, como antes. Volta: republicar o backup da v41 e da v47 e rodar `supabase/rollback/20261231260000_rotina_regenerar_estante_volta.sql`.
  - O `casa.ts` do `recomendar-produtos` e do `montar-rotina-com-produtos` no ar é o do repo sem o `remedio.ts` (que ainda não está no ar). O `estante.ts` não importa o `scanCutout.ts` (a comparação com a foto do lote vem do `v2.ts`), nas duas funções desde a v43/v49.
  - **Ponto de escolha isolado:** dois produtos dela no mesmo passo são decididos por `escolherEntreDela` (`casa.ts`): primeiro a prioridade (passo dela > foto/marcado > scan sem marcação), depois o critério atual (`pontos`). A régua de nota de compatibilidade que outra sessão está fazendo ([NOTA]) entra NESSA função, no lugar de `pontos`.
  - O produto que ela pôs num passo dela passa a ficar marcado (`marcado_em`) ao montar: o motor leva o produto para o passo dele e o passo dela sai; sem a marca, o produto deixaria de ser dela na montagem seguinte.
  - **Estabilidade** (09/dez/2026, no `escolherEntreDela`): o produto dela que já está num passo desse tipo na Minha rotina fica; só perde para outro dela que trate a preocupação principal quando o atual não trata. Depois: prioridade, "já usado em outro passo" (dois hidratantes) e o critério de sempre.
  - **Sérum ou tratamento dela sem passo na rotina ideal** (09/dez/2026): entra como mais um sérum do turno (no máximo 2 extras por turno, noite primeiro), sem ativo forte e com lista (ou marcado). Se o turno já tem passo com o mesmo ativo ou um incompatível, entra só nos dias em que esse passo não é usado; se esse passo é de todo dia, não entra (o tratamento do plano nunca perde dias). Ativo que a rotina já trata só entra no turno desse tratamento.
  - Textos aprovados em 09/dez/2026: passos "Tônico" e "Creme para a Área dos Olhos" (`PASSO_TONICO`, `PASSO_OLHOS`) e os essenciais de reserva (`PASSO_BASICO`).
  - Simulação (09/dez/2026, 424 das 701 contas com rotina ideal, sem gravar), com estabilidade e séruns: produtos dela na rotina 804 → 945; entram 274 que não estavam; saem 249 (99 "tenho" do catálogo; 17 de estante com mais de 40 itens; 52 por segurança; 28 trocados por outro produto dela; 51 sem passo; 2 cópias), todos de passos do motor, nenhum de passo dela. Dos 589 produtos dela em passos do motor hoje, 28 são trocados (17 porque o outro também já estava em uso no mesmo tipo de passo; 11 por outro que trata a preocupação principal ou porque o atual não faz o papel do passo novo). 21 séruns entram pelo encaixe novo. Nenhum ativo de risco para gestante; nenhum scan sem marcação e sem lista em tratamento. 201 das 424 têm rotina ideal do motor antigo: no ar, a geração refaz a rotina antes (números aproximados).
  - **Os que ficavam sem passo (decidido em 09/dez/2026; no ar desde 09/dez/2026: `montar-rotina-com-produtos` v43 às 21:46 UTC e `recomendar-produtos` v49 às 21:47 UTC, cada uma = a versão anterior + só esse diff, checagem de login desligada como antes):**
    - água micelar e óleo de limpeza dela: pré-limpeza da noite (limpeza dupla), antes da limpeza; o de maior prioridade; o outro sai com "Você já usa o [produto] para isso.";
    - esfoliante dela: 1 noite por semana, numa noite sem ativo forte nem ativo que não combine com o dele (não conta no limite de 2 fortes). Fica fora, com o motivo, na gravidez/amamentação/tentante se tiver ácido, com a barreira fragilizada, na pele sensível, com acne inflamada no scan (pápulas, pústulas, nódulos, cistos, padrão inflamatório ou acne moderada/grave) e sem a lista de ingredientes. Sem noite livre: "Todas as noites da sua rotina já têm um ativo forte, e somar mais um pode irritar.";
    - máscara dela: 1 noite por semana (noite diferente do esfoliante quando dá); máscara com ácido ou ativo forte segue as regras do esfoliante; máscara e esfoliante de lábios não entram;
    - o segundo creme de olhos (e o segundo de qualquer tipo de produto de um só por rotina: pré-limpeza, esfoliante, máscara, tônico, limpeza, hidratante, protetor) sai com "Você já usa o [produto] para isso.";
    - textos novos, ainda para o Felipe conferir (CONFIRMAR COM FELIPE): passos "Esfoliante" e "Máscara" (instrução e 3 passos, em `casa.ts`, `PASSO_SEMANAL`) e os motivos do esfoliante ("Esfoliar pode irritar enquanto sua barreira se recupera.", "Esfoliar pode irritar a sua pele, que é sensível.", "Esfoliar pode irritar as espinhas inflamadas. Ele volta quando elas melhorarem.", "Sem a lista de ingredientes, não dá para saber se ele tem ácido, então ele fica fora por enquanto.").
    - Simulação com isso (mesmas 424 contas): produtos dela na rotina 945 → 962; entram 288 que não estavam; 64 pré-limpezas, 7 esfoliantes e 15 máscaras semanais; esfoliantes fora: 23 por pele sensível ou acne inflamada, 4 por gravidez, 12 sem lista ou de lábios, 5 sem noite livre; nenhum produto com risco na gravidez.
  - **Atenção, sessão [NOTA]:** a próxima mudança no `recomendar-produtos` parte da **v49** no ar.
  - Em aberto: na geração, os motivos saem em português também para a conta em inglês (decidido em 09/dez/2026: fica assim por enquanto, o inglês está desligado no app). "Alternar dias" entre dois produtos dela no mesmo passo não foi feito (a estabilidade resolve a troca).
- **Passos repetidos criados por ela mesma (investigar a causa).** Em 09/dez/2026, 3 contas do grupo do gravador tinham dezenas de passos dela repetidos (ex.: 8 "Sérum de Tratamento" no mesmo período, cada um com um produto). A regra do produto dela não mexe nisso (escolha dela). Ver de onde vêm (app duplicando ao adicionar? chat?).
- **Pedido de produto: "Montar minha rotina com o que eu tenho" a qualquer momento**, com botão na aba Rotina e na Estante, não só depois da compra. Hoje a única entrada permanente é a 1ª opção da folha de início do chat ("Monte uma rotina para mim com os produtos que eu tenho em casa."), que só aparece numa conversa nova ("Conversas anteriores" → "Nova conversa"); a outra é o "Escanear meus produtos" do tutorial da Rotina, que some depois de respondido. O card da Rotina saiu em 10/out/2026. Sem deep link: `lote-camera` está em `SEM_LINK`. Texto e lugar do botão pedem OK do Felipe.
- **Próxima build — tipo de pele** (aprovado em 09/dez):
  - Pergunta "Tipo de pele" (Oleosa, Mista, Normal, Seca, Não sei) como a primeira da personalização depois do scan (`components/onboarding/personalizacao.ts`), com os textos da tela antiga, gravando `skin_type`. Código na branch `feat/pergunta-tipo-pele`, sem PR e sem merge. Antes da build: testar o onboarding no simulador até a compra e conferir `users.tipo_pele` gravado. O tipo declarado passa a valer no lugar do detectado (aviso "Feito pra outro tipo de pele", recomendação de produtos, etiquetas da rotina pronta): é o efeito desejado. A tela antiga `skin-type` continua órfã.
  - As contas criadas de 16/nov até essa build ficam sem tipo declarado. Resolver com a tela "Editar perfil" (pedido de 8 usuárias), na mesma build.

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
- **`analisar-produto` no ar: v57 (09/dez/2026 19:23 UTC) é a versão de referência.** É a v56 (nota estável, reserva da identificação, salicilato de filtro, remédio de receita, reserva da busca) mais o nível de raciocínio do luna configurável (`ia_modelos_config.esforco`, em `_shared/modelo-novo.ts` e `roteador.ts`), publicado pela sessão dos modelos. Backup: `~/Developer/niks-ai-backups/2026-12-09_analisar-produto_v57`.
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
