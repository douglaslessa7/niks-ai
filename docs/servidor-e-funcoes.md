# Servidor e funções

Lido em produção em 01/dez/2026; funções, repo × ar e contas da Anthropic relidos em 09/dez/2026. Ao publicar uma função ou mudar uma config, atualize a linha aqui.

Para conferir: `supabase functions list --project-ref <ref> -o json` e `supabase migration list --linked`. O ref do projeto está em `supabase/.temp/project-ref` depois do `supabase link`.

## Edge Functions no ar (33)

JWT = verificação do Supabase na entrada. "Não" não quer dizer aberta: a maioria confere a sessão dentro da função (`_shared/jwt.ts`). "Igual" compara com o `fix/consolidar-ar` (o `newdesign3` mais os três consertos publicados em 08/dez), ignorando espaços, incluindo os arquivos de `_shared` que a função leva.

| Função | Versão | JWT | Repo × ar | O que faz |
|---|---|---|---|---|
| `analisar-produto` | 73 (19/dez/2026) | não | difere | Analisa um produto escaneado |
| `analise-rapida` | 16 | sim | igual | Análise leve antes da compra |
| `analyze-food` | 44 | não | difere | Refeição (aposentada) |
| `analyze-skin` | 64 | não | difere | Análise completa do onboarding, depois da compra |
| `analyze-skin-app` | 31 | não | difere | Análise do scan dentro do app |
| `apple-notificacoes` | 6 (API; antes 4) | não | igual | Notificações da Apple: repassa ao Superwall e à Adapty (`adapty.ts`, em segundo plano) e responde reembolso. Publicada em 10/dez/2026, 00:17 UTC, com OK: v3 do ar + só o diff da Adapty, checagem de login desligada como antes. Pasta, backup do ar e diff: `~/Developer/niks-ai-backups/2026-12-09_adapty/` (`publicar`, `ar`) |
| `approve-coach-protocol-change` | 43 (24/dez/2026) | não | difere | Aprova ou recusa a mudança proposta no chat |
| `assinatura` | 14 | não | difere | Vincula e confere a assinatura da conta |
| `atribuir-cupom` | 22 | não | igual | Completa o cupom com a conta real (cupom aposentado) |
| `cartas` | 19 | não | igual | Cartas, pontos, missões, boas-vindas |
| `cleanup-orphan-storage` | 20 | não | só comentário | Apaga arquivos de contas que não existem (remoção ligada) |
| `cleanup-skin-previews` | 20 | não | igual | Apaga previews com mais de 2 h |
| `comprovar-assinatura` | 7 | não | difere | Valida a prova da Apple e liga a compra à conta |
| `confirmar-compra` | 5 (10/dez/2026) | não | igual | Confirma no servidor a compra que o aparelho não confirmou. Procura pelo id anônimo do Superwall e, desde a v5, também pelo id da transação (`transacao`, `confirmar-compra/transacao.ts`): reassinatura com o mesmo Apple ID e reinstalação, em que o webhook vem com o id anônimo antigo. Sem `transacao`, igual à v4 (a 1.67 não manda). Chamada pouco: de 0 a 2 vezes por dia (só quando o aparelho não confirma) |
| `convite` | 11 | não | igual | Redireciona links antigos de convite |
| `delete-account` | 26 (21/dez/2026) | sim | igual | Apaga conta e arquivos. Desde a v26, "usuário não encontrado" na exclusão é sucesso (200): a 2ª chamada da mesma conta (toque duplo, nova tentativa) não devolve mais 500. Publicada em 21/dez/2026 com OK, partindo da v25, só esse diff. Backup, diff e log: `~/Developer/niks-ai-backups/2026-12-21_delete_account/`. Conferida: conta de teste apagada duas vezes seguidas, as duas com 200 |
| `extrair-imagem-produto` | 25 | não | difere | Foto e título a partir de um link |
| `generate-protocol` | 75 (19/dez/2026) | sim | difere | Gera a rotina ideal |
| `generate-skin-preview` | 31 | sim | igual | Preview de pele; o app atual não chama (builds antigas) |
| `grupos` | 26 | não | igual | Tudo dos grupos, moderação e `convidada_status` |
| `identificar-produto-casa` | 7 (15/dez/2026) | sim | igual | Identifica produto de casa no pós-compra |
| `montar-rotina-com-produtos` | 56 (19/dez/2026) | não | difere | Monta a rotina com os produtos dela |
| `motor-teste` | 15 | não | só no ar | Temporária. **A apagar** (não apagar sem OK) |
| `niks-chat` | 86 (24/dez/2026) | não | difere | Chat |
| `recomendar-produtos` | 62 (19/dez/2026) | não | difere | Produtos por passo da rotina |
| `recortar-catalogo` | 21 | não | igual | Recorta fotos do catálogo |
| `recortar-produto` | 33 | não | difere | Recorta foto de produto sob demanda |
| `revenuecat-webhook` | 30 | não | igual | Webhook do RevenueCat (reserva legada) |
| `send-notifications` | 34 | não | igual | Envia pushes |
| `sos-espinha` | 16 (19/dez/2026) | não | difere | SOS espinha e a conversa dela. O `prompt.ts` do repo tem uma linha sobre `<ProdutosPermitidos>` que não está no ar: ao publicar, partir da versão no ar |
| `superwall-webhook` | 13 | não | igual | Eventos da loja pelo Superwall |
| `suporte-equipe` | 13 | não | igual | Suporte: planejado, ver abaixo |
| `validar-cupom` | 21 | não | igual | Valida cupom (aposentado) |
| `vigia-ia` | 2 | não | igual | Testa a OpenAI a cada 5 min e avisa a equipe se faltar crédito |

`analyze-skin` está no ar **sem** JWT, mas o `config.toml` diz `verify_jwt = true`: publique com `--no-verify-jwt`.

### Repo × ar

São 16 com diferença, contando a `motor-teste`. Conferido arquivo por arquivo em 09/dez/2026, contra todo o histórico do git: **nada no ar está à frente do repo**.

Em 14/dez/2026 o código no ar do `analisar-produto` (v69) e do `recomendar-produtos` (v55) entrou no repo: `analisar-produto/index.ts` e `regua.ts`, `recomendar-produtos/index.ts`, `_shared/motor/regua.ts` e `ficha.ts` ficaram iguais aos do ar; `_shared/motor/detectar.ts` é o da v55 (o da v69 com os termos em inglês) e `_shared/motor/recomendar.ts` é o da v55 com uma reorganização só do repo (`garantirRotinaV2`, `passosComAtivo`). Os testes da régua dos backups também entraram.
- Memória do chat que diz que ela parou a isotretinoína (19/dez/2026, 20:53 a 20:56 UTC, OK do Felipe): `recomendar-produtos` v62, `montar-rotina-com-produtos` v56, `generate-protocol` v75 e `analisar-produto` v73, cada uma partindo da versão no ar (v61, v55, v74, v72) com só `_shared/motor/perfil.ts`. Checagem de login como antes (só a `generate-protocol` exige). A `motor-teste` ficou de fora.
  - Regra (`memoriaDeIsotretinoina`): antes, qualquer memória ativa que citasse o remédio contava como "toma", até "parou de tomar". Agora não conta a que diz que ela parou, encerrou ou não usa (português e inglês; vale para isotretinoína, Roacutan, Roaccutane, Acnova, Ciscutan, Absorica e Accutane, os únicos remédios que o arquivo lê das memórias). Na dúvida, conta: "suspendeu o retinol por causa do Roacutan", "está terminando", "parou de tomar todos os dias", "parou e voltou", "já usou". Uma memória que conta basta, mesmo com outra dizendo que parou.
  - `users.isotretinoina = true` continua valendo sozinho: as contas que pararam só mudam quando esse campo mudar (ver `em-aberto.md`).
  - Conferido em cada uma: versão no ar igual à baixada antes, pacote baixado depois igual ao preparado, OPTIONS 200, POST sem login 401. Testes: `_shared/motor/perfil_test.ts`; suíte das funções, 534 passam.
  - Pasta: `~/Developer/niks-ai-backups/2026-12-19_isotretinoina_memoria/` (`ar`, `deploy`, `perfil.diff`, `publicacao.log`). Volta: republicar `ar/<função>`, partindo da versão nova.
