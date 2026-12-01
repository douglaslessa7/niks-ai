# Histórico

Textos datados, guardados como registro. Não descrevem o app de hoje.

| Arquivo | O que é |
|---|---|
| [handoff-rotina-2026-10-10.md](handoff-rotina-2026-10-10.md) | Handoff da Minha rotina |
| [testes-rotina-2026-11-16.md](testes-rotina-2026-11-16.md) | Bateria de 26 cenários do motor da rotina |
| [relatorio-uso-2026-11-30.md](relatorio-uso-2026-11-30.md) | Relatório de uso; gere outro com `scripts/relatorio-uso.py` |
| [varredura-2026-12-01.md](varredura-2026-12-01.md) | Varredura de saúde do app |
| [bugs-2026-12-01.md](bugs-2026-12-01.md) | Bugs de usuárias reais e correções da 1.68 |

## README anterior

O README de 4.781 linhas foi substituído em dez/2026. Muitos comentários no código citam seções dele ("ver README, seção 15"). Para ler:

```bash
git show 16f2f1c:README.md
```

Ele está desatualizado em features; use só para achar o porquê de um detalhe. Onde foi parar cada assunto:

| Seção antiga | Hoje |
|---|---|
| Regras de desenvolvimento, Supabase, simulador, build, patches | [operacao.md](../operacao.md) |
| Haptics, cache, decisões técnicas 1 a 30 | [licoes-tecnicas.md](../licoes-tecnicas.md) |
| Seção 15 (guard), RevenueCat, Superwall | [monetizacao.md](../monetizacao.md) |
| Edge Functions, tabelas, crons | [servidor-e-funcoes.md](../servidor-e-funcoes.md) |
| Onboarding, home, cartas, grupos, SOS | [fluxos-do-app.md](../fluxos-do-app.md) |

O prompt antigo da NIKS (`NIKS-coach-system-prompt`) foi removido: o que vale está em `supabase/functions/niks-chat/prompt.ts`.
