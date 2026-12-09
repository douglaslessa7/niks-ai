# Em aberto

Atualizado em 09/dez/2026. Resolveu? Tire daqui e registre em `decisoes.md`.

## Respondido pelo Felipe (01/dez/2026)

- O push da cortesia de boas-vindas **foi enviado** às usuárias.
- As tabelas `backup_protocolo_*` e o segredo `NIKS 2` **ficam por enquanto: não apagar**.

## Planejado

- Alarme volta em breve.
- Chat de suporte no app ([servidor](servidor-e-funcoes.md#suporte-planejado)).
- Rotina a partir da estante: [plano](plano-rotina-estante.md), aprovado em 09/dez/2026. Etapas 0 e 1 em andamento.

## Decisões de produto em aberto

- **"Esqueceu sua senha?"** não tem ação no login.
- **Aviso de versão nova** nunca apareceu porque a loja publica "1.0.67". Resolve-se quando a loja publicar "1.67", igual ao binário.
- **Retomada do pós-compra**: o progresso vale 7 dias, mas o sinal de compra vale 24 h. Sem conta, pela leitura do código, o limite real é 24 h. Não testado.
- **`pc-camera`** não está em `SEM_LINK` (`app/+native-intent.tsx`).
- **Textos propostos**: aviso de troca de produtos (há registro de aprovação em 01/dez; o comentário no código não mudou e o texto não tem inglês), perguntas e demo do onboarding, que usa uma marca real.
- **SOS espinha** sem revisão médica dos prazos. Números ("200 mil", "237.887"), depoimentos e fotos: confirmar fonte e autorização.
- **Funções do repo não publicadas**: publicar ou manter a diferença documentada.

## Técnico

- **Troca para o `gpt-6-luna` (09/dez/2026): publicada a 0%, falta subir para 10% (aguarda OK).** Migration `20261231200000_ia_modelos_config` aplicada e registrada em 09/dez. Publicadas em 09/dez, cada uma montada sobre o download do ar só com a troca de modelo:

  | Função | Antes | Agora |
  |---|---|---|
  | `analisar-produto` | 53 | **54** |
  | `analyze-skin` | 61 | 62 |
  | `analyze-skin-app` | 28 | 29 |
  | `analise-rapida` | 15 | 16 |

  Conferido em cada uma: OPTIONS 200, sem login igual a antes, chamada real com a conta interna respondida pelo `gpt-5.4-mini` (a 0%, o mesmo de antes). Backup das versões anteriores: `~/Developer/niks-ai-backups/2026-12-09_luna/ar/`. O `analisar-produto` já passou para a v55 (item abaixo).
- **`analisar-produto` no ar: v57 (09/dez/2026 19:23 UTC) é a versão de referência.** É a v56 (nota estável, reserva da identificação, salicilato de filtro, remédio de receita, reserva da busca) mais o nível de raciocínio do luna configurável (`ia_modelos_config.esforco`, em `_shared/modelo-novo.ts` e `roteador.ts`), publicado pela sessão dos modelos. Backup: `~/Developer/niks-ai-backups/2026-12-09_analisar-produto_v57`.
- **Regra para as duas sessões (09/dez/2026), `analisar-produto`:** antes de publicar, baixar a versão no ar, conferir o registro neste arquivo e aplicar só o próprio diff em cima. Depois de publicar, registrar aqui a nova versão (número, data e o que mudou). Voltar versão de função é só manual, com OK do Felipe: os vigias automáticos só mudam configuração (percentual em `ia_modelos_config`).
- **Busca de ingredientes com reserva da OpenAI (09/dez/2026 19:20 UTC): `analisar-produto` v56 e `montar-rotina-com-produtos` v39.** As duas são a versão anterior (v55 e v38) mais só a reserva da busca (`busca_reserva.ts`, `ingredientes.ts`, `_shared/modelo-novo.ts` no montar-rotina). **O `analisar-produto` já está na v57 (item acima); o `montar-rotina-com-produtos` parte da v39.** Backup das anteriores: `~/Developer/niks-ai-backups/2026-12-09_nota_estavel/analisar-produto_v55` e `~/Developer/niks-ai-backups/2026-12-09_busca_reserva/`. Reserva a 100%. Pendente:
  - As linhas presas ("buscando" de 07 a 09/dez) estão sendo buscadas em lotes pela função temporária `ingredientes-piloto`, até 70 buscas por dia. **Apagar a `ingredientes-piloto` quando a fila esvaziar.**
  - Acompanhar até 10/dez: vigia volta a reserva da busca para 0% se o gasto do dia passar de US$ 3, se mais de 70% das listas achadas forem reprovadas pela conferência ou se aparecer erro novo de tela. Não republica versão.
  - O texto da busca manda copiar a lista "como está na página": site brasileiro com a lista em português sai em português (4 dos 19 achados no piloto). A conferência aceita isso só para site oficial `.br`. Decidido (09/dez/2026): a lista em português serve, desde que o detector reconheça os ativos de risco em português (`detectar.ts`, `casa.ts`, teste `detectar_pt_test.ts`). Publicado em 09/dez/2026: `analisar-produto` v58 (v57 + português) e `montar-rotina-com-produtos` v40 (v39 + português). `generate-protocol` v67 (66 + português + filtro de salicilato) foi publicada com a checagem de login do gateway desligada por engano (antes ligada; POST sem login passou de 401 para 400). Pendente de OK: republicar o mesmo pacote com a checagem ligada. `recomendar-produtos` (no ar 45) e `identificar-produto-casa` (no ar 3) ainda não publicadas.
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
- `aplicar_lote_rotina` tem EXECUTE para `anon` no banco; a migration dá só a `authenticated` e `service_role`. Sem efeito prático (`auth.uid()` nulo), mas fora do padrão.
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
