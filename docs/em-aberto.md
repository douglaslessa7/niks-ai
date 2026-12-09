# Em aberto

Atualizado em 09/dez/2026. Resolveu? Tire daqui e registre em `decisoes.md`.

## Consolidação dos PRs #11 a #15 (09/dez/2026): não fazer merge sozinha

- **Para as duas sessões: não fazer merge do #14 (nem dos #11, #12, #13 e #15) por conta própria.** O ar de hoje tem o código dos cinco e eles dependem uns dos outros (#15 sobre o #11; #13 sobre o #14 e com o #12 dentro). O merge no `newdesign3` é feito numa ordem só, por uma sessão, com OK do Felipe.
- **No `newdesign3` há mudanças antigas que NÃO estão no ar.** Publicar qualquer função a partir do repo leva junto o que o repo tem a mais nela. Não publicar sem testar:
  - Tradução para o inglês (estrutura de tradução, inglês desligado): termos em inglês no motor (`_shared/motor`: perfil, dores, detectar, conferência, produtos) e nos textos das funções.
  - Estante com tenho, acabou e quero no chat (`niks-chat`, consultas da estante).
  - Perfil incompleto conta como gestante no motor do scan e do lote (`analisar-produto`, `montar-rotina-com-produtos`); no lote, versão nova do prompt e do contexto.
  - Produto de casa primeiro no plano de ativos (`generate-protocol`, `recomendar-produtos`: `plano.ts`, `produtos.ts`, `recomendar.ts`, `gerar.ts`).
  - Texto novo da ferramenta de proposta do chat ("não chame no primeiro pedido") e remoção sem ingrediente (`approve-coach-protocol-change`, `niks-chat/proposta.ts`).
  - `assinatura.ts` mais novo que o de 09/nov (`assinatura`, `comprovar-assinatura` e as funções que o levam).
  - Registro de custo pelo formato novo (`analisar-produto`, `sos-espinha`).
- Conferido em 09/dez/2026, arquivo por arquivo nas 11 funções publicadas desde 08/dez: nenhuma linha do ar fica fora do repo; o que difere é código do repo ainda não publicado (lista acima) e partes de PR que não foram para todas as funções (ex.: filtro de salicilato em `reacoes.ts` não está no `generate-protocol` nem no `recomendar-produtos`).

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
