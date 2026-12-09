# Servidor e funções

Lido em produção em 01/dez/2026; funções, repo × ar e contas da Anthropic relidos em 09/dez/2026. Ao publicar uma função ou mudar uma config, atualize a linha aqui.

Para conferir: `supabase functions list --project-ref <ref> -o json` e `supabase migration list --linked`. O ref do projeto está em `supabase/.temp/project-ref` depois do `supabase link`.

## Edge Functions no ar (33)

JWT = verificação do Supabase na entrada. "Não" não quer dizer aberta: a maioria confere a sessão dentro da função (`_shared/jwt.ts`). "Igual" compara com o `fix/consolidar-ar` (o `newdesign3` mais os três consertos publicados em 08/dez), ignorando espaços, incluindo os arquivos de `_shared` que a função leva.

| Função | Versão | JWT | Repo × ar | O que faz |
|---|---|---|---|---|
| `analisar-produto` | 58 | não | difere | Analisa um produto escaneado |
| `analise-rapida` | 16 | sim | igual | Análise leve antes da compra |
| `analyze-food` | 44 | não | difere | Refeição (aposentada) |
| `analyze-skin` | 62 | não | difere | Análise completa do onboarding, depois da compra |
| `analyze-skin-app` | 29 | não | difere | Análise do scan dentro do app |
| `apple-notificacoes` | 3 | não | igual | Notificações da Apple: repassa ao Superwall e responde reembolso |
| `approve-coach-protocol-change` | 37 | não | difere | Aprova ou recusa a mudança proposta no chat |
| `assinatura` | 14 | não | difere | Vincula e confere a assinatura da conta |
| `atribuir-cupom` | 22 | não | igual | Completa o cupom com a conta real (cupom aposentado) |
| `cartas` | 19 | não | igual | Cartas, pontos, missões, boas-vindas |
| `cleanup-orphan-storage` | 20 | não | só comentário | Apaga arquivos de contas que não existem (remoção ligada) |
| `cleanup-skin-previews` | 20 | não | igual | Apaga previews com mais de 2 h |
| `comprovar-assinatura` | 7 | não | difere | Valida a prova da Apple e liga a compra à conta |
| `confirmar-compra` | 2 | não | igual | Confirma no servidor a compra que o aparelho não confirmou |
| `convite` | 11 | não | igual | Redireciona links antigos de convite |
| `delete-account` | 23 | sim | igual | Apaga conta e arquivos |
| `extrair-imagem-produto` | 25 | não | difere | Foto e título a partir de um link |
| `generate-protocol` | 69 | sim | difere | Gera a rotina ideal |
| `generate-skin-preview` | 31 | sim | igual | Preview de pele; o app atual não chama (builds antigas) |
| `grupos` | 26 | não | igual | Tudo dos grupos, moderação e `convidada_status` |
| `identificar-produto-casa` | 4 | sim | igual | Identifica produto de casa no pós-compra |
| `montar-rotina-com-produtos` | 40 | não | difere | Monta a rotina com os produtos dela |
| `motor-teste` | 15 | não | só no ar | Temporária. **A apagar** (não apagar sem OK) |
| `niks-chat` | 78 | não | difere | Chat |
| `recomendar-produtos` | 46 | não | difere | Produtos por passo da rotina |
| `recortar-catalogo` | 21 | não | igual | Recorta fotos do catálogo |
| `recortar-produto` | 30 | não | difere | Recorta foto de produto sob demanda |
| `revenuecat-webhook` | 30 | não | igual | Webhook do RevenueCat (reserva legada) |
| `send-notifications` | 34 | não | igual | Envia pushes |
| `sos-espinha` | 13 | não | difere | SOS espinha e a conversa dela |
| `superwall-webhook` | 13 | não | igual | Eventos da loja pelo Superwall |
| `suporte-equipe` | 13 | não | igual | Suporte: planejado, ver abaixo |
| `validar-cupom` | 21 | não | igual | Valida cupom (aposentado) |

`analyze-skin` está no ar **sem** JWT, mas o `config.toml` diz `verify_jwt = true`: publique com `--no-verify-jwt`.

### Repo × ar

São 16 com diferença, contando a `motor-teste`. Conferido arquivo por arquivo em 09/dez/2026, contra todo o histórico do git: **nada no ar está à frente do repo**. Os três consertos que só existiam no ar (conferência de segurança do `analisar-produto`, recorte sem reuso, lote antigo que completa o período vazio) entraram pelo `fix/consolidar-ar`. Toda diferença que sobra é código do repo ainda não publicado. As principais:

