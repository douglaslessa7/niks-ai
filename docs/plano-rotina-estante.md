# Plano: rotina a partir da estante

Aprovado pelo Felipe em 09/dez/2026. Origem: a análise de 09/dez (rotina que não usa os produtos de casa, sobrescritas, nota instável). Ao concluir uma etapa, marque aqui e registre em `decisoes.md`.

## Objetivo

Os produtos que ela tem em casa ("Tenho" na estante e fotos do pós-compra) são a **base** da rotina, não um encaixe no fim. Há uma só fonte da verdade e um só gravador, e a rotina só muda com uma ação dela.

## Decisões (09/dez/2026)

1. A rotina ideal sai da tela. Fica só a Minha rotina, com histórico de versões.
2. O esqueleto (o que entra, período, ordem, dias, incompatíveis) é 100% código. A IA só escreve os textos.
3. A primeira rotina da compra é aplicada direto. A tela mostra "Montamos com X dos seus Y produtos" e a lista "Ficaram de fora", com o motivo.
4. Começa pelas etapas 0 e 1.

## Fluxo

```
produto entra (foto do pós-compra, lote, "Tenho" no scan, catálogo)
  └─► fichar-produto ──► ficha (nome, categoria, INCI, ativos) em colecao_produtos
         └─ confiança baixa ──► "É este?" (3 candidatos ou digitar o nome); nada é descartado

estante, scan de pele ou perfil mudou ──► rotina "desatualizada" + cache da recomendação apagado
  └─► faixa "Atualizar minha rotina?" na aba Rotina

montar-rotina ──► PROPOSTA (rotina_versoes) ──► tela: entra / sai / ficou de fora (motivo) / "você não tem"
  └─► [Aplicar] ──► aplicar_rotina (única que grava minha_rotina_passos; transação; base_versao)

chat e edição manual ──► aplicar_rotina, como mudança sobre a versão atual
```

## Código × IA

| Código | IA |
|---|---|
| Casar a foto com o catálogo e a tabela de ingredientes; limiares de confiança | Ler marca e nome na foto |
| INCI → ativos, categoria, concentração | Transcrever o rótulo; buscar o INCI na web |
| Segurança (gravidez e perfil incompleto, isotretinoína, reação, barreira, rosácea) | — |
| Compatibilidade com a pele (`avaliarParaPele`), quem entra, quem sai e o motivo | — |
| Período, ordem, dias, incompatíveis, no máximo 2 fortes, lacunas essenciais, sugestão do catálogo | — |
| Gravação, versão, trava | Textos de "como usar" e a explicação, que não mudam a decisão |

## Etapas

| # | Etapa | Situação |
|---|---|---|
| 0 | Consolidar o que está no ar: merge dos três consertos de 08/dez, repo × ar conferido, registro da migration do lote, docs | PR do `fix/consolidar-ar` |
| 1 | Gravador único: `rotina_versoes`, `aplicar_rotina`, todos os gravadores passando por ela, evento `rotina_substituida`, paliativo do lote | PR do `feat/rotina-gravador-unico` (depende do `fix/consolidar-ar`) |
| 2 | Ficha única com cache | — |
| 3 | Compatibilidade determinística | — |
| 4 | `montar-rotina` a partir da estante | — |
| 5 | Telas | — |
| 6 | Migração das usuárias | — |
| 7 | Limpeza do antigo | — |

### Etapa 1: gravador único (estimativa: 4 a 5 dias)

