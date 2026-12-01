# NIKS — regras para o Claude

**Ao terminar qualquer tarefa que mude comportamento do app, servidor ou processo, atualize o doc correspondente em docs/ no mesmo commit.**

| Mudou | Atualize |
|---|---|
| Tela, fluxo, feature, flag do app, regra de jogo | `docs/fluxos-do-app.md` |
| Edge Function, migration, config do banco, cron, modelo de IA | `docs/servidor-e-funcoes.md` |
| Paywall, produto, portão de acesso, compra | `docs/monetizacao.md` |
| Build, deploy, teste, processo, incidente | `docs/operacao.md` |
| Armadilha técnica nova | `docs/licoes-tecnicas.md` |
| Decisão de produto ou técnica (data e motivo) | `docs/decisoes.md` |
| Dúvida ou pendência aberta ou resolvida | `docs/em-aberto.md` |
| Evento do Mixpanel | `docs/tracking-plan.md` |

O `README.md` só muda se mudar como rodar, testar, buildar ou onde fica cada doc. Publicou uma função ou aplicou uma migration? Registre a versão e a data.

## Como escrever nos docs

- Descreva o que o código faz hoje, conferido no código ou no ar. Sem registro de sessão: substitua o texto velho em vez de acrescentar outro por cima.
- O que não dá para conferir leva "CONFIRMAR COM FELIPE".
- Nunca escreva chave, senha, token, e-mail, nome de pessoa, UUID de conta ou id de transação. Vale para comentários de código e migrations novas.

## Regras que não podem ser quebradas

1. Quem aprova textos e publicações é o Felipe. Migration em produção, por menor que seja, só com OK. Uma de cada vez, nunca `supabase db push`.
2. Publicar Edge Function só com OK, partindo da versão NO AR, cada função em pasta própria (o download sobrescreve `_shared`).
3. DELETE em produção só por `id` explícito, depois de listar. Nunca por `user_id`, data ou filtro amplo.
4. Backup e arquivo de volta antes de mexer em produção.
5. Só uma sessão gera builds, na pasta `~/Developer/niks-ai`, branch `newdesign3` igual ao do GitHub. As outras sobem branch. Worktree é temporária: apague no fim da tarefa, depois de enviar tudo.
6. `npx expo prebuild -p ios` sem `--clean`.
7. A árvore pode estar em uso por outra sessão: nada de `git stash`, `checkout` amplo, `git add .` ou patch por pasta. Subagente não roda git.
8. RevenueCat fica como está (reserva legada). Não remover nem usar como fonte principal.
9. Produto contraindicado na gravidez nunca pode ser recomendado. Perfil incompleto conta como gestante.
10. IA só por Edge Function, e toda chamada grava em `ia_custos` sem `await` (`_shared/ia-custos.ts`).
11. Mocks só no simulador; reinicie o app depois. Simulador criado para teste é apagado no fim.
12. Na interface, nunca "diagnóstico": use "análise" ou "avaliação".

Detalhes e motivos: `docs/operacao.md`.