- Detector em português (09/dez/2026, 20:05 a 20:13 UTC): `analisar-produto` v58 (v57 + português), `montar-rotina-com-produtos` v40 (v39 + português), `recomendar-produtos` v46, `identificar-produto-casa` v4 e `generate-protocol` v69 (cada uma + português + filtro de salicilato de filtro solar, que não tinham). A v67 e a v68 do `generate-protocol` saíram sem a checagem de login do gateway (cerca de 2 minutos; nenhuma chamada de IA no período); a v69 é o mesmo pacote com ela ligada.
- `montar-rotina-com-produtos` v38 (09/dez/2026, 18:05 UTC) = v37 + o diff do PR #12 (segurança no lote: gravidez e isotretinoína antes do remédio, remédio nunca "pode usar", isotretinoína com retinoide ou peróxido em aviso forte, salicilato de filtro não é salicílico). Volta para a v37 em `~/Developer/niks-ai-backups/2026-12-09_seguranca_lote/`.
- `montar-rotina-com-produtos` e `analisar-produto`: sem "perfil incompleto conta como gestante", sem termos em inglês no perfil, e o lote leva uma versão antiga do prompt e do contexto.
- `generate-protocol` e `recomendar-produtos`: sem a parte do motor que põe o produto de casa primeiro.
- `assinatura` e `comprovar-assinatura`: `assinatura.ts` de 09/nov.
- `niks-chat`: a estante ainda sem separar tenho, acabou e quero.
- `analisar-produto` e `sos-espinha`: registro de custo pelo formato antigo. O custo é gravado.
- `approve-coach-protocol-change`: texto antigo da ferramenta de proposta e remoção sem ingrediente.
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

\* **Troca para o `gpt-6-luna` (publicada em 09/dez/2026 a 0%: `analisar-produto` v54, `analyze-skin` v62, `analyze-skin-app` v29, `analise-rapida` v16).** Só vale para quem cai no percentual de `ia_modelos_config`; o resto segue no `gpt-5.4-mini`, como antes. Código em `_shared/modelo-novo.ts`:
- Quem entra: hash SHA-256 da chave mod 100 < `percentual`. A chave é o id da usuária (JWT); sem sessão, o IP do pedido (só em memória); sem nenhum dos dois, sorteio por chamada.
- O luna tem 1 tentativa e o tempo-limite da tabela. Falhou, passou do tempo, JSON inválido ou relatório incompleto: cai no `gpt-5.4-mini` com as tentativas de sempre. No scan, o luna só entra quando o Claude não atende.
- `ia_custos`: o luna que foi cortado ou deu erro grava uma linha com 0 tokens, `uso_estimado` e `fallback_motivo` = `abandonada: gpt-6-luna: timeout …`. A linha do mini que veio de reserva leva o motivo (`gpt-6-luna: timeout|json|erro …`).
- A resposta das quatro funções leva `ia_modelo` e `ia_reserva`. O app manda os dois para o Mixpanel a partir da build que tiver esta mudança.
- Leitura da tabela com erro = modelo novo desligado. Voltar tudo: `update ia_modelos_config set percentual = 0;` (vale em até 1 min).

**Contas da Anthropic** (`anthropic_contas`): três, com limite de US$ 99 por ciclo cada (`limite_ciclo_usd`). Estado em 09/dez/2026:

| Conta | Segredo | Renova dia | Situação |
|---|---|---|---|
| 1 | `ANTHROPIC_API_KEY` | 17 | sem crédito desde 01/dez |
| 2 | `ANTHROPIC_API_KEY_2` | 30 | sem crédito desde 01/dez |
| 3 | `ANTHROPIC_API_KEY_3` | 24 | parada desde 06/dez: atingiu o limite do ciclo |

**Desde 07/dez/2026 nenhuma conta atende.** Chat, análise de produto e SOS rodam 100% no `gpt-5.4-mini`. A identificação do scan ficou sem resposta de 07 a 09/dez (nenhum scan recebeu lista de ingredientes). Desde a v55 do `analisar-produto` (09/dez/2026 18:48 UTC) ela tem reserva: Haiku → `gpt-6-luna` (percentual da linha `analisar-produto-identificar` em `ia_modelos_config`) → `gpt-5.4-mini`. O luna e o mini dividem o tempo-limite da linha (8 s); com menos de 1 s sobrando, o mini não é chamado e o scan segue sem identificar. Cada tentativa grava em `ia_custos` com a função `analisar-produto-identificar`.