- `rotina_versoes` guarda cada versão aplicada ou proposta, com origem e versão de base.
- `aplicar_rotina` faz a transação e a trava por usuária, confere a `base_versao` e mantém os gatilhos de contraindicação.
- Passam por ela: lote, compra atrasada, geração sob demanda, primeiro scan, chat e `criar_minha_rotina`.
- O lote e a compra atrasada geram **proposta** quando já existe uma rotina mais nova.
- A aprovação do chat devolve os passos pedidos, gravados e barrados.
- Evento `rotina_substituida` em `rotina_eventos`, com a origem e os minutos desde a anterior.
- Migration com a v0 de todas as Minhas rotinas atuais, sem apagar nada.
- **Paliativo do lote** (até a etapa 4): o lote usa a estante inteira ("Tenho"), não só as fotos do lote, e preserva os passos com origem `usuaria` e `chat`.
  - Cabe no `casa.ts` sem retrabalho: o `decidirCasa` recebe fichas de qualquer fonte (`montarFicha`).
  - O que é provisório é só a leitura da estante para a ficha, que a etapa 2 troca pela ficha em cache.
  - Sem o INCI, o item da estante entra pelos ativos do nome e da categoria, e nunca como tratamento forte.
- Como ficou no código:
  - `fichasDaEstante` em `montar-rotina-com-produtos/v2.ts` lê até 60 itens "Tenho" **marcados por ela** (`marcado_em`: toque em "Tenho em casa" ou "Já comprei", ou foto de lote ou do pós-compra), com a lista da tabela de ingredientes e sem busca na web;
  - o "tenho" automático (produto posto num passo, scan pedido por um passo, migration de out/2026) não entra. Hoje são 15.836 de 20.905 itens;
  - a preservação dos passos `usuaria` e `chat` e a proposta ficam no banco (`rotina_com_preservados` e `aplicar_rotina`), e valem também para o lote antigo;
  - a adoção de ativo forte (`planoComCasa`) continua olhando só as fotos do lote.
- Geração sob demanda e primeiro scan passam pela `aplicar_rotina` através de `criar_minha_rotina` e `montar_minha_rotina_v2`, com origem `criar` ou `geracao`. As duas não se distinguem na origem.
- Edição manual pelo app continua direta (sobe a revisão) até a etapa 5.
- Chave `rotina_config.gravador` (entra com `contas`, lista vazia). Teste em produção com uma conta interna antes de `todas`.
- Build antiga: o lote aplica direto. A proposta só vale na build que a mostra (`aceita_proposta`).

### Etapa 1: teste em produção com a conta interna (antes de `todas`)

Pré-requisitos: migration aplicada, as três funções publicadas e a chave em `contas` com só a conta interna. Pôr o id dela em `rotina_config.contas` à mão (nunca escrever o id nos docs). Ela está em `contas_teste`, sem o teto de 1 lote por dia.

1. **Chat:** pedir um passo novo e aprovar.
   - Esperado: `rotina_versoes` com origem `chat`, `rotina_substituida` com os minutos, os ids dos passos que ficaram iguais, e o check do dia preservado.
2. **Chat barrado:** pedir um passo com retinoide numa conta marcada como tentante ou gestante.
   - A mudança do perfil da conta interna pede OK.
   - Esperado: `passos_barrados` na resposta do approve e o passo fora da rotina.
3. **Lote sem edição:** antes, criar um passo à mão e marcar "Tenho em casa" num produto.
   - Esperado: aplica direto; o passo dela fica; o produto marcado pode entrar; o "tenho" automático não entra.
4. **Lote com edição no meio** (build nova, TestFlight): enviar o lote e editar um passo antes de ele terminar.
   - Esperado: a tela "Sua rotina atual não foi alterada".
   - "Manter a atual" deixa o lote `recusada`. Repetir e tocar "Usar a nova rotina": a rotina muda e fica `rotina_substituida` com origem `proposta`.
5. **Build da loja** (sem a tela): repetir o item 4.
   - Esperado: aplica direto, como antes, com o passo dela preservado.
6. **Fila da compra** (se der para reproduzir o pós-compra na conta interna):
   - fotos antigas e rotina editada depois: proposta;
   - sem rotina: aplica direto.
7. **Volta:** `gravador = 'desligado'`.
   - Esperado: o próximo lote segue o caminho de antes, sem versão nova.
   - Religar.
