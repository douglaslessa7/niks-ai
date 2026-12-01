# Em aberto

Atualizado em 01/dez/2026. Resolveu? Tire daqui e registre em `decisoes.md`.

## CONFIRMAR COM FELIPE

1. Pasta local oficial de build. A 1.67 (5) saiu de `~/Developer/niks-ai-1.68`.
2. Quem aprova textos e deploys.
3. Android: ativo ou pausado.
4. Cupom de influenciadora: vale ou sai. Campanha e funções estão ativas.
5. Refeição, Alarme e Dica do dia: pausados ou aposentados.
6. Suporte: existe painel externo? A migration `20261025120000` (`create_suporte`) só existe no banco.
7. Tabelas `backup_protocolo_*` e o segredo `NIKS 2`: podem sair?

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
- Anthropic: contas 1 e 2 sem crédito; a promoção da conta 3 acaba em 24/dez/2026.
- `montar-rotina-com-produtos` e `analisar-produto` no ar sem "perfil incompleto conta como gestante". No que é gravado, os gatilhos do banco cobrem; o veredito exibido pelo scan, não.
- A geração sob demanda da aba Rotina não usa `comTravaDaRotina`.
- Travas da convidada são só de interface, menos criar grupo.
- `AvisoCadeado.tsx` registra o paywall sem `syncSuperwallAttributes`.
- `analyze-skin` sem teto na chamada da OpenAI.
- "Próximas conquistas" mostra progresso zero para todas em produção.
- Horário noturno entre 00:00 e 03:59 quebra o herói da Home (a roda do Perfil deixa escolher).
- Perfil sem Termos e sem "Restaurar compra", que uma mensagem de erro manda usar.
- `food-camera` sem o consentimento de IA.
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
