# Investigação de 8 queixas de suporte (14/dez/2026, só leitura)

**Resumo.** Das 8 queixas, 3 têm bug por trás:
- **Duda** ficou presa na tela da foto do pós-compra, que não tem saída quando a câmera falha.
- **Debora** está com o relógio do iPhone atrasado; todo pedido com login volta 401. O conserto está pronto num branch, fora da 1.70.
- **Isabela** viu a nota mudar porque a "nota estável" não reconhece o mesmo produto com o nome escrito em outra ordem ou com a marca trocada.

As outras 5 são de expectativa e de uso. Nenhuma das 8 tem erro em `erros_app`.

**Fontes.** `users`, `auth.users` (nome do login), `assinaturas_loja`, `loja_eventos`, `apple_pedidos_reembolso`, `product_scans`, `colecao_produtos`, `minha_rotina_passos`, `rotina_lotes`, `erros_app` e Mixpanel (MCP oficial). Horários em Brasília. Sem e-mail, id ou sobrenome neste arquivo; os e-mails ficaram só no chat. Os logs das funções guardam cerca de 7 dias: os scans da Isabela (08/12) já não estão neles. A tabela `suporte_mensagens` está vazia, então as queixas não puderam ser ligadas às contas por ela.

## Quem é quem

| # | Queixa | Conta achada por | Compra | < 7 dias | Certeza |
|---|---|---|---|---|---|
| 1 | Isabela: nota mudou | nome completo no login Google | 05/12 20:48 | não (9 dias) | alta |
| 2 | Debora: scanner não funciona, app às vezes não abre | sintoma: única conta com "Unauthorized" no scan em 14 dias | 12/12 07:45 | sim | alta pelo sintoma (sobrenome não aparece na conta) |
| 3 | Duda: travou no dia da compra | sobrenome no e-mail + reembolso | 12/12 17:26 | sim | alta |
| 4 | Maria Eduarda: difícil de usar | homônimas demais (cerca de 50 pagantes); escolhida pelo comportamento | 14/12 11:32 | sim | baixa |
| 5 | Hingryd: não achou prático | nome e sobrenome no e-mail | 13/12 21:12 | sim | alta |
| 6 | Lilian: só entendeu depois de pagar | única Lilian pagante; nenhuma conta com o sobrenome | 06/12 11:28 | não (8 dias) | baixa a média |
| 7 | Bruna: não entregou o esperado | sobrenome no e-mail | 14/12 15:12 | sim (hoje) | alta |
| 8 | Pista pelo e-mail: idem | nenhum e-mail começa com a pista; a mais próxima é uma Beatriz com o sobrenome no nome do login | 07/12 15:27 | no limite (7 dias) | média |

## Cada usuária

### 1. Isabela: a nota mudou para o mesmo produto

- **Linha do tempo.**
  - 05/12: onboarding completo, compra e conta.
  - 05/12, 21:16: desligou a renovação 28 minutos depois da compra.
  - De 05 a 07/12: pediu reembolso à Apple 6 vezes, antes de escanear qualquer produto. Dois pedidos foram negados; os outros ainda não têm resposta registrada.
  - 08/12, de 00:06 às 00:16: escaneou 19 produtos em 10 minutos.
  - Rotina: 7 passos. Chat: 10 mensagens. Sem check-in.
- **Os dois produtos repetidos:**

  | Produto | 1º scan | 2º scan |
  |---|---|---|
  | Sérum de niacinamida da Essential | 85, "pode usar" (nome: "Serum Niacinamida Boost NH+") | 88, "pode usar", 9 min depois (nome: "NH+ Sérum Niacinamida Boost") |
  | "Tropical Cleanser" | 65, "com ressalva" (marca: Buhra) | 24, "evitaria", 4 min depois (marca: Cura) |

- **Causa.** As notas foram geradas de novo pela IA a cada scan; nenhum dos 19 veio do cache. A "nota estável" só entrou no ar em 09/12 (scan v55), um dia depois.
- **A régua nova resolveria?** Nestes dois casos, não. A chave do cache (`analisar-produto/cache.ts`, `produtoChave`) é marca + nome normalizados, na ordem em que vêm:
  - "serum niacinamida boost nh" e "nh serum niacinamida boost" dão chaves diferentes;
  - Buhra e Cura também.
  Resolveria só se a identificação devolvesse a mesma marca e o mesmo nome, na mesma ordem.
- **Falta:** casar o produto sem depender da ordem das palavras (bug 4, abaixo). A troca de marca é erro de identificação e pede outra solução.

### 2. Debora: o scanner não funciona e às vezes o app não abre