8. **Durante 2 a 3 dias,** acompanhar:
   - `rotina_eventos` dos tipos `rotina_substituida`, `rotina_proposta`, `rotina_proposta_recusada` e `trava_contraindicacao`;
   - `erros_app`;
   - os logs das três funções (`LOTE_V2` `ESTANTE` e `PRONTO`, `MINHA_ROTINA_WRITE_FAILED`, `MINHA_ROTINA_BARRADOS`).

Tudo certo: `gravador = 'todas'`. Os eventos `rotina_substituida` de menos de 1 minuto devem cair perto de zero.

### Etapa 2: ficha única (estimativa: 4 a 6 dias, mais o tempo da busca)

- `fichar-produto`:
  - identificação pelo Haiku, com o gpt de reserva (a identificação do scan hoje não tem reserva);
  - depois o catálogo, depois `produtos_ingredientes`, depois a busca web;
  - cache por `produto_chave` (marca e nome normalizados).
- **Subir o teto diário da busca de INCI e fichar a estante inteira ANTES da etapa 4.**
  - São 7.821 produtos únicos e 925 listas conferidas. Com teto de 100 por dia levaria cerca de 80 dias.
  - O custo é de cerca de US$ 0,016 por busca, uns US$ 110 no total.
- "É este?" quando a confiança é baixa, com digitação do nome como alternativa.
- O motivo "sem ingredientes" pede uma ação: "fotografe o rótulo de trás".

### Etapa 3: compatibilidade determinística (estimativa: 4 a 6 dias, mais a revisão dos pisos com dermatologista)

`avaliarParaPele(ficha, perfil)` é uma só função para o scan e a rotina. O LLM do scan passa a só explicar.

- **(a) Reação por ativo específico e com intensidade.**
  - Termo genérico ("ácido", "peeling") não derruba a família toda: vira ressalva, e o app pergunta qual ativo foi.
  - O onboarding passa a gravar a intensidade.
- **(b) "Já uso sem reação" e "indicado pela dermatologista".** Um produto assim só vira "evitaria" por regra de segurança dura:
  - gravidez ou perfil incompleto;
  - isotretinoína;
  - alergia declarada àquele produto ou ativo.

  Ressalvas de pele (sensibilidade, barreira leve, fototipo, tipo de pele) viram aviso, não corte.

### Etapas 4 a 7 (estimativa: 13 a 17 dias)

- **4. `montar-rotina`** (PR `feat/rotina-da-estante`, 09/dez/2026, não publicado; detalhes em [em-aberto](em-aberto.md)):
  - plano de ativos (`montarPlano`);
  - `decidirCasa` sobre a estante inteira;
  - esqueleto por categoria (limpeza, tônico, sérum ou tratamento, olhos, hidratante, protetor);
  - lacunas essenciais, com sugestão "você não tem";
  - a IA escreve os textos.
- **5. Telas:** proposta, "Montamos com X dos seus Y", faixa "Atualizar minha rotina?", confirmar estante, cartão do chat com os passos barrados.
- **6. Migração:**
  - v0 de todas;
  - fichar a estante em lote;
  - proposta v1 sem aplicar, com os passos `usuaria` e `chat` travados;
  - chave por conta (novas, depois 10%, depois todas).
- **7. Limpeza:** aposentar `criar_minha_rotina`, `montar_minha_rotina_v2`, as RPCs de lote, a escrita em `protocolos` e o cache de `recomendacoes_produtos`. Só depois da versão mínima que tira as builds antigas.

## Fluxo guiado (10/dez/2026)

Origem: pedidos de reembolso com a mesma queixa ("eu que praticamente monto minha rotina"). O motor da estante (etapa 4) já está no ar para todas (`gravador = 'todas'`). O que falta é a ordem do fluxo e as telas.

Situação em 10/dez/2026 (últimos 30 dias, conferida no banco e no Mixpanel):