**Busca da lista de ingredientes (09/dez/2026, `analisar-produto` v56 e `montar-rotina-com-produtos` v39).** Produto sem lista na tabela: Haiku com busca web; sem conta da Anthropic, reserva pela OpenAI (`analisar-produto/busca_reserva.ts`, Responses API com `web_search` e `max_tool_calls` 2): `gpt-6-luna` pelo percentual da linha `ingredientes-busca` (tempo-limite 30 s), depois `gpt-5.4-mini` (40 s). Mesmo texto da busca e mesma `conferirLista`; a linha gravada leva `conferencias.busca_modelo`. Tetos: 100 buscas por dia (todas as tentativas com IA) e `teto_reserva_usd_dia` (US$ 3) em `ingredientes_config`, conferido por `reserva_busca_liberada()` antes de cada busca. Busca que não chamou IA devolve a reserva (`liberar_busca`); linha em "buscando" parada há mais de 1 h volta para a fila. Custo medido: US$ 0,011 a 0,032 por busca (o `max_tool_calls` não impede uma 3ª busca interna). Cada tentativa grava em `ia_custos` com a função `ingredientes-busca`.

**Scan (v55), o que mais mudou.** Nota estável: mesmo produto (`produto_chave`, marca + nome) com o mesmo perfil (`perfil_hash`) nos últimos 90 dias devolve a análise guardada, sem IA (`cache_de` aponta o scan de origem; `novaAnalise: true` pede uma nova). O `resultado` gravado leva `tempo_ms` (da identificação até gravar) e `ident_modelo` (quem identificou; null = ninguém). A conferência usa o mesmo salicilato de filtro solar e a mesma regra de remédio de receita do lote (`_shared/motor/remedio.ts`): com gravidez (retinoide, peróxido, hidroquinona) ou isotretinoína (retinoide, peróxido), evitaria; sem contraindicação, nunca "pode usar" (ressalva `medicamento`).

Ordem em `ia_config.criterio_contas` = `ciclo_termina_antes`: gasta primeiro a que vence antes. Sem crédito ou com chave inválida, a mesma pergunta vai à próxima; sem nenhuma, vai para o gpt. Leituras ficam 60 s em memória. Depois de recarregar: `update anthropic_contas set sem_credito_em = null where id = <n>;`

Trocar o provedor sem deploy (vale em até 1 min): `update chat_config set provedor = 'openai';` e `update analise_produto_config set provedor = 'openai';`

**Custos.** Toda chamada grava em `ia_custos`, em segundo plano. A coluna `parte` separa onboarding (nunca assinou) de app, por gatilho no banco. Registro nunca leva `await`.

**Limite por IP.** 20 por hora, por função: `analyze-skin`, `analise-rapida`, `generate-skin-preview`, `generate-protocol` (sem sessão) e `identificar-produto-casa`. Se o limite falhar, a chamada segue.

**Trava de assinatura nas IAs.** `ASSINATURA_TRAVA` não existe no ar, então vale AVISAR: só registra. Decisão: continua assim.

**Motor da rotina (v2).** Em `_shared/motor`: o código escolhe os ativos, a IA só escreve, o código confere. Ligado para contas criadas desde 19/nov/2026 (e para quem ainda não tem conta); lote v2 para todas.

## Trava de contraindicação

Migration `20261231140000`, no ar. Vale para qualquer caminho que grave.

- `perfil_seguranca(uid)`: sem status de gravidez **e** sem queixas conta como gestante.
- Gatilhos: `protocolos_trava`, `recomendacoes_trava`, `minha_rotina_trava` e `protocolos_monitor`. Tiram ou trocam o contraindicado e registram em `rotina_eventos`.
- O produto que ela mesma escolhe pelo app não é removido: ganha aviso forte.
- Rotina mais antiga (`protocolos.gerado_em`) nunca vira a atual.
- `aplicar_lote_rotina` (lote antigo): o período que o lote deixa vazio é completado com a rotina ideal. Aplicado à mão em 08/dez/2026; a migration `20261231160000` reproduz a função do banco e ainda falta registrá-la como aplicada.
- O veredito exibido pelo scan de produto não passa pelos gatilhos.

## Configs em produção