- **Linha do tempo.**
  - 12/12, 07:45: compra.
  - 12/12, 07:48: conta criada pelo login Apple.
  - Onboarding e pós-compra completos (1.68).
  - 12/12, entre 9h e 10h: 8 câmeras de produto abertas e 8 falhas, todas com `{"error":"Unauthorized"}`.
  - 14/12, às 5h: mais 2 falhas iguais.
  - Abriu o "Montar minha rotina" 2 vezes, e nenhum lote chegou ao banco.
  - 14/12, 08:42: desligou a renovação.
  - A rotina tem 7 passos, todos com produtos do catálogo que ela não tem.
- **Causa.** É o caso de 12/12 já registrado em `docs/em-aberto.md` ("scan com Unauthorized para pagante da 1.68"). O relógio do iPhone dela está cerca de 2 h atrasado, então o token vence no servidor antes de vencer no app, e o app não renova.
  - "O app não abre": na 1.68, quando a leitura da sessão ou da assinatura falhava, a tela ficava em branco (`docs/fluxos-do-app.md`, guard). A 401 dela explica isso.
- **Já foi corrigido?** Em parte.
  - A 1.70 troca a tela em branco por "Não deu para abrir esta tela / Tentar de novo", mas o pedido continua voltando 401.
  - A renovação da sessão no 401 está pronta no branch `renovar-sessao-401` (commit "401 com usuária logada: renova a sessão uma vez e repete o pedido"). Ele não está na 1.69 nem na 1.70.
  - O contorno para ela continua: ligar "Ajustar Automaticamente" em Data e Hora e reabrir o app.

### 3. Duda: o app travou no dia da compra

- **Linha do tempo (12/12, 1.68), no primeiro aparelho, sem conta:**
  - onboarding completo, scan do rosto, paywall e compra às 17:26;
  - pós-compra até "Rotina pronta" e depois "Registre o seu antes" (`pc-foto`);
  - o `boas_vindas_foto`, que sai ao passar dessa tela, nunca disparou;
  - abriu o app 7 vezes em uma hora (3 do zero); a cada reabertura, o app a levou de volta ao pós-compra (`pos_compra_retomado` em `/pc-foto` e `/pc-rotina-pronta`).
- **Depois, numa instalação nova (`first_open` de novo):**
  - tocou em "Já tem conta?" e entrou com Google às 17:48, numa conta nova, sem scan, sem perfil e sem rotina;
  - foi direto para Home, Rotina, Produtos e Perfil, com a conta vazia;
  - às 17:49 desligou a renovação; em 14/12 a Apple concedeu o reembolso.
- **Causa provável (app).** `app/(onboarding)/pc-foto.tsx` não tem botão de pular. Se `takePictureAsync` der erro (câmera ainda não pronta ou ocupada), o `catch` só libera o botão: tocar de novo falha igual, e ela fica presa. Reabrir o app a devolve à mesma tela. O código está igual na 1.70.
  - Quanto acontece: desde 02/12, cerca de 1% a 3% de quem chega em `pc-foto` não passa dela (1.69: 304 chegaram, 295 seguiram).
  - Não está provado que foi a câmera, porque o erro não é registrado (só um `console.warn`).
- **O segundo problema é a conta vazia depois da reinstalação.** O scan e o onboarding dela ficaram no primeiro aparelho, e a conta nova entrou no app sem nada. A 1.70 pede o perfil que falta ("Completar perfil"), mas não refaz o scan do rosto nem monta a rotina.
- **Falta:** bugs 1 e 3, abaixo.

### 4. Maria Eduarda: acha o app difícil de usar (certeza baixa)

- Cerca de 50 contas pagantes com esse nome. A mais provável pelo comportamento comprou hoje (14/12, 1.69):
  - começou o onboarding 7 vezes e viu 89 passos (o normal é cerca de 31);
  - fez 4 scans de rosto e abriu o paywall 12 vezes antes de pagar;
  - abriu o app 14 vezes.
  Depois da compra fez tudo: lote com 2 produtos, rotina aplicada, um skincare. Desligou a renovação 13 minutos depois da compra.
- A outra candidata (13/12) fez o caminho normal e desligou a renovação 29 minutos depois.
- **Causa provável (UX).** O onboarding recomeçou do início várias vezes. Não confirmei se ela fechou o app ou se voltou de propósito. Sem erro registrado.
- **Falta:** confirmar com ela qual é a conta antes de tirar conclusão.

### 5. Hingryd: não achou o app prático

- **Linha do tempo (13 a 14/12, 1.69).**
  - Onboarding, compra às 21:12 e cadastro.
  - Montou a rotina com fotos: lote pronto e aplicado, 3 produtos dela + 7 do catálogo, 11 passos.
  - Escaneou 2 produtos, usou o SOS espinha e fez uma sessão de skincare.
  - Desligou a renovação 6 minutos depois da compra, antes de usar, e pediu reembolso à Apple 2 vezes (sem resposta ainda).
- **Causa.** Sem bug; tudo funcionou. É percepção: o primeiro dia tem muitas telas (cerca de 30 do onboarding + 12 do pós-compra) antes de chegar à rotina.
- **Falta:** nada técnico.