- O lote do pós-compra leva 20 s na mediana, 29 s no p90 e 47 s no máximo. Os lotes da aba Rotina são raros: 49 em 30 dias.
- No pós-compra, a mediana é de 7 fotos por lote.
- Das que viram "Vamos ver o que você já tem", 63% abriram a câmera e 55% enviaram o lote. Cerca de 37% seguiram sem fotos.
- A primeira Minha rotina é gravada pelo `recomendar-produtos` com a estante ainda vazia. O lote chega depois e troca a rotina.
- Das contas novas pagas sem lote, 37% ficaram com todos os passos com produto do catálogo.
- Nenhum lote virou proposta até agora. O `base_em` só chega com a build 1.68.

Tamanho: **P** = até 1 dia, **M** = 2 a 3 dias, **G** = mais de 3 dias. Os textos novos dependem do OK do Felipe.

### Onda 1: parar de mandar ela escolher

| Item | Arquivos | Onde | Tamanho | Visual |
|---|---|---|---|---|
| Produto do catálogo no passo aparece como "tenho" e esconde a tag "Quero comprar" | `lib/minhaRotina.ts` (mapeamento do `produto_catalogo_id`, hoje `status: 'tenho'`), `TagStatusProduto`, card do passo em `app/(app)/(abas)/protocolo.tsx` | App | P | Sim (tag) |
| Ordem do `EscolherProdutoSheet`: estante → escaneados → catálogo do passo → todos os recomendados | `components/rotina/EscolherProdutoSheet.tsx` (montagem dos dados e ordem das seções) | App | P | Sim |
| Textos que mandam escolher: tutorial ("Falta só escolher os produtos de cada passo…"), "Escolher produto" do card e do guia, desafio d3 "Colocar os produtos na rotina" | `components/rotina/RotinaTutorial.tsx`, `app/(app)/(abas)/protocolo.tsx` (card e guia), `components/missoes/CardMissoes.tsx`, `components/coach/GuiaHost.tsx`, `lib/missoes.ts` | App | P (só texto); M se o d3 mudar de regra | Sim (texto). CONFIRMAR COM FELIPE os textos |
| Quem enviou fotos nunca vê "falta escolher": sem o d3 de escolher e sem o chamado de "Escolher produto" (passo sem produto vira "sugestão" ou some) | `lib/missoes.ts`, `components/missoes/CardMissoes.tsx`, `app/(app)/(abas)/protocolo.tsx`; condição: `users.rotina_intro_status = 'escanear'` ou lote existente | App | P–M | Sim |

### Onda 2: a primeira rotina sai pronta e explicada