| Tabela | Valor em 01/dez/2026 |
|---|---|
| `chat_config` | Anthropic, Sonnet 5.5, esforço low, cache 1 h, 20 s até o primeiro texto |
| `analise_produto_config` | Anthropic, Sonnet 5.5, esforço low, cache 1 h, 30 s |
| `ia_config` | limite mensal US$ 199, `ciclo_termina_antes` |
| `ia_modelos_config` | criada em 09/dez/2026 (migration `20261231200000`). `gpt-6-luna` a **0%** nas quatro funções; tempo-limite: scan 25 s, rosto 40 s, rápida 10 s. Subir: `update ia_modelos_config set percentual = 10;` Voltar: `… = 0` |
| `ia_modelos_config` · identificação do scan | linha `analisar-produto-identificar` (migration `20261231220000`): `gpt-6-luna` a **100%** desde 09/dez/2026 18:51 UTC, tempo-limite 8 s. Voltar: `update ia_modelos_config set percentual = 0 where funcao = 'analisar-produto-identificar';` |
| `ia_modelos_config` · busca de ingredientes | linha `ingredientes-busca` (migration `20261231230000`): `gpt-6-luna` a **100%** desde 09/dez/2026 19:20 UTC, tempo-limite 30 s. Voltar: `update ia_modelos_config set percentual = 0 where funcao = 'ingredientes-busca';` |
| `ingredientes_config` | `busca_ligada` true, `teto_buscas_dia` 100, `dias_para_tentar_de_novo` 90, `teto_reserva_usd_dia` 3 (desde 09/dez/2026) |
| `ingredientes_config` | busca ligada, teto 100 por dia, tenta de novo em 90 dias |
| `motor_config` | ativo, lote v2 `todas` |
| `cartas_config` | regras em [fluxos-do-app.md](fluxos-do-app.md#regras-de-jogo); modo pontos ativo pela versão do app |
| `grupos_config` | convidada ligada, versão mínima 1.66, cria grupo sem assinatura no servidor |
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

Os antigos `morning-routine` e `night-routine` não existem mais; os lembretes são locais.

## Banco e Storage

- `20261231230000` (fila e reserva da busca: `reservar_busca` com a regra de 1 h, `liberar_busca`, `reserva_busca_liberada`, `teto_reserva_usd_dia`, linha `ingredientes-busca` e 282 linhas presas de volta à fila): aplicada e registrada em 09/dez/2026.
- `20261231210000` (colunas `produto_chave`, `perfil_hash`, `cache_de` e índice `product_scans_cache_idx` em `product_scans`) e `20261231220000` (linha `analisar-produto-identificar` em `ia_modelos_config`): aplicadas e registradas em 09/dez/2026.
- `20261231180000` (salicilato de filtro solar não conta como salicílico em `texto_contraindicado`) e `20261231190000` (origem `seguranca` em `rotina_versoes`): aplicadas e registradas em 09/dez/2026.
- 111 migrations. Todas em dia entre repo e ar, menos `20261025120000` (`create_suporte`), que só existe no banco. A `20261231150000` foi renumerada e marcada como aplicada. A `20261231160000` (lote antigo) está no repo e no banco, mas não no registro de migrations: registrar com `migration repair`, sem reaplicar.
- RLS ligada em todas as tabelas de `public`.
- Buckets públicos: `cartas`, `produtos`. Privados (URL assinada): `scans`, `product-scans`, `coach-images`, `colecao`, `grupos`, `rotina-lotes`, `routine-photos`, `skin-previews`.
- `orphan_storage_folders` e `delete-account` cobrem `scans`, `product-scans`, `coach-images`, `routine-photos`, `colecao`, `rotina-lotes` e `grupos`.
- Catálogo: 326 produtos. Marca nova entra em `marcas_faixa_preco` antes do produto.
- Quem redefinir `estado_cartas_v2` mantém `poderes.scan_antecipado` (senão a trava de 7 dias volta para as contas liberadas).
- `delete_user` (RPC) fica: builds antigas usam.
- Há duas tabelas `backup_protocolo_*` de um caso de suporte. Ficam por enquanto: não apagar.

## Suporte (planejado)

Hoje o suporte é só por e-mail. O plano é um chat no app para a usuária falar direto com a equipe. No ar já existem a função `suporte-equipe`, as tabelas `suporte_faq` e `suporte_mensagens` (vazias) e a migration `20261025120000` (`create_suporte`), que não está no repositório. Podem ser o começo disso; nenhuma tela usa. Antes de continuar, traga a migration para o repo.

## Segredos (só nomes)

OpenAI, Anthropic (3), Gemini, Replicate (`REPLICATE_API_TOKEN` é o usado; `REPLICATE_API_KEY` e `FAL_API_KEY` sobraram), Apple IAP, Superwall, RevenueCat, JWT próprio, e um por rotina de cron (`CLEANUP_SECRET`, `ORPHAN_CLEANUP_SECRET`, `SEND_NOTIFICATIONS_SECRET`, `CATALOG_CUTOUT_SECRET`, `SUPORTE_EQUIPE_SECRET`, `APPLE_NOTIF_ADMIN_SECRET`). `CATALOG_CUTOUT_SECRET` também está no Vault: troque nos dois. Existe um segredo chamado `NIKS 2` de uso desconhecido; fica por enquanto, não apagar.