### 6. Lilian: só entendeu o app depois de pagar (certeza baixa a média)

- **Linha do tempo (06/12 em diante, 1.67).**
  - Fez o onboarding duas vezes: entrou numa conta sem onboarding (`login_sem_onboarding`) e refez (`onboarding_refeito_concluido`).
  - Compra às 11:28, lote de produtos pronto, 7 passos com produtos.
  - Usa o app: 21 aberturas, 7 skincares, 4 cartas raspadas.
  - **Continua assinante.**
  - Dois produtos dela ficaram fora da rotina, com motivo mostrado (ácido mandélico; esfoliante sem passo).
- **Causa.** Sem bug. A queixa casa com o fluxo: o valor (rotina com os produtos dela) só aparece depois da compra.
- **Falta:** nada técnico.

### 7. Bruna: o app não entregou o que ela esperava

- **Linha do tempo (14/12, 1.69, hoje).**
  - Onboarding completo, compra às 15:12, pós-compra inteiro e cadastro às 15:15.
  - Desligou a renovação às 15:16, um minuto depois do cadastro. Abriu Home, Rotina e Produtos uma vez cada.
  - Não mandou fotos dos produtos dela (`aviso_sem_fotos_visto` 2 vezes).
  - A rotina saiu com 8 passos, todos com produtos do catálogo marcados "quero comprar".
  - Perfil: tentante, então os produtos contraindicados ficam de fora, como deve ser.
- **Causa.** Sem bug. Quem pula a foto dos produtos recebe uma rotina feita só de produtos para comprar. Para quem esperava "o app me diz o que fazer com o que eu tenho", parece uma vitrine.
- **Falta:** decisão de produto (item 5 da lista abaixo).

### 8. Pista pelo e-mail: idem (certeza média)

- **Linha do tempo (07/12, 1.67).**
  - Fez o onboarding duas vezes (62 passos), compra às 15:27, pós-compra, logout e login de novo.
  - Tocou 13 vezes em "Agora não" na pergunta da assinatura.
  - Desligou a renovação 5 minutos depois da compra.
  - Escaneou 7 produtos dela; 3 entraram na rotina.
  - Abriu a 1.69 depois, 2 vezes.
- **Causas.**
  - O "Agora não" sem saída era um bug da 1.67, consertado na 1.68 (`docs/em-aberto.md`).
  - 3 dos produtos dela ficaram fora porque ela declarou isotretinoína ("Tem ácido glicólico. Enquanto você toma isotretinoína, só cuidados suaves entram."). Isso é correto e não deve mudar.
- **Falta:** nada técnico. Ela precisa saber que é questão de segurança enquanto usa o remédio.

## Bugs encontrados, por prioridade

1. **`pc-foto` sem saída quando a câmera falha.** App, 1.68 a 1.70; caso da Duda; 1% a 3% de quem chega na tela. **Proposta:**
   - mostrar "Pular por agora" (seguir sem foto, como já acontece sem permissão) depois do primeiro erro ou após alguns segundos;
   - só liberar o disparo com a câmera pronta (`onCameraReady`) e pôr um tempo máximo no `takePictureAsync`;
   - mandar o erro para `erros_app` em vez de só `console.warn`.
2. **401 com relógio atrasado.** App; caso da Debora. **Proposta:** juntar o branch `renovar-sessao-401` na próxima build. Já está pronto.
3. **Conta paga entra no app vazia depois de reinstalar ou trocar de aparelho.** App; caso da Duda. A compra é reconhecida, mas o scan e o onboarding ficaram no outro aparelho. **Proposta:** a conta paga sem scan de rosto, depois do "Completar perfil" da 1.70, vai para o scan e para a criação da rotina, como o `compra_sem_scan` já faz no fluxo de compra.
4. **Nota estável não reconhece o mesmo produto escrito de outro jeito.** Servidor, `analisar-produto/cache.ts`; caso da Isabela. **Proposta:**
   - montar a chave com as palavras em ordem fixa e com os sinônimos que `_shared/ingredientes.ts` (`chaveProduto`) já usa;
   - marca diferente com o mesmo nome continua sendo produto diferente; resolver isso exige melhorar a identificação, não o cache.
5. **Rotina só com produtos "quero comprar" quando ela pula a foto dos produtos.** Produto e UX; casos de Bruna e Debora. **Proposta (decisão do Felipe):** dizer na "Rotina pronta" que a rotina é sugestão e que dá para pôr os produtos dela, com um botão direto para a foto da estante.
6. **Onboarding recomeçando várias vezes.** Investigar; possível caso da Maria Eduarda (7 inícios). Precisa de mais casos antes de virar bug.

Já resolvidos e sem ação: "Agora não" sem saída (1.68) e tela em branco quando o portão falha (1.70).