| Item | Arquivos | Onde | Tamanho | Visual |
|---|---|---|---|---|
| `pc-rotina-pronta` (e as frases do `pc-gerando`) sem prometer rotina pronta para quem fotografou: "vamos montar com os seus N produtos" | `app/(onboarding)/pc-rotina-pronta.tsx`, `app/(onboarding)/pc-gerando.tsx` | App | P | Sim (texto e lista) |
| Primeira rotina = resultado do lote para quem mandou fotos. O `loading-rotina` espera o lote (até ~45 s, perto do máximo visto) e abre o `lote-resultado` em modo "primeira rotina". Estourou ou deu erro: vai à Home como hoje, e o `AvisoLote` e o push levam ao resultado. O cache de `recomendacoes_produtos` (feito com a estante vazia) é refeito depois do lote | `lib/concluirCompra.ts` e `lib/filaProdutosCasa.ts` (devolver o `lote_id`), `app/(onboarding)/loading-rotina.tsx`, `app/(scan)/lote-resultado.tsx`, `lib/rotinaLotes.ts` (`buscarLote`); servidor opcional: o lote apaga ou refaz a recomendação | Ambos | M | Sim |
| Uma linha de "por que" por passo, por código, sem IA. Tratamento: "Entrou para {{dor}}" pelo `plano.ativos[].dores`. Básicos: frase fixa por tipo, ligada ao tipo de pele ou à barreira do scan. Fica gravada no passo | Novo `_shared/motor/porque.ts` (puro); `lote.ts` (`passosDaMinhaRotina`) e `recomendar.ts`; migration: coluna `minha_rotina_passos.porque` e repasse em `aplicar_rotina`, `aplicar_lote_rotina_v2`, `montar_minha_rotina_v2`, `regenerar_minha_rotina`; app: `lib/minhaRotina.ts`, card em `protocolo.tsx`, `lote-resultado.tsx` | Ambos | M (G com os básicos ligados ao scan) | Sim. CONFIRMAR COM FELIPE os textos |
| "Ficou de fora porque…" na estante, lendo `colecao_produtos.motivo_fora_rotina` (já gravado pelo lote e pela geração; nenhuma tela lê hoje) | `lib/colecao.ts` (select), `components/product/ProdutoEstanteOverlay.tsx`, card da estante em `app/(app)/(abas)/recomendacao-produtos.tsx` | App | P–M | Sim |
| Botão principal "Montar minha rotina com o que eu tenho" na aba Rotina. Com fotos novas, é o lote (teto de 1 por dia). Só com a estante, remonta pela geração (`recomendar-produtos` com `regenerate`, sem teto) | `app/(app)/(abas)/protocolo.tsx`, `lib/abrirMontarRotina.ts`; servidor se a remontagem pela estante virar proposta em vez de aplicar | Ambos | M | Sim |
| **3 modos de montagem** (casa / melhores / auto), ver abaixo | ver abaixo | Ambos | G no total | **Mexe no visual: tela nova** |

#### 3 modos de montagem (viabilidade, 10/dez/2026)

Antes de montar, ela escolhe o modo. Quem tocar "Não tenho produtos agora" não vê a escolha. As travas de segurança do `casa.ts` (`corteDeSeguranca`) continuam antes de qualquer modo.

- **casa**: o comportamento atual do `montarDaEstante`. O produto dela vem primeiro, e o catálogo só entra no passo vazio.
- **melhores**: o produto dela só entra com nota ≥ 75 e a no máximo ~10 pontos do melhor do catálogo para aquele passo. Senão, entra o catálogo.
- **auto**: o modo sai da pergunta do onboarding "Como você quer montar sua rotina?" (`users.orcamento_faixa`, 1 a 3, em `components/onboarding/personalizacao.ts`):
  - 3 ("Dinheiro não importa, quero minha melhor pele") → melhores;
  - 1 ("Quero o melhor custo-benefício") → casa, com o catálogo do mais barato com nota boa;
  - 2 ("Posso investir um pouco mais") → casa.
  - Nas contas novas de 30 dias: 1.077 escolheram 1; 1.003, 2; 461, 3; 1.404 não responderam (precisa de um padrão: casa).

| Parte | Arquivos | Onde | Tamanho |
|---|---|---|---|
| Nota dos produtos dela dentro do montar. A régua (`regua.ts`) é código puro, sem IA: custo zero e milissegundos. O lote já tem a lista de ingredientes (rótulo, tabela ou busca) e a estante tem a da tabela; sem lista, a nota sai "estimada". Hoje o lote não calcula nota (veredito fixo 80/25) e a v48 nem leva `regua.ts` no pacote | `_shared/motor/casa.ts` (adaptar `FichaCasa` → ficha da régua), `regua.ts`, `ficha.ts`, `regua-dados.ts` no pacote do `montar-rotina-com-produtos` | Servidor | M |
| Parâmetro `modo` em `ContextoCasa`, usado em `decidirCasa` → `opcoesDeCasa` (corte "melhores": nota da casa × melhor nota do `catalogoDoPasso`) e em `escolherEntreDela`. No modo casa com faixa 1, `listaDoCatalogo` ordena pela `faixa_preco` dentro das notas ≥ 75 | `_shared/motor/casa.ts`, `estante.ts` (`montarDaEstante`), `produtos.ts` (`listaDoCatalogo`); quem passa o modo: `montar-rotina-com-produtos/v2.ts` e `_shared/motor/recomendar.ts` (`montarProdutosV2`). O lote também precisa das notas do catálogo (`listasDoCatalogo` + `notasDoCatalogo`, hoje só no `recomendar-produtos`) | Servidor | M |
| Gravar a escolha: `users.modo_rotina` (casa, melhores ou auto; nulo = auto). Migration pequena, com OK | migration nova; `store/onboarding.ts` ou a tela nova | Ambos | P |
| Trocar de modo depois: grava `modo_rotina` e remonta pela estante (`recomendar-produtos` com `regenerate`, que chama `regenerar_minha_rotina`, sem foto e sem teto). Com rotina editada por ela, vira proposta | Perfil ou aba Rotina; `lib/regenerateProtocolInApp.ts` | Ambos | M |
| Tela nova da escolha (pós-compra, depois da câmera, e na aba antes do lote) | nova tela em `(onboarding)` e no fluxo do lote | App | M. **Mexe no visual: tela nova** |