- SOS espinha recusa menos foto (19/dez/2026, 15:11 UTC): `sos-espinha` v16 (v15 + só a regra da foto em `prompt.ts`: "Na dúvida, analise…"). Checagem de login desligada, como na v15. Motivo: o Sonnet recusava de 24% a 36% das fotos e o gpt-5.4-mini 0,7%; a diferença apareceu em 17/dez, quando a conta 1 renovou e o SOS voltou para o Sonnet. Teste antes, no Sonnet, com 38 fotos do projeto, 3 vezes cada: as 9 ruins seguiram recusadas (27 de 27) e as recusas nas medianas foram de 26 para 6 em 54. Conferido no ar com conta de teste: foto boa analisa e guarda a conversa, foto preta volta `precisa_foto` (escura). Volta: publicar a v15 de `~/Developer/niks-ai-backups/2026-12-19_sos_prompt_foto/ar`.
- Nota nos recomendados (14/dez/2026, 17:02 UTC): `recomendar-produtos` v56 (v55 + só `notaSalva` em `_shared/motor/produtos.ts`, `recomendar.ts` e `index.ts`). Cada produto salvo leva `compatibilidade` (a nota da régua, com o teto de 90) e `reserva: true` quando entrou abaixo de 75, nos dois caminhos (motor v2 e antigo); sem a régua, nada muda. Checagem de login desligada, como na v55. Conferido: OPTIONS 200, sem login 401, pacote no ar igual ao publicado, sem erro novo no log. Backup da v55 em `~/Developer/niks-ai-backups/2026-12-14_c1c2_i1/`. As recomendações já salvas ganharam a nota por um recálculo único no mesmo dia (ver [operação](operacao.md#banco-e-migrations)).
- Função temporária `analise-rapida-teste` (24/dez/2026, OK do Felipe): publicada (v1, com checagem de login e senha da rodada), 180 chamadas ao gpt-6-luna (custo estimado US$ 0,04, registrado em `ia_custos` como `analise-rapida-teste`) e apagada logo depois. A `analise-rapida` de produção ficou na v19. Resultado em [em-aberto.md](em-aberto.md).
- Produto citado pelo chat ligado sozinho (24/dez/2026, OK do Felipe): `approve-coach-protocol-change` v43 (18:44 UTC) e `niks-chat` v86 (18:47 UTC), cada uma = a versão do ar (v42, v85) + só este diff: `_shared/minha-rotina.ts` (`produtoCitado`, `ligarCitados`), `_shared/aviso-produto.ts` (novo: cópia de `lib/avisoProduto.ts`), `_shared/confirmacao-rotina.ts` (frase do produto usado), `approve-coach-protocol-change/index.ts` (devolve `passos_ligados_citados`) e `niks-chat/protocol-actions.ts`. Checagem de login desligada, como antes. Sem migration.
  - Regra: o passo que entra pelo chat e cita no nome ou no ingrediente um item da estante com status "tenho" fica ligado a ele quando a marca do item aparece no texto E o nome também (inteiro, ou as palavras que distinguem o produto: código como "GL-02", linha como "Toleriane"); com dois itens empatados, desempata pelo nome inteiro; senão não liga. Também não liga: item que já está noutro passo do período, aviso forte pra ela (mesma regra do app: gestação/amamentação/tentando com retinoide, hidroquinona ou não seguro na gestação; reação apontada no scan) ou erro de leitura. A instrução do passo não conta. O citado ganha do produto herdado quando os dois são da estante; herdado do catálogo ou escaneado fica. O aviso gravado é o mesmo da folha "Escolher produto". A trava do banco continua valendo.
  - Confirmação: "Usei o seu {marca nome} no passo "{passo}"." (inglês: "I used your {produto} for the "{passo}" step."), depois de "Atualizei sua rotina {da manhã|da noite}." O log `MINHA_ROTINA_BARRADOS` ganha `ligados_citados` (quantos).
  - Reprodução nas 235 gravações do chat de 17 a 24/dez: até 109 passos de 37 contas que entravam sem produto seriam ligados (16 passos novos, 19 trocas de um passo, 74 trocas do período), todos ao produto citado (lista conferida à mão).
  - Testes: `_shared/minha-rotina-citado_test.ts` (7); 553 passam. Conferido no ar com conta de teste, pelo botão e por texto: passo novo citando item da estante → ligado e "Usei o seu …"; troca citando outro item da estante → o citado no lugar do herdado; troca sem citar → herda; passo novo sem citar → aviso de sem produto. OPTIONS 200, sem login 401, pacote no ar igual ao preparado.
  - Pasta: `~/Developer/niks-ai-backups/2026-12-24_produto_citado/` (`backup/` = v42 e v85, `deploy_*`, `diff_no_ar_para_deploy_*.diff`, `publicacao_*.log`, conferência). Volta: republicar `backup/<função>`.
- Troca de passo pelo chat mantém o produto (24/dez/2026, OK do Felipe): `approve-coach-protocol-change` v42 (18:24 UTC) e `niks-chat` v85 (18:26 UTC), cada uma = a versão do ar (v41, v84) + só este diff: `_shared/minha-rotina.ts` (herança), `_shared/confirmacao-rotina.ts` (a confirmação, que saiu de `approve-coach-protocol-change/confirmacao.ts`, agora só um repasse), `approve-coach-protocol-change/index.ts` (devolve `passos_sem_produto_novo`) e `niks-chat/protocol-actions.ts` + `index.ts` (aprovação por texto). Checagem de login desligada, como antes. Sem migration.
  - Herança: na troca de um passo (`replace`) e na do período (`replace_period`), o passo que entra herda o produto (estante, catálogo ou escaneado) e o aviso de um passo equivalente que SAI do mesmo período (`equivalente`: mesmo nome, ou mesma categoria e mesmo ativo). Não herda: passo novo (`add`), remoção, tipo diferente, ou quando o passo novo cita outra marca entre parênteses (comparação sem acento, espaço nem pontuação; vale a marca em qualquer lugar do texto ou o nome do produto antigo). Na dúvida não herda. Antes só o `replace_period` herdava, e só produto da estante. A trava do banco vale para o produto herdado.
  - Aviso: a gravação devolve `semProdutoNovo` (passos novos sem produto) e a confirmação acrescenta: "O passo "{nome}" ainda está sem produto. Para escolher um da sua estante, toque no passo e em "Escolher"." (plural: "Os passos … ainda estão sem produto. … toque em cada passo e em "Escolher"."; inglês: "The step "{nome}" doesn't have a product yet. To pick one from your shelf, tap the step and then "Choose"."). Na aprovação por texto (app sem o cartão), a mesma confirmação entra na conversa depois de gravar, só quando há passo barrado ou sem produto. O log `MINHA_ROTINA_BARRADOS` ganha `sem_produto_novo`.
  - Motivo: de 17 a 24/dez, 110 das 235 gravações do chat tiraram produto de passos (66 contas, 221 produtos), e a confirmação dizia "Pronto". Reprodução local das 228 gravações com proposta: troca de um passo passa de 191 para 230 produtos mantidos; troca do período fica em 168 (antes 184), porque deixa de ligar o produto de outra marca citada pelo chat.
  - Testes: `_shared/minha-rotina-heranca_test.ts` (12) e os de antes; 322 passam. Conferido no ar com conta de teste, antes e depois, pelo botão e por texto: na v41/v84 a troca do limpador perdia o produto e dizia "Pronto"; na v42/v85 mantém o produto, e o passo novo traz o aviso. OPTIONS 200, sem login 401, pacote no ar igual ao preparado.
  - Pasta: `~/Developer/niks-ai-backups/2026-12-24_chat_produto_passos/` (`backup/`, `deploy_*`, `diff_no_ar_para_deploy_*.diff`, `publicacao_*.log`). Volta: republicar `backup/<função>`, partindo da versão nova.
- Confirmação do chat com passos barrados (14/dez/2026, 17:04 UTC): `approve-coach-protocol-change` v41 (v40 + só `confirmacao.ts`, `index.ts` e `nadaMudou` em `_shared/minha-rotina.ts`). A resposta ganha `nada_aplicado`. Checagem de login desligada, como na v40. Conferido como a v56 acima. Backup da v40 na mesma pasta.
- Publicar o `analisar-produto` a partir do repo leva os termos em inglês do `detectar.ts` para o scan: simule antes. Os três consertos que só existiam no ar (conferência de segurança do `analisar-produto`, recorte sem reuso, lote antigo que completa o período vazio) entraram pelo `fix/consolidar-ar`. Toda diferença que sobra é código do repo ainda não publicado. As principais:
- Motivos da estante (14/dez/2026, 17:30 a 17:32 UTC): `montar-rotina-com-produtos` v49 (v48 + só os dois textos em `_shared/motor/casa.ts` e `montar-rotina-com-produtos/en.ts`) e `recomendar-produtos` v57 (v56 + só `casa.ts`). "Sem passo": "Sua rotina ainda não tem um passo para esse tipo de produto. Se quiser usar, toque em \"Colocar na rotina\"." (inglês com "Add to routine"). Remédio de receita: "É um medicamento de receita, então não entra na rotina. Use como seu dermatologista orientou." O texto do scan de produto para remédio não mudou. Checagem de login desligada nas duas; conferidas como a v56. Backups em `~/Developer/niks-ai-backups/2026-12-14_textos_casa/`. Os motivos já gravados ficam com o texto antigo até a rotina ser refeita.
- Orçamento antes da nota (15/dez/2026, OK do Felipe): `recomendar-produtos` v61 (v60 + só `_shared/motor/produtos.ts` e `recomendar.ts`) e `montar-rotina-com-produtos` v54 (v53 + só `_shared/motor/produtos.ts`), as duas sem `deno.json`.
  - Regra (`peloOrcamento` em `_shared/motor/produtos.ts`): sobre a lista pronta (na `recomendar`, só os aprovados pela régua, nota 75 ou mais, pela nota), o que cabe em `users.orcamento_faixa` vem primeiro; empate, a ordem de antes (nota, depois dores tratadas). Nenhum cabe: o que passa menos do orçamento. Continua preferência, nunca filtro. Na `montar`, que não tem a régua no catálogo, a ordem fica orçamento e depois a do `ordenar` (dores primeiro).
  - Cuidado do tipo: só concorrem pelo orçamento os produtos da mesma categoria do primeiro da lista. Sem isso, um creme de tratamento local (`tratamento_local`) virava o "Sérum de Niacinamida" por ser mais barato.
  - Aviso: no caminho da estante (`escolhasDaEstante`, todas as contas) a lista de avisos saía sempre vazia; agora o passo sem produto dela cujo produto do catálogo passa do orçamento gera "Não achamos um produto para "…" dentro do seu orçamento; escolhemos o mais em conta que serve para a sua pele." (inglês pelo `avisoOrcamentoEn`). Vai para `dicas[0]` da rotina, como no caminho antigo.
  - Rotinas existentes não foram recalculadas. Nos recálculos normais, a estabilidade (`manterEstaveis`) mantém o produto de antes enquanto ele servir; o efeito completo é nas rotinas novas e nos passos que mudam.
  - Simulação antes da publicação (as 32 contas `zero`/`misto` fora das de teste, 162 passos, motor da v60 contra o novo, com a régua): orçamento 1 passa de 17 passos acima do orçamento (11 no `zero`, 6 no `misto`) para 0, nenhum passo muda de tipo de produto; orçamento 2 e 3 sem mudança.
  - Conferido por `scripts/publicar-funcao.sh`: código no ar igual ao backup antes, OPTIONS 200 e POST sem login 401 antes e depois, checagem de login desligada como antes, pacote baixado igual ao preparado. `deno check` limpo na `recomendar`; na `montar`, os mesmos 2 erros de `EdgeRuntime` da v53.
  - Repo: a mudança entrou por `git merge-file` (base = v60 do ar) em `_shared/motor/produtos.ts` e `recomendar.ts`, sem conflito, com testes novos em `_shared/motor/orcamento_test.ts`. Testes das funções: 466 passam.
  - Pasta: `~/Developer/niks-ai-backups/2026-12-15_orcamento/` (`ar` = v60 e v53, `pub` = o publicado, `conserto-orcamento.diff`, `publicacao.log`). Voltar, só com OK: publicar `ar/<função>` sem o `deno.json`, partindo da v61 e da v54.
- Motivo do modo `zero` na estante (15/dez/2026, 00:20–00:21 UTC): `montar-rotina-com-produtos` v53 (v52 + só `_shared/motor/casa.ts` e `montar-rotina-com-produtos/en.ts`) e `recomendar-produtos` v60 (v59 + só `_shared/motor/casa.ts`). No `zero`, o produto dela que ficou fora sem corte de segurança sai com "Você escolheu montar sua rotina do zero, então este produto fica só na sua estante." (`TEXTO_MODO_ZERO`; EN "You chose to build your routine from scratch, so this product stays on your shelf only."), também nas fotos do lote, no lugar do falso "Sua rotina ainda não tem um passo…". Segurança continua vindo antes; os outros modos ficam com o texto de antes. Testes em `_shared/motor/modo_rotina_test.ts`. Checagem de login igual (sem verificação no gateway), OPTIONS 200, POST sem login 401, pacote baixado igual ao preparado. Backup e pacotes em `~/Developer/niks-ai-backups/2026-12-14_v53_v60/`. Nenhuma conta tinha `modo_rotina` na publicação (a tela que grava chega com a 1.70).
- Veredito do lote pela faixa da régua e estabilidade nos modos (14/dez/2026, 20:53 UTC): `montar-rotina-com-produtos` v52 (v51 + só `_shared/motor/lote.ts`: o aceito com nota da régua sai com o veredito da faixa, abaixo de 40 "evitaria", 40–74 "com ressalva", 75 ou mais "pode usar", igual ao recálculo da estante) e `recomendar-produtos` v59 (v58 + só `_shared/motor/estabilidade.ts` e `recomendar.ts`: nos modos `zero` e `misto`, o produto da estante que o modo tirou do passo não volta como principal pela estabilidade, sem registro de troca). Checagem de login desligada nas duas, como antes; conferidas como a v50 (OPTIONS 200, sem login 401, pacote igual ao publicado). Pelo banco até 21:08 UTC: 2 lotes prontos (13 itens, nenhum "pode usar" abaixo de 75), 2 recomendações, nenhum erro no app. Backups em `~/Developer/niks-ai-backups/2026-12-14_v52_v59/`.
  - Teste de ponta a ponta dos modos (14/dez/2026, conta de teste, código do pacote v59 rodado localmente com a chave de serviço e sem rede para a OpenAI): estante com limpador 30, sérum 80, hidratante 55 e sem protetor. `casa` e sem modo: os três dela nos passos, protetor do catálogo. `misto`: sérum e hidratante dela, limpador trocado pelo do catálogo com "Nota baixa para a sua pele.". `zero`: só catálogo, e o sérum dela (principal da geração anterior) não voltou pela estabilidade. Nenhum evento de trava. Conta restaurada do backup (a revisão da rotina segue subindo). Arquivos em `~/Developer/niks-ai-backups/2026-12-14_e2e_modos/`.
- Nota do lote só para o que o motor aceitou (14/dez/2026, 20:41 UTC): `montar-rotina-com-produtos` v51 (v50 + só `_shared/motor/lote.ts`). Na v50, o remédio de receita e o produto cortado por segurança recebiam a nota da régua (que não vê o corte do motor e não conta perfil incompleto como gestante). Agora: remédio e reação leve sem %, corte de segurança com 25 ou menos, o resto com a nota da régua (sem lista, sem nota). Nenhum lote da v50 caiu nesse caso. O veredito do lote passou a seguir a régua na v52. Checagem de login desligada, como na v50; conferida como a v50. Backup da v50 em `~/Developer/niks-ai-backups/2026-12-14_montar_v51/`.
- Modo da rotina, nota real e perfil incompleto (14/dez/2026, 20:23 a 20:26 UTC): `montar-rotina-com-produtos` v50, `recomendar-produtos` v58 e `generate-protocol` v74, cada uma partindo da versão no ar (v49, v57, v73) com só este diff.
  - Modo (`users.modo_rotina`; `ModoRotina` em `_shared/motor/casa.ts`, nas duas primeiras). Sem valor: como antes. `casa`: o produto dela fica sem comparar nota; só o protetor abaixo de FPS 30 é trocado (tratamento com pouco ativo fica). `misto`: o dela fica, a não ser que a nota seja menor que 40; aí entra o do catálogo e o dela sai com "Nota baixa para a sua pele." ("Low score for your skin." no `montar`). Sem opção do catálogo para o passo, o dela fica. `zero`: o motor não põe nenhum produto da estante (os passos que ela escolheu à mão ficam pelo SQL, `rotina_com_preservados`). O corte de segurança vem antes em todos os modos. As funções leem a conta com `select('*')`; a coluna `users.modo_rotina` (text, null ou `casa`/`misto`/`zero`, checagem `users_modo_rotina_check`) existe desde a migration `20261231330000` (14/dez/2026 20:57 UTC); sem valor, o modo fica vazio. Log `MODO_ROTINA`.
  - Nota real no lote (`montar`, `v2.ts`): com a régua ligada (`usaRegua`), cada foto com 5 ou mais ingredientes recebe a nota da régua do scan (`fichaDaLista` + `notaRegua`); sem lista, fica sem nota. Vai para `compatibilidade` do lote (`lote.ts`) no lugar do 80/25 fixo; sem a régua, como antes. Log `NOTAS`. O `montar` passou a levar `detectar.ts`, `regua.ts`, `ficha.ts`, `remedio.ts` e `regua-config.ts` iguais aos do `analisar-produto` no ar (para o lote, a única mudança de comportamento é a vitamina C por ingrediente). A estante (`estante.ts`) lê a `compatibilidade` salva do item; no `recomendar`, item do catálogo sem % usa a nota do catálogo.
  - Perfil incompleto = sem resposta de gravidez (null ou vazio), mesmo com queixas: `_shared/motor/perfil.ts` (nas três), `isPregnant` do `recomendar-produtos/index.ts` e do `generate-protocol/index.ts`. Antes: sem gravidez e sem queixas.
  - Checagem de login como antes (desligada no `montar` e no `recomendar`, ligada no `generate-protocol`). Conferido por `scripts/publicar-funcao.sh`: código no ar igual ao backup antes, OPTIONS 200, sem login 401, pacote baixado igual ao publicado. Sem acesso aos logs da API de gestão nesta publicação; conferido pelo banco: o primeiro lote depois (20:27 UTC) terminou pronto com notas reais (79 e 75), a primeira recomendação saiu sem erro e nenhum erro novo no app. Testes: `_shared/motor/modo_rotina_test.ts`. Backups e diffs em `~/Developer/niks-ai-backups/2026-12-14_modo_rotina/` (`ar-*` é o que estava no ar).
- `recomendar-produtos`: o motivo que vem da estante (`escolhasDaEstante`, `casa.ts`) é gravado em português também para quem usa o app em inglês (o `montar-rotina-com-produtos` traduz com `motivoEn`). Fica assim por decisão de 09/dez/2026 ([em-aberto.md](em-aberto.md)).

- Lote não volta na recomendação refeita (10/dez/2026, 21:04 UTC): `recomendar-produtos` v54 (v53 + só `_shared/motor/recomendar.ts` e `recomendar-produtos/index.ts`). Com `lote_id` no corpo (app 1.69, recomendação refeita depois do lote do pós-compra), os itens do `fora_da_rotina` desse lote (só lote da própria conta) não entram e o motivo gravado pelo lote fica; sem o campo, nada muda. Checagem de login desligada, como na v53. Conferido no ar com a conta de teste: o creme que o lote recusou saiu do passo de salicílico. Backup da v53 e pacote publicado em `~/Developer/niks-ai-backups/2026-12-10_rotina_guiada/`.
- Régua da nota na recomendação (09/dez/2026, ~21:56 UTC): `recomendar-produtos` v50 (v49 da etapa 4 + só a régua com a reserva; checagem de login igual à da v49).
- Régua versão 4 no scan e na recomendação (11/dez/2026, 02:01 UTC): `analisar-produto` v69 (v68 + só `_shared/motor/detectar.ts`, `ficha.ts` e `regua.ts`) e `recomendar-produtos` v55 (v54 + o mesmo `regua.ts` e `ficha.ts`, o `detectar.ts` da v69 com os termos em inglês dele, e a ordem pela nota sem o teto de 90 em `recomendar.ts` e `index.ts`). Checagem de login desligada nos dois, como antes. A recomendação passa a ter as regras da v66 à v69.
- Cânfora na régua (11/dez/2026, 00:43 UTC): `analisar-produto` v68 (v67 + só `_shared/motor/ficha.ts` e `regua.ts`; régua versão 3): pele sensível e grávida ou tentante declarada → "com ressalva" com o motivo; no enxágue só tira pontos. Checagem de login desligada, como na v67. O `recomendar-produtos` ainda não tem essa mudança.
- Vitamina C por ingrediente (10/dez/2026, 17:01 UTC): `analisar-produto` v67 (v66 + só `_shared/motor/detectar.ts`): ácido ascórbico em qualquer item é pura; "estabilizada" é derivado. Checagem de login desligada, como na v66. O `recomendar-produtos` ainda não tem essa mudança.
- Lacunas da régua (10/dez/2026, 16:49 UTC): `analisar-produto` v66 (v65 + só `_shared/motor/regua.ts`, `ficha.ts` e `analisar-produto/regua.ts`; régua versão 2): "comece devagar" e nota até 90 para retinoide ou ácido esfoliante sem ressalva, ácido esfoliante contraindicado pelo scan, óleos de flor e cítricos na regra de óleo essencial (no enxágue só tira pontos), contraindicação com sublinhado reconhecida e abrasivo em pó. Checagem de login desligada, como na v65. O `recomendar-produtos` ainda não tem essas regras.
- Lista da tabela nos bloqueios quando a foto não confirmou (10/dez/2026, ~13:18 UTC): `analisar-produto` v65 (v64 + só `analisar-produto/regua.ts` e `index.ts`): gravidez, tentante ou lactante → "com ressalva" com o aviso de gestação; isotretinoína → "evitaria"; nota segue estimada. Checagem de login desligada, como na v64. A v64 (v61 + `_shared/scanCutout.ts`) é da sessão [CONSERTOS].
- Fragrância do scan de rosto na régua (09/dez/2026, ~21:52 UTC): `analisar-produto` v61 (v60 + só `ficha.ts` e `regua.ts`; checagem de login igual à da v60).
- Régua da nota no scan (09/dez/2026, ~21:24 UTC): `analisar-produto` v60 (v59 + só a régua; checagem de login igual à da v59). Ligada para todas às 21:25 UTC pela `nota_regua_config`.
- Lista inteira na conferência (09/dez/2026): `analisar-produto` v59 (v58 + gestação, isotretinoína e reação pela lista de ingredientes conferida; `conferir.ts` e `index.ts`). Checagem de login do gateway igual à da v58.
- Detector em português (09/dez/2026, 20:05 a 20:13 UTC): `analisar-produto` v58 (v57 + português), `montar-rotina-com-produtos` v40 (v39 + português), `recomendar-produtos` v46, `identificar-produto-casa` v4 e `generate-protocol` v69 (cada uma + português + filtro de salicilato de filtro solar, que não tinham). A v67 e a v68 do `generate-protocol` saíram sem a checagem de login do gateway (cerca de 2 minutos; nenhuma chamada de IA no período); a v69 é o mesmo pacote com ela ligada.
- Filtro de salicilato no `reacoes.ts` (09/dez/2026, cerca de 20:45 UTC): `generate-protocol` v70 (v69 + só esse diff, checagem de login ligada) e `recomendar-produtos` v47 (v46 + só esse diff, checagem de login desligada). Sem efeito no resultado: no `reacoes.ts` o texto só procura glicólico, lático e mandélico (400 casos comparados, 0 diferenças); serve para o ar ficar igual ao newdesign3.
- `montar-rotina-com-produtos` v38 (09/dez/2026, 18:05 UTC) = v37 + o diff do PR #12 (segurança no lote: gravidez e isotretinoína antes do remédio, remédio nunca "pode usar", isotretinoína com retinoide ou peróxido em aviso forte, salicilato de filtro não é salicílico). Volta para a v37 em `~/Developer/niks-ai-backups/2026-12-09_seguranca_lote/`.
- `analisar-produto`: sem "perfil incompleto conta como gestante" e sem termos em inglês no perfil. `montar-rotina-com-produtos`: sem termos em inglês no perfil, e o lote leva uma versão antiga do prompt e do contexto.
- `generate-protocol` e `recomendar-produtos`: sem a parte do motor que põe o produto de casa primeiro.
- `assinatura` e `comprovar-assinatura`: `assinatura.ts` de 09/nov.
- `niks-chat`: a estante ainda sem separar tenho, acabou e quero.
- `analisar-produto` e `sos-espinha`: registro de custo pelo formato antigo. O custo é gravado.
- `approve-coach-protocol-change`: texto antigo da ferramenta de proposta e remoção sem ingrediente.
- `montar-rotina-com-produtos` v41 (09/dez/2026, 20:30 UTC) = v40 + o diff do produto dela com prioridade (`fichasDaEstante` conta o produto dos passos dela; o lote grava `resultado.fora_colecao`). Junto, a migration `20261231250000_rotina_produto_dela` (20:27 UTC): `categoria_passo`, `passos_equivalentes`, `rotina_com_preservados` com contexto e `aplicar_lote_rotina_v2` passando o que ficou de fora. Só para as contas da chave do gravador. Volta em `supabase/rollback/20261231250000_rotina_produto_dela_volta.sql`.
- Etapa 4, rotina a partir da estante (09/dez/2026): migration `20261231260000_rotina_regenerar_estante` (`regenerar_minha_rotina`), `montar-rotina-com-produtos` v42 (21:26 UTC, v41 + só o diff da etapa 4) e `recomendar-produtos` v48 (21:30 UTC, v47 + o diff da etapa 4 e os arquivos `casa.ts`, `lote.ts`, `estante.ts` e `_shared/ingredientes.ts`). Checagem de login desligada nas duas, como antes. Volta em `supabase/rollback/20261231260000_rotina_regenerar_estante_volta.sql` e republicando o backup da v41 e da v47.
- Recorte sem corrida (09/dez/2026, ~23:38 UTC): `recortar-produto` v31, `analisar-produto` v62 e `montar-rotina-com-produtos` v45, cada uma = a versão do ar (v30, v61, v44) + só o diff do `_shared/scanCutout.ts`: arquivo temporário com nome único por execução e "falhou" que não rebaixa um recorte já `ok`. Checagem de login desligada nas três, como antes. Conferido depois: OPTIONS 200, sem login 401, pacote no ar igual ao publicado; nos primeiros minutos, 7 recortes, todos `ok`. Backup: `~/Developer/niks-ai-backups/2026-12-10_recorte_corrida/`.
- Estante, os que ficavam sem passo (09/dez/2026): `montar-rotina-com-produtos` v43 (21:46 UTC) e `recomendar-produtos` v49 (21:47 UTC), cada uma = a anterior + só esse diff (pré-limpeza, esfoliante e máscara 1x por semana, segundo do mesmo tipo com "Você já usa…"; o `montar` também leva o `estante.ts` sem o `scanCutout.ts`). Checagem de login desligada nas duas. Volta: republicar o backup da v42 e da v48.
- Reação no lote com a regra da régua (09/dez/2026): `montar-rotina-com-produtos` v44 (v43 + só esse diff em `casa.ts` e `lote.ts`; checagem de login desligada). Sem "forte" escrito no texto da reação, ela vale como leve: o produto com o ingrediente sai; o da mesma família entra e aparece no lote como "com ressalva", com o aviso leve (`reacoesDoLote`, `ressalvaDeReacao`). "Forte" escrito tira a família inteira. O `recomendar-produtos` (v50, sessão [NOTA]) ainda tem o `casa.ts` sem isso; entra na próxima publicação dele. Volta: republicar o backup da v43 (`~/Developer/niks-ai-backups/2026-12-09_lote_reacao`).
- `montar-rotina-com-produtos` (v37), `approve-coach-protocol-change` (v38) e `niks-chat` (v79), publicadas em 09/dez/2026: a versão anterior do ar mais só o diff do gravador único (PR #11). O resto da diferença acima continua de fora ([em-aberto.md](em-aberto.md#técnico)).
- `niks-chat` v80 (09/dez/2026, ~23:20 UTC) = v79 do ar + só o aviso de proposta substituída (`proposta.ts`: `resumirProposta` e `substituiu` no resultado; `index.ts`: o aviso no fim da resposta). Checagem de login como na v79; conferido depois: OPTIONS 200, sem login 401, pacote no ar igual ao publicado. Backup da v79: `~/Developer/niks-ai-backups/2026-12-09_chat_substituida/ar`.
- `niks-chat` v82 (10/dez/2026, ~00:30 UTC) = v81 do ar (mesmo conteúdo da v80) + só o aviso de falha do gpt (`roteador.ts`: try/catch na chamada ao gpt-5.4-mini; `index.ts`: passa o idioma). Se o gpt falhar, a usuária recebe "Estou com instabilidade agora. Tenta de novo em alguns minutos?" (em inglês: "I'm having some trouble right now. Could you try again in a few minutes?"), a falha vira linha em `ia_custos` com custo 0 e `fallback_motivo` com `gpt_falhou`, e falta de crédito chama `alertar_ia` na hora. Antes, a falha virava erro 500 sem resposta e sem registro. Checagem de login desligada como na v81; conferido depois: OPTIONS 200, sem login 401, pacote no ar igual ao publicado, chat respondendo. Backup da v81: `~/Developer/niks-ai-backups/2026-12-10_chat_aviso_gpt`.
- `vigia-ia` v1 (10/dez/2026, ~00:00 UTC), função nova: só o pg_cron chama (job `vigia-ia`, a cada 5 min), com o header `x-admin-secret` (`VIGIA_IA_SECRET`, também no Vault como `vigia_ia_secret`: troque nos dois). Faz uma chamada mínima ao gpt-5.4-mini (custo em `ia_custos`, parte `interno`, ~US$ 0,02/dia); sem crédito/cota ou chave recusada → `alertar_ia('openai', …)`; respondeu → `alertar_ia_voltou('openai')`.
- Produto repetido no período (10/dez/2026, 00:28–00:29 UTC): `montar-rotina-com-produtos` v48, `recomendar-produtos` v53 e `generate-protocol` v73, cada uma = a versão do ar (v47, v52, v72, que eram a v45, a v50 e a v70 republicadas sem mudança) + só o diff do `_shared/motor` (PR `fix/produto-repetido`): `produtos.ts` nas três (o demaquilante pede óleo, bálsamo ou micelar antes do gel; o mesmo produto não vai para dois passos de nomes diferentes do mesmo período; o produto de um passo que se repete de manhã e à noite fica reservado para ele), `casa.ts` na `montar` e na `recomendar` (a mesma trava na decisão com a estante) e `estabilidade.ts` só na `recomendar` (o produto anterior não volta se estava repetido no período ou se outro passo do período já o usa). Na `generate-protocol` nenhuma das funções alteradas é chamada: o resultado dela não muda. Checagem de login como estava (desligada na `montar` e na `recomendar`, ligada na `generate-protocol`); conferido depois: OPTIONS 200, sem login 401, pacote no ar igual ao publicado. Simulação antes (219 contas, código do ar × novo, estante e caminho antigo, com e sem recomendação anterior; `scripts/simular/recomendacao.ts`): repetidos de 12–15 para 0, nenhum produto dela saiu, nenhum passo vazio a mais, só demaquilante, removedor e gel mudaram. Backup das três: `~/Developer/niks-ai-backups/2026-12-10_motor_repetido`.
- Versão a mais idêntica: várias publicações de 09–10/dez (pela CLI, `--use-api`) deixaram uma ou duas versões a mais com o mesmo código, gravadas segundos antes de o script terminar (ex.: `niks-chat` v82 → v83, `recortar-produto` v31 → v33, `vigia-ia` v1 → v2). Causa: a própria CLI, num único deploy (os scripts chamavam o deploy uma vez). O número no ar pode ficar acima do anotado sem mudança de código; confira pelo conteúdo baixado. `scripts/publicar-funcao.sh` espera a versão parar de mudar e avisa o pulo.
- Todas as que levam `_shared/motor`: sem os termos em inglês.

Publicar uma dessas leva junto tudo o que o repo tem a mais nela. Confira o diff da pasta baixada antes.

## IA

| Uso | Modelo | Reserva |
|---|---|---|
| Chat, SOS | `claude-sonnet-5-5` | `gpt-5.4-mini` |
| Análise de produto | `claude-sonnet-5-5`, depois `gpt-6-luna`\* | `gpt-5.4-mini` |
| Identificar produto no scan; busca de ingredientes | `claude-haiku-5-5` | nenhuma: o scan segue sem a lista |
| Identificar produto no lote e de casa | `claude-haiku-5-5` | `gpt-5.4-mini` |
| Análises de pele (`analyze-skin`, `analyze-skin-app`, `analise-rapida`) | `gpt-6-luna`\* | `gpt-5.4-mini` |
| Rotina, recomendação, motor, memória do chat | `gpt-5.4-mini` | — |
| Refeição | `gemini-2.5-pro` (sem crédito) | — |
| Moderação de foto | `omni-moderation-latest` | falhou = não publica |
| Recorte de produto | BiRefNet no Replicate | fica a foto original |

\* **Troca para o `gpt-6-luna` (09/dez/2026, 100% desde 18:37 UTC: `analisar-produto` v57, `analyze-skin` v64, `analyze-skin-app` v31, `analise-rapida` v16; esforço da análise rápida na v19).** O esforço vem da coluna `esforco` (só no modelo novo; a reserva segue sem): `low` no scan e no rosto; `none` na análise rápida desde 10/dez/2026 16:40 UTC (`analise-rapida` v19 = v18 + leitura da coluna; `verify_jwt` ligado, como antes; na 1ª hora, 144 análises: mediana 2,3 s e p95 4,0 s contra 4,5 s e 9,2 s antes, reserva 0% contra 8,8%, nenhum JSON inválido). Sem `esforco`, vale o padrão do modelo. No rosto, quem declarou Oleosa, Mista, Normal ou Seca recebe critérios de tipo de pele em passos, e o declarado vale quando a foto é ambígua; sem tipo ou "Não sei", o prompt de antes (v64/v31, 09/dez). Só vale para quem cai no percentual de `ia_modelos_config`; o resto segue no `gpt-5.4-mini`, como antes. Código em `_shared/modelo-novo.ts`:
- Quem entra: hash SHA-256 da chave mod 100 < `percentual`. A chave é o id da usuária (JWT); sem sessão, o IP do pedido (só em memória); sem nenhum dos dois, sorteio por chamada.
- O luna tem 1 tentativa e o tempo-limite da tabela. Falhou, passou do tempo, JSON inválido ou relatório incompleto: cai no `gpt-5.4-mini` com as tentativas de sempre. No scan, o luna só entra quando o Claude não atende.
- `ia_custos`: o luna que foi cortado ou deu erro grava uma linha com 0 tokens, `uso_estimado` e `fallback_motivo` = `abandonada: gpt-6-luna: timeout …`. A linha do mini que veio de reserva leva o motivo (`gpt-6-luna: timeout|json|erro …`).
- A resposta das quatro funções leva `ia_modelo` e `ia_reserva`. O app manda os dois para o Mixpanel a partir da build que tiver esta mudança.
- Leitura da tabela com erro = modelo novo desligado. Voltar tudo: `update ia_modelos_config set percentual = 0;` (vale em até 1 min).

**Contas da Anthropic** (`anthropic_contas`): três, com limite de US$ 95 por ciclo cada (`limite_ciclo_usd`, desde 15/dez/2026; antes 99), pela estimativa do `ia_custos`. A estimativa não é a fatura: a conta 1 ficou sem crédito com US$ 97,94 estimados e a conta 2 com US$ 100,98, daí a folga. O ciclo começa à 00:00 de Brasília do dia de renovação; nesse momento a conta volta sozinha para a fila (o "sem crédito" só vale para o ciclo em que foi marcado). Estado em 15/dez/2026:

| Conta | Segredo | Renova dia | Situação |
|---|---|---|---|
| 1 | `ANTHROPIC_API_KEY` | 17 | sem crédito desde 01/dez; volta em 17/dez |
| 2 | `ANTHROPIC_API_KEY_2` | 18 (até 15/dez estava 30; o dia 18 é o que bate com o consumo) | sem crédito desde 01/dez; volta em 18/dez |
| 3 | `ANTHROPIC_API_KEY_3` | 24 | no limite do ciclo desde 06/dez; promoção acaba em 24/dez: o cron `desativar-conta3-promo` (24/dez 02:59 UTC, um minuto antes do ciclo novo) põe `ativa = false` e se apaga |

**Desde 07/dez/2026 nenhuma conta atende.** Chat, análise de produto e SOS rodam 100% no `gpt-5.4-mini`. A identificação do scan ficou sem resposta de 07 a 09/dez (nenhum scan recebeu lista de ingredientes). Desde a v55 do `analisar-produto` (09/dez/2026 18:48 UTC) ela tem reserva: Haiku → `gpt-6-luna` (percentual da linha `analisar-produto-identificar` em `ia_modelos_config`) → `gpt-5.4-mini`. O luna e o mini dividem o tempo-limite da linha (8 s); com menos de 1 s sobrando, o mini não é chamado e o scan segue sem identificar. Desde a v72, quem fica fora do percentual do luna, ou sem a linha da config, vai direto para o mini (8 s). Cada tentativa grava em `ia_custos` com a função `analisar-produto-identificar`.

**Busca da lista de ingredientes (09/dez/2026, `analisar-produto` v56 e `montar-rotina-com-produtos` v39).** Produto sem lista na tabela: Haiku com busca web; sem conta da Anthropic, reserva pela OpenAI (`analisar-produto/busca_reserva.ts`, Responses API com `web_search` e `max_tool_calls` 2): `gpt-6-luna` pelo percentual da linha `ingredientes-busca` (tempo-limite 30 s), depois `gpt-5.4-mini` (40 s). Mesmo texto da busca e mesma `conferirLista`; a linha gravada leva `conferencias.busca_modelo`. Tetos: 100 buscas por dia (todas as tentativas com IA) e `teto_reserva_usd_dia` (US$ 3) em `ingredientes_config`, conferido por `reserva_busca_liberada()` antes de cada busca. Busca que não chamou IA devolve a reserva (`liberar_busca`); linha em "buscando" parada há mais de 1 h volta para a fila. Custo medido: US$ 0,011 a 0,032 por busca (o `max_tool_calls` não impede uma 3ª busca interna). Cada tentativa grava em `ia_custos` com a função `ingredientes-busca`.

**Qualquer falha da Anthropic vai para a OpenAI (15/dez/2026, OK do Felipe).** Publicadas uma de cada vez, cada uma = a versão do ar + só este diff (branch `fix/anthropic-falha-vai-openai`), com o `verify_jwt` de antes:

| Função | Versão (UTC) | JWT |
|---|---|---|
| `identificar-produto-casa` | v7 (21:00) | sim |
| `analisar-produto` | v72 (21:00) | não |
| `montar-rotina-com-produtos` | v55 (21:08) | não |
| `niks-chat` | v84 (21:20) | não |

Conferido em cada uma: versão no ar igual à baixada antes, pacote baixado depois igual ao preparado, OPTIONS 200, POST sem login 401, e uso real logo depois (scans, identificação de produto de casa, um lote pronto e conversas do chat, todos pela reserva). Backup das versões anteriores, pacotes e diffs em `~/Developer/niks-ai-backups/2026-12-15_falha_anthropic/`. Volta: republicar a pasta `ar/` da função.

Conta sem crédito, chave inválida (depois das outras contas), 429, 500/529, fora do ar, tempo esgotado e resposta vazia, cortada (`max_tokens`) ou ilegível passam a ir para a OpenAI em:
- identificação do scan: Haiku → `gpt-6-luna` → `gpt-5.4-mini` (fora do percentual do luna, direto no mini);
- leitura do rótulo (`transcreverRotulo`, scan e lote): Sonnet → `gpt-5.4-mini` (`analisar-produto/rotulo_reserva.ts`); antes não tinha reserva;
- busca de ingredientes: Haiku → a reserva da busca (luna → mini); antes só "sem crédito" ia;
- identificação da rotina e do produto de casa (`identificarParaRotina`): Haiku → `gpt-5.4-mini`; antes só "sem crédito" ia. Marca e nome vazios ("não consegui ler") continuam valendo como resposta;
- chat: falha antes do texto já ia para o `gpt-5.4-mini`; falha ou corte no meio do texto agora faz o mini continuar do ponto em que parou, no mesmo balão (`notaContinuacao`, `roteador.ts`).

Scan, SOS e conversa do SOS já mandavam qualquer falha para a OpenAI; não mudaram (testes em `_shared/falha_anthropic_roteadores_test.ts`).

Registro: o tipo da falha sai de `_shared/anthropic-falha.ts` (`sem_credito`, `chave_invalida`, `limite_429`, `sobrecarga_529`, `erro_servidor`, `timeout`, `fora_do_ar`, `vazia`, `cortada`, `json_ilegivel`, `erro`) e vai no `fallback_motivo` da linha da OpenAI em `ia_custos`, no formato `<modelo da Anthropic>: <tipo>: <detalhe>` (ex.: `haiku: sobrecarga_529: …`, `sonnet: timeout: …`). Sem nenhuma conta, o motivo segue `sem_conta_anthropic: 1=…,2=…,3=…`. No chat interrompido, a linha do Sonnet leva `interrompida: <tipo> → gpt-5.4-mini` e a do mini `continuacao: <tipo>`. O mesmo texto sai no log (`console.warn`).

Continua sem ir para a OpenAI: a busca de ingredientes depois dos tetos do dia (100 buscas e US$ 3); a recusa de segurança do Sonnet no chat depois que o texto começou. Se a OpenAI também falha, o scan segue sem lista e o chat mostra o aviso de instabilidade.

Testes: `analisar-produto/falha_anthropic_test.ts` (32), `niks-chat/falha_anthropic_test.ts` (7) e `_shared/falha_anthropic_roteadores_test.ts` (24), cada tipo de falha simulado em cada função. Dentro dos pacotes publicados: 22, 7, 21 e 7 passam; erros de tipo iguais aos do ar.

**Scan (v55), o que mais mudou.** Nota estável: mesmo produto (`produto_chave`, marca + nome) com o mesmo perfil (`perfil_hash`) nos últimos 90 dias devolve a análise guardada, sem IA (`cache_de` aponta o scan de origem; `novaAnalise: true` pede uma nova). O `resultado` gravado leva `tempo_ms` (da identificação até gravar) e `ident_modelo` (quem identificou; null = ninguém). A conferência usa o mesmo salicilato de filtro solar e a mesma regra de remédio de receita do lote (`_shared/motor/remedio.ts`): com gravidez (retinoide, peróxido, hidroquinona) ou isotretinoína (retinoide, peróxido), evitaria; sem contraindicação, nunca "pode usar" (ressalva `medicamento`).

**`analisar-produto` v71 no ar (15/dez/2026, 02:46 UTC, OK do Felipe): FPS na chave da nota estável.** v71 = v70 do ar + só `cache.ts` e `index.ts`. Publicada sem `deno.json` pelo `scripts/publicar-funcao.sh`:
- antes e depois: OPTIONS 200 e POST sem login 401;
- verify_jwt desligado, como antes;
- pacote baixado igual ao preparado.

**Quem for mexer no `analisar-produto` parte da v72** (abaixo).

O que muda:
- Quando a identificação vem sem o FPS, a chave gravada em `product_scans.produto_chave` (e a que vai ao app) leva o FPS do nome completo da análise, `resultado.produto.nome` (`chaveComFps`).
- A busca só devolve análise guardada com o mesmo FPS da chave procurada (`mesmoFps`). Chave sem FPS com nome salvo com FPS vira análise nova.
- Antes disso, nos 30 dias até 15/dez, 9 das 166 análises devolvidas pelo cache eram de protetor com o FPS fora da chave (ex.: Principia PS-01 FPS 60 e FPS 99 na mesma chave).

Testes: 98 passam; mesmos 7 erros de tipo da v70 (`EdgeRuntime`).

Conferência pelo banco até 02:53 UTC:
- 2 chamadas ao `analisar-produto`, ambas 200;
- 2 scans gravados com chave, hash e análise ok (nenhum protetor ainda);
- nenhum erro de tela.

Os outros scans do período, sem `produto_chave` nem `perfil_hash`, não vêm desta função. Eles já eram 35% a 50% por hora antes da publicação.

Pasta: `~/Developer/niks-ai-backups/2026-12-15_chave_fps/`, com `analisar-produto` (backup = v70 do ar), `pub` (o publicado), `v71.patch` e `publicacao.log`. Voltar, só com OK: publicar o backup sem o `deno.json`, partindo da v71.

**`analisar-produto` v70 no ar (15/dez/2026, ~01:53 UTC, OK do Felipe): chave da nota estável sem ordem das palavras.** v70 = v69 do ar + só `cache.ts`, `index.ts` e `_shared/ingredientes.ts`, publicada sem `deno.json` pelo `scripts/publicar-funcao.sh`: antes e depois OPTIONS 200 e POST sem login 401, verify_jwt desligado como antes, pacote baixado igual ao preparado. A chave passa a ser a marca pelos apelidos da tabela de ingredientes (`normMarca`) + as palavras do nome com os sinônimos e sem as vazias (`palavraCanonica`), sem repetir e em ordem alfabética. Continuam separando produtos o texto entre parênteses, a concentração ("0,25mg/g", "20%"), o FPS e "plus". O tamanho da embalagem não separa mais. A busca procura a chave nova e a antiga, para não perder as análises guardadas. Simulação nos 28.489 scans ok dos 30 dias até 14/dez: repetidos da mesma pessoa reconhecidos passam de 1.015 para 1.108 (94 pares novos, todos o mesmo produto na conferência). Testes das funções: 456 passam. Mesmos 7 erros de tipo da v69 (`EdgeRuntime`). Pasta, patch e backup do ar: `~/Developer/niks-ai-backups/2026-12-14_nota_estavel_ordem/` (`ar` e `backup` = v69, `pub` = o publicado, `v70.patch`, `publicacao.log`). Voltar, só com OK: publicar a pasta `ar` sem o `deno.json`, partindo da v70.

Ordem em `ia_config.criterio_contas` = `ciclo_termina_antes`: gasta primeiro a que vence antes. Sem crédito ou com chave inválida, a mesma pergunta vai à próxima; sem nenhuma, vai para o gpt. Leituras ficam 60 s em memória. Depois de recarregar: `update anthropic_contas set sem_credito_em = null where id = <n>;`

Trocar o provedor sem deploy (vale em até 1 min): `update chat_config set provedor = 'openai';` e `update analise_produto_config set provedor = 'openai';`

**Custos.** Toda chamada grava em `ia_custos`, em segundo plano. A coluna `parte` separa onboarding (nunca assinou) de app, por gatilho no banco. Registro nunca leva `await`.

**Limite por IP.** 20 por hora, por função: `analyze-skin`, `analise-rapida`, `generate-skin-preview`, `generate-protocol` (sem sessão) e `identificar-produto-casa`. Se o limite falhar, a chamada segue.

**Trava de assinatura nas IAs.** `ASSINATURA_TRAVA` não existe no ar, então vale AVISAR: só registra. Decisão: continua assim.

**Motor da rotina (v2).** Em `_shared/motor`: o código escolhe os ativos, a IA só escreve, o código confere. Ligado para contas criadas desde 19/nov/2026 (e para quem ainda não tem conta); lote v2 para todas.

## Trava de contraindicação

Migration `20261231140000`, no ar. Vale para qualquer caminho que grave.

- Cadastro: o gatilho `on_auth_user_created` (AFTER INSERT em `auth.users`) chama `handle_new_user`, que cria a linha em `public.users` (id e e-mail; sem e-mail, vazio) na mesma transação do cadastro. Até 21/dez/2026 a função gravava em `users` sem esquema e caía em `auth.users` (o papel do Auth usa `search_path=auth`): a linha só nascia pelo upsert do app ou pela tarefa `reparar-users` (a cada 15 min), que continua como rede de segurança e preenche o `nome`. Conferido depois da migration `20261231340000`: conta de teste com a linha no mesmo instante, aceite dos Termos e "Completar perfil" gravando 1 linha.
- `perfil_seguranca(uid)`: sem status de gravidez **e** sem queixas conta como gestante. Desde a migration `20261231310000_trava_sem_gravidez_incompleto` (aplicada e registrada em 14/dez/2026 19:40 UTC; teste em `supabase/tests/trava_sem_gravidez_test.mjs`), conta só a falta de gravidez (null ou vazio), mesmo com queixas: 551 contas, de março a outubro de 2026, tinham queixas sem gravidez e eram tratadas como não grávidas. Os gatilhos só agem na próxima gravação de cada linha; nada foi reescrito na hora. Volta: `supabase/rollback/20261231310000_trava_sem_gravidez_incompleto_volta.sql`. Desde 14/dez/2026 20:26 UTC a mesma regra está no ar no motor (`_shared/motor/perfil.ts`) do `montar-rotina-com-produtos` v50 e do `recomendar-produtos` v58, no caminho antigo da `recomendar-produtos` e na `generate-protocol` v74. O `analisar-produto` e o `niks-chat` seguem com a regra antiga até serem publicados; a trava barra o que eles deixarem passar.
- `reaplicar_trava_da_conta()` (migration `20261231320000`, aplicada e registrada em 14/dez/2026 19:54 UTC; teste em `supabase/tests/reaplicar_trava_test.mjs`; só `authenticated` executa, sem sessão recusa): reaplica a trava na conta da sessão. Passos que não são dela, como gravação do sistema (o produto contraindicado sai); passos dela (`usuaria`, `chat`, `scan_avulso`), como escolha dela (fica, com o aviso forte); a rotina ideal mais recente e as recomendações pelos próprios gatilhos; a revisão da Minha rotina sobe uma vez, só se algo mudou. O app chama depois do "Completar perfil". Sem a função no ar, o app segue (falha registrada em `trava_reaplicada`). Volta: `supabase/rollback/20261231320000_reaplicar_trava_da_conta_volta.sql`.
- Gatilhos: `protocolos_trava`, `recomendacoes_trava`, `minha_rotina_trava` e `protocolos_monitor`. Tiram ou trocam o contraindicado e registram em `rotina_eventos`.
- O produto que ela mesma escolhe pelo app não é removido: ganha aviso forte.
- Rotina mais antiga (`protocolos.gerado_em`) nunca vira a atual.
- `aplicar_lote_rotina` (lote antigo): o período que o lote deixa vazio é completado com a rotina ideal. Aplicado à mão em 08/dez/2026; a migration `20261231160000` reproduz a função do banco e ainda falta registrá-la como aplicada.
- O veredito exibido pelo scan de produto não passa pelos gatilhos.
- Perfil só incompleto (sem gravidez declarada e sem queixas, sem isotretinoína e sem alergia): quando o sistema esvazia um passo da Minha rotina, o aviso é leve, "Por segurança para o seu momento, este passo ficou sem produto recomendado.", e não o "Converse com o seu médico". Migration `20261231300000`, aplicada e registrada em 14/dez/2026 18:59 UTC. Volta: `supabase/rollback/20261231300000_trava_incompleto_texto_neutro_volta.sql`. Teste: `supabase/tests/trava_incompleto_test.mjs` (PGlite).

## Gravador único da Minha rotina

Migration `20261231170000_rotina_gravador_unico`, aplicada em 09/dez/2026 às 16:38 UTC (8 s), com a chave em `contas` e a lista vazia. Etapa 1 do [plano da estante](plano-rotina-estante.md).

- **Chave** `rotina_config.gravador`:
  - `desligado`, `contas` (a lista `rotina_config.contas`) ou `todas`;
  - a migration entra com `contas` e a lista vazia, então ninguém muda de comportamento até alguém virar a chave;
  - de 09/dez/2026 17:50 UTC a 21:53 UTC, a lista teve 701 contas (10% sorteadas por hash fixo do id, `md5(id || semente)`, sem `contas_teste` nem contas internas); de 21:53 a 22:01 UTC teve 3.515 (50% das 7.029 elegíveis, mesmo sorteio e mesmas exclusões, com as 701 dentro; nenhum lote nem gravação nesse intervalo) e às 22:01 UTC voltou às 701. **Desde 09/dez/2026 22:44:52 UTC, `gravador = 'todas'`** (pedido do Felipe): todas as contas usam o gravador único e a etapa 4. O vigia automático do gravador olha todas as contas e, se disparar (erro de rotina/lote/chat no app, lote com erro ou proposta), põe `gravador = 'desligado'`. As duas listas estão na pasta de backups do gravador único (`lista_10pct_701_contas.txt`, `lista_50pct_3515_contas.txt`);
  - quem está fora segue pelas funções de antes, guardadas como `criar_minha_rotina_antiga`, `montar_minha_rotina_v2_antiga`, `aplicar_lote_rotina_antiga` e `aplicar_lote_rotina_v2_antiga` (o corpo do banco em 09/dez);
  - as Edge Functions consultam `usa_gravador_unico(uid)`, e um erro conta como fora.
- **O que vale para todas, mesmo fora da chave:** a v0, `rotina_estado` e o gatilho `minha_rotina_edicao`. O gatilho marca `edicao` (app) ou `sistema` (gravação fora da `aplicar_rotina`).
- **Volta:**
  1. instantânea: `update rotina_config set gravador = 'desligado' where id = 1`;
  2. completa: `supabase/rollback/20261231170000_rotina_gravador_unico_volta.sql` (as quatro funções de antes, sem o gatilho de edição; tabelas e linhas ficam, sem uso). Leva milissegundos, mais a espera do lock do `drop trigger` (`lock_timeout` de 5 s).
- **Tempo da migration:** cerca de 5 s no PGlite com volume de produção (2.800 contas). O que mais pesa é a v0.
- **Monitor diário:** `supabase db query --linked -f scripts/monitor/gravador-unico.sql` compara o grupo da chave com o resto nas últimas 24 h (trocas, lotes, erros, chat, passo em dobro e trava). O "passo em dobro" é aproximado: o resto fica perto de 24% (09/dez), então vale a comparação, não o número.

- `aplicar_rotina(uid, passos, origem, base_revisao, base_em, se_mudou, resumo)` é a única que troca a rotina de uma vez:
  - uma transação, travando `users`, os passos e `rotina_estado`, nessa ordem;
  - mantém o id dos passos que ficam e só escreve o que mudou;
  - os gatilhos de trava continuam valendo, e o passo que eles barram volta em `barrados`;
  - lista sem nenhum passo válido nunca apaga a rotina.
- Se a rotina mudou desde a base (`base_revisao` diferente, ou `rotina_estado.mudanca_em` depois de `base_em`), o comportamento depende de `se_mudou`:
  - `propor`: grava uma proposta em `rotina_versoes`;
  - `recusar`: devolve `conflito` e não grava nada;
  - `aplicar`: aplica mesmo assim.

  Sem rotina ainda, aplica sempre.
- `rotina_estado`: guarda a revisão (sobe a cada mudança, inclusive edição direta pelo app pelo gatilho `minha_rotina_edicao`), a versão atual e quando e por quem a rotina mudou. A geração (`montar_minha_rotina_v2`) não conta como mudança para a base do lote.
- `rotina_versoes`:
  - guarda cada versão aplicada (retrato da tabela) ou proposta (a lista pedida), com origem e base;
  - origens: `v0`, `criar`, `geracao`, `lote`, `lote_antigo`, `compra`, `chat`, `proposta`;
  - a migration grava a v0 de todas as Minhas rotinas de hoje (2.783 contas em 09/dez), sem apagar nada.
- Eventos em `rotina_eventos`:
  - `rotina_substituida`: toda troca aplicada sobre uma rotina que já existia, com `origem`, `origem_anterior` e `minutos_desde_anterior`;
  - `rotina_proposta`: o lote ou a compra virou proposta.
- As funções antigas passam por ela, com a mesma assinatura (builds antigas seguem funcionando):
  - `criar_minha_rotina`;
  - `montar_minha_rotina_v2` (geração e primeiro scan: só completa produto quando a rotina já existe);
  - `aplicar_lote_rotina` (lote antigo);
  - `aplicar_lote_rotina_v2`.
- Lote, novo e antigo:
  - preserva os passos `usuaria` e `chat`, antes do protetor solar da manhã (paliativo até a etapa 4);
  - vira proposta se a rotina mudou depois da base, **só quando o app avisa que sabe mostrar a proposta** (`rotina_lotes.aceita_proposta`, mandado pela build nova). Na build antiga, aplica direto, como antes (com os passos dela preservados);
  - a base é o envio do lote, ou `rotina_lotes.base_em`, que a fila da compra manda com a data das fotos;
  - o desfecho fica em `rotina_lotes.rotina_status` (`aplicada`, `proposta`, `recusada`, `igual`, `vazia`) e em `versao_id`.
- `aplicar_proposta(versao)`: "Usar a nova rotina".
- `recusar_proposta(versao)`: "Manter a atual". A proposta fica `descartada`, com `resumo.recusada`, e registra o evento `rotina_proposta_recusada`.
- Estante: `colecao_produtos.marcado_em` diz quando foi ELA quem disse que tem:
  - toque em "Tenho em casa", "Já comprei" ou "Comprei de novo" na build nova;
  - foto de lote ou do pós-compra (a migration marca as de hoje pela data de criação).

  O "tenho" automático fica sem marca: produto posto num passo, scan pedido por um passo, a migration de out/2026. O paliativo do lote só usa os itens marcados.
- Proposta nova do chat tira de cena a pendente dela (`superseded`, de qualquer conversa) e avisa no fim da resposta: "Essa sugestão fica no lugar da anterior ({resumo}), que ainda esperava sua aprovação." O resumo é o da mais recente que saiu (ex.: "incluir Sérum (Retinol) na rotina da noite"). Em inglês: "This suggestion replaces the previous one ({resumo}), which was still waiting for your approval." (`niks-chat` v80). Cada proposta continua com um período só; manhã e noite juntas ficam para a próxima build ([em-aberto.md](em-aberto.md#planejado)).
- O chat (`niks-chat` e `approve-coach-protocol-change`) grava pela `aplicar_rotina`, com a revisão lida antes como base e `recusar`. Em conflito, relê e tenta mais uma vez. O approve devolve `passos_pedidos`, `passos_gravados`, `passos_barrados`, `passos_sem_produto` (a trava tirou o produto) `passos_sem_produto_novo` (passo novo que entrou sem produto, desde a v42) e `passos_ligados_citados` (passo ligado ao produto da estante que citou, com o nome do produto, desde a v43).
- A edição manual pelo app (passo, adicionar do scan, adicionar da ideal, reordenar) ainda grava direto e só sobe a revisão. Passa a usar a `aplicar_rotina` na etapa 5.
- Teste: `supabase/tests/rotina_gravador_test.mjs` (PGlite).
- Etapa 4, rotina a partir da estante (no ar desde 09/dez/2026, só contas da chave: migration `20261231260000`, `montar-rotina-com-produtos` v42 às 21:26 UTC e `recomendar-produtos` v48 às 21:30 UTC; fora da chave vale o descrito acima):
  - `_shared/motor/estante.ts`: quem é dela (`classificarEstante`: passo dela, marcado, scan dela sem marcação em estante de até 40 itens), fichas com a lista da tabela de ingredientes (`carregarEstante`) e o esqueleto (`montarDaEstante`: rotina ideal + essenciais que faltarem + tônico e olhos só com produto dela) decidido pelo `decidirCasa`;
  - lote (`montar-rotina-com-produtos`) e geração/regeneração (`recomendar-produtos`, `montarProdutosV2`) usam isso nas contas da chave do gravador; as outras seguem como antes;
  - produto dela sem passo na rotina ideal (v43/v49): sérum entra como sérum extra (`casa.ts` 2c); micelar/óleo como pré-limpeza da noite; esfoliante e máscara 1 noite por semana numa noite sem ativo forte (`casa.ts` 2d, `semanal`, fora do limite de 2 fortes), com os cortes do esfoliante (gravidez com ácido, barreira, pele sensível, acne inflamada pelo scan — `acneInflamada` em `estante.ts` —, sem lista); o segundo do mesmo tipo sai com "Você já usa o [produto] para isso.";
  - `regenerar_minha_rotina(uid, passos, fora)` (migration `20261231260000`): sem rotina, cria; com rotina, cópia e troca só os passos do motor, preservando os dela (`rotina_com_preservados`), pela `aplicar_rotina` (origem `geracao`, aplica direto). Fora da chave, repassa para a `montar_minha_rotina_v2`. Teste: `supabase/tests/rotina_regenerar_estante_test.mjs`. Volta: `supabase/rollback/20261231260000_rotina_regenerar_estante_volta.sql`.

## Configs em produção

| Tabela | Valor em 01/dez/2026 |
|---|---|
| `chat_config` | Anthropic, Sonnet 5.5, esforço low, cache 1 h, 20 s até o primeiro texto |
| `analise_produto_config` | Anthropic, Sonnet 5.5, esforço low, cache 1 h, 30 s |
| `ia_config` | limite mensal US$ 199, `ciclo_termina_antes` |
| `ia_modelos_config` | criada em 09/dez/2026 (migrations `20261231200000` e `20261231240000`). `gpt-6-luna` a **100%** nas quatro funções; tempo-limite: scan 25 s, rosto 40 s, rápida 10 s; `esforco` `low` no scan, vazio (padrão) no resto. Voltar: `update ia_modelos_config set percentual = 0 where funcao in (…)` — nunca sem `where`: a tabela tem linhas de outras funções |
| `ia_modelos_config` · identificação do scan | linha `analisar-produto-identificar` (migration `20261231220000`): `gpt-6-luna` a **100%** desde 09/dez/2026 18:51 UTC, tempo-limite 8 s. Voltar: `update ia_modelos_config set percentual = 0 where funcao = 'analisar-produto-identificar';` |
| `ia_modelos_config` · busca de ingredientes | linha `ingredientes-busca` (migration `20261231230000`): `gpt-6-luna` a **100%** desde 09/dez/2026 19:20 UTC, tempo-limite 30 s. Voltar: `update ia_modelos_config set percentual = 0 where funcao = 'ingredientes-busca';` |
| `nota_regua_config` | Migration `20261231270000_nota_regua_config` (aplicada em 09/dez/2026). Uma linha, `percentual` 100 desde 09/dez/2026 21:25 UTC. Quem cai no percentual (sorteio estável por conta, prefixo `regua:`) recebe a nota da régua no `analisar-produto` e no `recomendar-produtos` (`_shared/motor/regua-config.ts`; relida a cada 60 s; falha de leitura = desligada). Desligar: `update nota_regua_config set percentual = 0;` |
| `ingredientes_config` | `busca_ligada` true, `teto_buscas_dia` 100, `dias_para_tentar_de_novo` 90, `teto_reserva_usd_dia` 3 (desde 09/dez/2026) |
| `ingredientes_config` | busca ligada, teto 100 por dia, tenta de novo em 90 dias |
| `motor_config` | ativo, lote v2 `todas` |
| `cartas_config` | regras em [fluxos-do-app.md](fluxos-do-app.md#regras-de-jogo); modo pontos ativo pela versão do app |
| `grupos_config` | convidada ligada, versão mínima 1.67 (desde 09/dez/2026), cria grupo sem assinatura no servidor |
| `avaliacao_config` | `brasil` |
| `apple_reembolso_config` | `ligado` |

Listas por conta: `contas_teste` (1), `contas_scan_ilimitado` (1), `convidada_testers` (4), `moderadores` (0), `scan_resultados_fixos`. Não copie e-mails nem ids para os docs.

## Crons (`pg_cron`, UTC)

| Job | Quando |
|---|---|
| `scan-available` | 13:00 |
| `reparar-users` | a cada 15 min |
| `cleanup-skin-previews-hourly` | de hora em hora |
| `cleanup-orphan-storage-daily` | 06:30 |
| `recortar-catalogo-daily` | 07:15 |
| `premiar-semana-grupos` | segunda, 07:05 |
| `grupos-falta-voce` | a cada 15 min |
| `espinha-retorno` | a cada 15 min |
| `denuncias-prazo` | minuto 7 de cada hora |
| `grupos-resumo-diario` | 01:00 |
| `apple-reembolso-pendentes` | a cada 15 min |
| `vigia-ia` | a cada 5 min |

Os antigos `morning-routine` e `night-routine` não existem mais; os lembretes são locais.

## Banco e Storage

- 122 migrations aplicadas, até a `20261231340000` (`handle_new_user` com `public.users` e `search_path` vazio, aplicada e registrada em 21/dez/2026 15:12 UTC; teste em PGlite e arquivo de volta em `~/Developer/niks-ai-backups/2026-12-21_handle_new_user/`). Antes dela: `20261231330000` (`users.modo_rotina`, 14/dez/2026 20:57 UTC; rollback em `supabase/rollback/`, teste em `supabase/tests/users_modo_rotina_test.mjs`; todas as contas começam com null). A `20261231320000` é a `reaplicar_trava_da_conta` (19:54 UTC); a `20261231310000` é a de "sem resposta de gravidez = perfil incompleto", 19:40 UTC; a `20261231300000` é a do texto neutro da trava; a `20261231290000` é a do alerta de IA sem crédito; a `20261231280000` é a da exclusão de conta; a `20261231270000` é a da régua da nota e a `20261231260000` a da etapa 4, `rotina_regenerar_estante`; as de 180000 a 240000 vieram de outros branches). Todas em dia entre repo e ar, menos `20261025120000` (`create_suporte`), que só existe no banco. A `20261231150000` foi renumerada e marcada como aplicada. A `20261231160000` (lote antigo) foi aplicada à mão em 08/dez e registrada com `migration repair` em 09/dez.
- `20261231180000` (salicilato de filtro solar não conta como salicílico em `texto_contraindicado`) e `20261231190000` (origem `seguranca` em `rotina_versoes`): aplicadas e registradas em 09/dez/2026 (PR #12).
- `20261231230000` (fila e reserva da busca: `reservar_busca` com a regra de 1 h, `liberar_busca`, `reserva_busca_liberada`, `teto_reserva_usd_dia`, linha `ingredientes-busca` e 282 linhas presas de volta à fila): aplicada e registrada em 09/dez/2026.
- `20261231210000` (colunas `produto_chave`, `perfil_hash`, `cache_de` e índice `product_scans_cache_idx` em `product_scans`) e `20261231220000` (linha `analisar-produto-identificar` em `ia_modelos_config`): aplicadas e registradas em 09/dez/2026.
- `20261231290000` (alerta de IA sem crédito): aplicada e registrada em 10/dez/2026 ~00:00 UTC. Cria `alertas_ia_destinos` (contas da equipe que recebem o push; hoje 2), `alertas_ia_enviados` (trava de 2 h por provedor/conta), `alertar_ia`, `alertar_ia_voltou`, `alertar_ia_push` (só service_role) e o gatilho `anthropic_conta_sem_credito_alerta` em `anthropic_contas`. Cada aviso grava em `erros_app` (plataforma `servidor`, tela `ia`, nome `ia_sem_credito`) e manda push "NIKS: IA sem crédito"; a volta manda "NIKS: IA voltou". Pôr outra conta: `insert into alertas_ia_destinos (user_id) values (…)`. Teste em 10/dez: push entregue em um dos dois aparelhos; o outro token está recusado pela Apple (BadDeviceToken).
- `20261231280000` (exclusão de conta: gatilho `users_apagada_limpa_logs` e índice `ia_custos_user_id_idx`): aplicada e registrada em 09/dez/2026 ~23:00 UTC. Volta: `~/Developer/niks-ai-backups/2026-12-09_exclusao_logs/volta.sql`.
- `20261231270000` (tabela `nota_regua_config`, régua da nota, criada a 0%): aplicada e registrada em 09/dez/2026 21:23 UTC. A `20261231260000` é da etapa 4 (`rotina_regenerar_estante`).
- RLS ligada em todas as tabelas de `public`.
- Buckets públicos: `cartas`, `produtos`. Privados (URL assinada): `scans`, `product-scans`, `coach-images`, `colecao`, `grupos`, `rotina-lotes`, `routine-photos`, `skin-previews`.
- `orphan_storage_folders` e `delete-account` cobrem `scans`, `product-scans`, `coach-images`, `routine-photos`, `colecao`, `rotina-lotes` e `grupos`.
- Exclusão de conta: as tabelas ligadas à conta saem em cascata a partir de `auth.users`. O gatilho `users_apagada_limpa_logs` (AFTER DELETE em `public.users`, migration `20261231280000`) tira o id de `ia_custos`, `ia_ferramentas` e `apple_pedidos_reembolso` e apaga a linha dela em `termos_retroativo_log`; vale para a `delete-account`, a RPC `delete_user` e o painel. `assinatura_transferencias` e `loja_eventos` ficam (trilha de compra). Testado em 09/dez/2026 numa conta de teste criada para isso: 6 fotos (rosto, produto, coleção, rotina, chat) apagadas, contas e registros técnicos limpos.
- Catálogo: 326 produtos. Marca nova entra em `marcas_faixa_preco` antes do produto.
- Quem redefinir `estado_cartas_v2` mantém `poderes.scan_antecipado` (senão a trava de 7 dias volta para as contas liberadas).
- `delete_user` (RPC) fica: builds antigas usam.
- Há duas tabelas `backup_protocolo_*` de um caso de suporte. Ficam por enquanto: não apagar.

## Suporte (planejado)

Hoje o suporte é só por e-mail. O plano é um chat no app para a usuária falar direto com a equipe. No ar já existem a função `suporte-equipe`, as tabelas `suporte_faq` e `suporte_mensagens` (vazias) e a migration `20261025120000` (`create_suporte`), que não está no repositório. Podem ser o começo disso; nenhuma tela usa. Antes de continuar, traga a migration para o repo.

## Segredos (só nomes)

OpenAI, Anthropic (3), Gemini, Replicate (`REPLICATE_API_TOKEN` é o usado; `REPLICATE_API_KEY` e `FAL_API_KEY` sobraram), Apple IAP, Superwall, RevenueCat, JWT próprio, e um por rotina de cron (`CLEANUP_SECRET`, `ORPHAN_CLEANUP_SECRET`, `SEND_NOTIFICATIONS_SECRET`, `CATALOG_CUTOUT_SECRET`, `SUPORTE_EQUIPE_SECRET`, `APPLE_NOTIF_ADMIN_SECRET`, `VIGIA_IA_SECRET`). `ADAPTY_APPLE_URL` (repasse à Adapty), gravado em 10/dez/2026 e conferido por hash. `CATALOG_CUTOUT_SECRET` também está no Vault: troque nos dois. Existe um segredo chamado `NIKS 2` de uso desconhecido; fica por enquanto, não apagar.
