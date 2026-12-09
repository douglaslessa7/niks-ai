# Em aberto

Atualizado em 09/dez/2026. Resolveu? Tire daqui e registre em `decisoes.md`.

## Respondido pelo Felipe (01/dez/2026)

- O push da cortesia de boas-vindas **foi enviado** às usuárias.
- As tabelas `backup_protocolo_*` e o segredo `NIKS 2` **ficam por enquanto: não apagar**.

## Planejado

- Alarme volta em breve.
- Chat de suporte no app ([servidor](servidor-e-funcoes.md#suporte-planejado)).
- Rotina a partir da estante: [plano](plano-rotina-estante.md), aprovado em 09/dez/2026. Etapas 0 e 1 em andamento.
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

## Técnico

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