Pontos de atenção:

- **Gestação sem resposta.** A régua trata perfil sem resposta de gestação como "com ressalva", não como gestante, por decisão de 09/dez. O `casa.ts` conta perfil incompleto como gestante (regra 9 do CLAUDE.md). No modo melhores, a nota só ordena; o corte do `casa.ts` continua decidindo quem fica de fora.
- **Preço.** O catálogo só tem faixa de preço (`produtos.faixa_preco`), não preço. Todos os 325 produtos ativos têm faixa: 179 na 1, 145 na 2 e 1 na 3. "Do mais barato" só separa a faixa 1 da 2.

### Onda 3: decisão melhor e medição

| Item | Arquivos | Onde | Tamanho | Visual |
|---|---|---|---|---|
| Nota da régua para desempatar os produtos dela (`escolherEntreDela`), depois da estabilidade e da prioridade | `_shared/motor/casa.ts`, régua no pacote do `montar-rotina-com-produtos` (é a mesma base dos modos) | Servidor | M | Não |
| Alinhar o `recomendar-produtos` com o `reacoesDoLote` (reação sem "forte" escrito vale como leve). O repo já tem isso; o ar (v53) não. Simular nas contas com reação antes de publicar | `recomendar-produtos` (republicar do repo), script de simulação | Servidor | P (publicação) + M (simulação) | Não |
| Eventos que faltam: proposta aceita e recusada (Mixpanel no `lote-resultado`; no banco, `aplicar_proposta` sem evento próprio quando ela não tinha rotina), mudança de status Tenho/Quero/Acabou e "Já comprei", toque em recomendado | `app/(scan)/lote-resultado.tsx`, `lib/colecao.ts` (`setColecaoStatus`), `components/product/ProdutoEstanteOverlay.tsx`, `docs/tracking-plan.md` | App (servidor opcional) | P | Não |

## Riscos

- **Builds antigas gravando direto.** Desde a etapa 1, as RPCs que elas chamam passam pela `aplicar_rotina`. Depois disso, subir a versão mínima.
- **"Tenho" com ruído** (há estante com 151 itens). A primeira montagem confirma a estante.
- **Ficha sem INCI.** Regra conservadora: nunca entra como forte.
- **Pisos de concentração e FPS** ainda propostos. Validar com dermatologista antes da etapa 3.
- **Textos novos** dependem do OK do Felipe.

## 1.70 — Plano se adapta ao produto dela

Proposta, nada implementado. Hoje, produto dela com um ativo forte que o plano não tem fica de fora ("Tem [ativo], um ativo forte que não está na sua rotina agora…", `casa.ts`, corte `forte`, só para o que fica na pele). A ideia: quando o ativo for seguro para o perfil dela, o plano passa a incluir esse ativo em vez de recusar o produto.

### O que os dados mostram (consulta só de leitura, 10/dez/2026, lotes prontos dos últimos 30 dias, sem contas de teste)

- 1.115 lotes, 5.712 produtos reconhecidos, 2.293 recusas. O corte `forte` respondeu por 782 delas (34%), em 507 lotes (perto de 45%). A maioria dos lotes é de antes da v43 do `montar-rotina-com-produtos` (09/dez, 21:46 UTC).
- Ativos mais recusados: ácido glicólico 257, retinol + retinal 171, ácido salicílico 105, ácido lático 98, vitamina C 90, ácido mandélico 44.
- Lotes em que o corte `forte` recusou todos os produtos dela: 17 (14 com um produto só).
- Amostra de 30 recusas (10 de glicólico, 10 de retinoide, 7 de salicílico, 3 de outros), cruzando perfil, último scan e passos do lote: 16 seriam seguras se o plano se adaptasse, 4 seriam seguras só trocando ou alternando com o ativo forte que o plano já tem, 9 com ressalva, 1 não. Retinol e retinal foram os mais claros (9 de 10 seguros, quase sempre sem outro ativo forte na rotina). A avaliação é do Claude, não de dermatologista. CONFIRMAR COM FELIPE.

### Travas (as três valem juntas)

1. **Pele sensível, barreira comprometida ou contraindicação no scan** (`barrier_status` diferente de íntegra, `contraindicacoes` com ácido esfoliante ou retinoide, ou pele sensível no perfil): não adapta. No máximo, entra com "2 a 3 vezes por semana", se o Felipe aprovar esse meio-termo.
2. **Outro ativo forte já no plano:** alternar noites ou substituir o passo do plano pelo produto dela. Nunca somar. O limite de 2 fortes e os conflitos da conferência final continuam valendo.
3. **Rótulo não lido** (`leu_rotulo` falso; 13 de 30 na amostra): cautela. Sem a lista, a concentração é desconhecida; adaptar só com frequência baixa, ou pedir a foto do verso.

As regras de antes continuam na frente: gravidez, amamentação e tentante (perfil incompleto conta como gestante), isotretinoína, reações marcadas por ela.

### Enxágue: esfoliante e máscara no corte `forte`

Na amostra, um gel esfoliante e uma máscara de argila foram recusados pelo corte `forte`. Conferido no código e nos dados:

- A lista de categorias que saem com água é `SAI_COM_AGUA` em `supabase/functions/_shared/motor/casa.ts` (`['limpeza', 'limpeza_oleosa']`). Ela vale no corte por produto (`corteDeSeguranca`, "Ativo forte fora do plano") e na conferência final do limite de 2 fortes (`enxague`). O `ficha.ts` tem outra lista, `enxagueDe` (limpeza e máscara), usada na ficha, não nesse corte.
- Esfoliante e máscara não estão em `SAI_COM_AGUA`, mas desde a v43 do `montar-rotina-com-produtos` e a v49 do `recomendar-produtos` (09/dez/2026) eles têm caminho próprio: entram 1 noite por semana numa noite sem ativo forte, e o corte `forte` não vale nesse caminho (`casa.ts`, passo semanal). Os dois casos da amostra são de lotes anteriores a isso.
- Recusas pelo corte `forte` por categoria, antes e depois da v43: esfoliante 34 → 1, máscara 3 → 0. O caso depois é um peeling forte (AHA 30% + BHA 2%) sem rótulo lido, que ficou fora pelo corte `forte` em vez de entrar no passo semanal ou sair com "Sem a lista de ingredientes…". Causa a conferir.
- **Tamanho da correção:** pôr `esfoliante` e `mascara` em `SAI_COM_AGUA` seria errado, porque a categoria esfoliante inclui produtos que ficam na pele (discos, tônicos e esfoliantes líquidos de ácido). O que resta é investigar esse caso único: algumas linhas em `casa.ts`, testes em `estante_test.ts` e publicar `montar-rotina-com-produtos` e `recomendar-produtos` (as duas usam o `casa.ts`). Pequeno, sem migration.
