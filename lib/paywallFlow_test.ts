// Testes das decisões do paywall do onboarding (Deno): deno test --no-lock lib/paywallFlow_test.ts
// Simula os callbacks do Superwall (onDismiss com declined/purchased/restored/sem resultado,
// transactionAbandon, paywall que não aparece) sobre as funções REAIS de lib/paywallFlow.ts.
// `novaTela` repete a ligação de `(onboarding)/paywall-soft.tsx`: o que a tela faz com cada
// decisão (apresentar, pós-compra, cadastro). Mudou a ligação lá, mude aqui.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  INICIO_DO_POS_COMPRA,
  PAYWALL_CONVIDADA_IDENTIFIER,
  PAYWALL_OG_149_IDENTIFIER,
  PAYWALL_CONVIDADA_IDENTIFIER_ANDROID,
  PAYWALL_OG_149_IDENTIFIER_ANDROID,
  _zerarEstadoParaTestes,
  armSuppressReapresentar,
  consumeSuppressReapresentar,
  decidirAbandonoDaCompra,
  decidirAoFechar,
  decidirPaywallNaoApareceu,
  downsellPlacementPara,
  ehDownsell,
  falhasAoApresentar,
  falhouAoCarregar,
  MAX_FALHAS_SEGUIDAS,
  placementDeReferencia,
  registrarFalha,
  requestDownsell,
  subscribeDownsellRequest,
} from './paywallFlow.ts';
import { aberturaDoCadastro, transferirNoCadastro } from './regraCompra.ts';
import { planoDoProduto } from './planoDoProduto.ts';

// Identifiers dos paywalls (PaywallInfo.identifier). Os do Paywall OG e dos downsells só
// precisam ser diferentes dos dois mapeados para o 149.
const NOVO_CONVIDADA = PAYWALL_CONVIDADA_IDENTIFIER;
const OG_149 = PAYWALL_OG_149_IDENTIFIER;
const PAYWALL_OG = 'teste-anual-12990-paywall-og';
const DOWNSELL_149 = 'downsell-149-roleta';
const DOWNSELL_ANTIGO = 'downsell-antigo';

type Destino = null | 'pos_compra' | 'cadastro_convidada';

function novaTela(convidada: boolean) {
  _zerarEstadoParaTestes();
  const t = {
    pedidos: [] as string[],
    destino: null as Destino,
    compra: null as null | 'purchased' | 'restored',
    /** Tela aberta depois da compra confirmada sem conta (`confirmarESeguir`). */
    telaPosCompra: null as string | null,
    idasAoCadastro: 0,
    downsellDaConvidada: null as string | null,
    /** `falhasRef`, `falhouAoCarregarRef`, `semPaywall` e `ultimoPlacement` da tela. */
    falhas: 0,
    falhouCarregar: false,
    semPaywall: false,
    ultimo: null as string | null,
  };
  const base = () => placementDeReferencia({ convidada, downsellDaConvidada: t.downsellDaConvidada });
  // `present()`: marca o downsell da convidada antes de pedir.
  const present = (placement: string) => {
    if (convidada && ehDownsell(placement)) t.downsellDaConvidada = placement;
    t.ultimo = placement;
    t.pedidos.push(placement);
  };
  const irAoCadastro = () => {
    if (t.destino === 'cadastro_convidada') return; // `foiAoCadastro`: uma vez só
    t.destino = 'cadastro_convidada';
    t.idasAoCadastro++;
  };
  subscribeDownsellRequest(present);
  const tela = {
    t,
    abrir: () => present(base()),
    /** onDismiss do Superwall. */
    fechar(resultado: string | null, paywallVisto: string | null, closeReason: string | null = null) {
      t.falhouCarregar = falhouAoCarregar(closeReason);
      const a = decidirAoFechar({ resultado, closeReason, paywallVisto, convidada, convidadaViuDownsell: t.downsellDaConvidada !== null });
      if (a.tipo !== 'nao_apareceu') t.falhas = 0;
      if (a.tipo === 'nao_apareceu') tela.naoApareceu(t.ultimo ?? base());
      else if (a.tipo === 'pos_compra') { t.destino = 'pos_compra'; t.compra = a.compra; t.telaPosCompra = INICIO_DO_POS_COMPRA; }
      else if (a.tipo === 'cadastro_convidada') irAoCadastro();
      else if (a.tipo === 'apresentar') present(a.placement);
      return a;
    },
    /** transactionAbandon: decide, `dismiss()` (que gera um onDismiss sem resultado) e pede. */
    abandonar(paywallVisto: string) {
      const p = decidirAbandonoDaCompra(paywallVisto);
      if (p === null) return null;
      const aoFechar = tela.fechar(null, paywallVisto);
      assertEquals(aoFechar.tipo, 'ignorar', 'o dismiss() do abandono não pode navegar');
      requestDownsell(p);
      return p;
    },
    /** onSkip / onError / register que lança. */
    naoApareceu(placement: string = base()): 'cadastro_convidada' | 'tentar_de_novo' | 'parado' {
      const d = decidirPaywallNaoApareceu({ convidada, convidadaViuDownsell: t.downsellDaConvidada !== null });
      if (d === 'cadastro_convidada') { irAoCadastro(); return d; }
      const f = registrarFalha(t.falhas);
      t.falhas = f.falhas;
      if (f.parar) { t.semPaywall = true; return 'parado'; }
      // 1.67 (3): o paywall de referência, para todas (nunca o downsell).
      present(placement);
      return d;
    },
    /** onPresent do Superwall. */
    apresentou() {
      t.falhas = falhasAoApresentar(t.falhas, t.falhouCarregar);
      t.semPaywall = false;
    },
    /** Botão "Tentar de novo". */
    tentarDeNovo() {
      t.falhas = 0;
      t.falhouCarregar = false;
      t.semPaywall = false;
      present(base());
    },
  };
  return tela;
}

const vezesDownsell = (pedidos: string[]) => pedidos.filter(ehDownsell).length;

// ── A) Convidada recusa tudo ────────────────────────────────────────────────
Deno.test('A) convidada recusa tudo: paywall_convidada → paywall_downsell_149 → cadastro; downsell 1 vez', () => {
  const tela = novaTela(true);
  tela.abrir();
  assertEquals(tela.t.pedidos, ['paywall_convidada']);
  tela.fechar('declined', NOVO_CONVIDADA);
  assertEquals(tela.t.pedidos, ['paywall_convidada', 'paywall_downsell_149']);
  assertEquals(tela.t.destino, null, 'com o downsell aberto, ainda não vai ao cadastro');
  tela.fechar('declined', DOWNSELL_149);
  assertEquals(tela.t.destino, 'cadastro_convidada');
  assertEquals(tela.t.idasAoCadastro, 1);
  assertEquals(vezesDownsell(tela.t.pedidos), 1);
  assertEquals(tela.t.pedidos.filter((p) => p === 'paywall_convidada').length, 1);
});

// ── B) Cancelar a folha da Apple no paywall_convidada ────────────────────────
Deno.test('B) convidada cancela a folha da Apple no paywall_convidada → paywall_downsell_149', () => {
  const tela = novaTela(true);
  tela.abrir();
  assertEquals(tela.abandonar(NOVO_CONVIDADA), 'paywall_downsell_149');
  assertEquals(tela.t.pedidos, ['paywall_convidada', 'paywall_downsell_149']);
  assertEquals(tela.t.destino, null);
  // Cancela a Apple DE NOVO, dentro do downsell: nada muda (segue no downsell aberto).
  assertEquals(tela.abandonar(DOWNSELL_149), null);
  assertEquals(vezesDownsell(tela.t.pedidos), 1);
  // Fecha o downsell → cadastro de convidada.
  tela.fechar('declined', DOWNSELL_149);
  assertEquals(tela.t.destino, 'cadastro_convidada');
});

// ── C) Compra no paywall_convidada ───────────────────────────────────────────
Deno.test('C) convidada compra no paywall_convidada → pós-compra, sem downsell', () => {
  const tela = novaTela(true);
  tela.abrir();
  const a = tela.fechar('purchased', NOVO_CONVIDADA);
  assertEquals(a, { tipo: 'pos_compra', compra: 'purchased' });
  assertEquals(tela.t.pedidos, ['paywall_convidada']);
  assertEquals(vezesDownsell(tela.t.pedidos), 0);
  // O cadastro abre como quem pagou e liga a compra à conta nova.
  assertEquals(aberturaDoCadastro('compra', true), 'pagou');
  assertEquals(transferirNoCadastro('compra'), 'compra');
});

// ── D) Compra no downsell ────────────────────────────────────────────────────
Deno.test('D) convidada compra no downsell → pós-compra; cadastro abre como "pagou" (entra no grupo como assinante)', () => {
  const tela = novaTela(true);
  tela.abrir();
  tela.fechar('declined', NOVO_CONVIDADA);
  const a = tela.fechar('purchased', DOWNSELL_149);
  assertEquals(a, { tipo: 'pos_compra', compra: 'purchased' });
  assertEquals(tela.t.destino, 'pos_compra');
  assertEquals(tela.t.idasAoCadastro, 0, 'não vai ao cadastro de convidada');
  // No cadastro: o sinal de compra vence o convite (abre "pagou", não "convidada"); depois da
  // conta, `entrarNoGrupoGuardado()` usa o mesmo código e o banco grava `tipo = 'assinante'`
  // (`entrar_grupo_codigo` → `assinante()`, que não olha o produto).
  assertEquals(aberturaDoCadastro('compra', true), 'pagou');
  assertEquals(aberturaDoCadastro(null, true), 'convidada');
});

// ── E) Fechar o downsell arrastando / sem resultado ──────────────────────────
Deno.test('E) convidada fecha o downsell arrastando / sem resultado → cadastro, nunca reabre paywall_convidada', () => {
  for (const resultado of [null, 'declined', 'qualquer_outro']) {
    const tela = novaTela(true);
    tela.abrir();
    tela.fechar('declined', NOVO_CONVIDADA);
    const a = tela.fechar(resultado, DOWNSELL_149);
    assertEquals(a, { tipo: 'cadastro_convidada', etapa: 'downsell' }, `resultado ${resultado}`);
    assertEquals(tela.t.pedidos, ['paywall_convidada', 'paywall_downsell_149']);
  }
  // Fechar o PAYWALL DA CONVIDADA sem resultado (arrastar) também abre o downsell.
  const tela = novaTela(true);
  tela.abrir();
  tela.fechar(null, NOVO_CONVIDADA);
  assertEquals(tela.t.pedidos, ['paywall_convidada', 'paywall_downsell_149']);
  // Depois do downsell, a base da tela ("Tentar de novo", volta do cupom, compra sem
  // confirmação) é o downsell, não o paywall_convidada.
  assertEquals(placementDeReferencia({ convidada: true, downsellDaConvidada: 'paywall_downsell_149' }), 'paywall_downsell_149');
});

// ── F) Downsell não aparece ──────────────────────────────────────────────────
Deno.test('F) downsell não aparece (erro / sem público) → cadastro, sem ciclo', () => {
  const tela = novaTela(true);
  tela.abrir();
  tela.fechar('declined', NOVO_CONVIDADA);
  assertEquals(tela.naoApareceu(), 'cadastro_convidada');
  assertEquals(tela.t.destino, 'cadastro_convidada');
  // Um segundo callback (onSkip e onError juntos) não empilha o cadastro nem pede paywall.
  tela.naoApareceu();
  assertEquals(tela.t.idasAoCadastro, 1);
  assertEquals(tela.t.pedidos, ['paywall_convidada', 'paywall_downsell_149']);
  // Pelo caminho da Apple também.
  const t2 = novaTela(true);
  t2.abrir();
  t2.abandonar(NOVO_CONVIDADA);
  assertEquals(t2.naoApareceu(), 'cadastro_convidada');
  // O paywall_convidada que não aparece (antes do downsell) continua no "pede de novo".
  const t3 = novaTela(true);
  t3.abrir();
  assertEquals(t3.naoApareceu(), 'tentar_de_novo');
  assertEquals(t3.t.pedidos, ['paywall_convidada', 'paywall_convidada']);
});

// ── G) Usuária normal: igual a antes ─────────────────────────────────────────
// A regra antiga de `downsellPlacementPara`, para comparar.
const downsellAntes = (id?: string | null) => (id === OG_149 ? 'paywall_downsell_149' : 'paywall_downsell');

Deno.test('G) usuária normal: OG 149 → paywall_downsell_149; Paywall OG → paywall_downsell; depois, paywall_onboarding', () => {
  const og149 = novaTela(false);
  og149.abrir();
  assertEquals(og149.t.pedidos, ['paywall_onboarding']);
  og149.fechar('declined', OG_149);
  assertEquals(og149.t.pedidos.at(-1), 'paywall_downsell_149');
  og149.fechar('declined', DOWNSELL_149);
  assertEquals(og149.t.pedidos.at(-1), 'paywall_onboarding');
  og149.fechar(null, OG_149);
  assertEquals(og149.t.pedidos.at(-1), 'paywall_onboarding');
  assertEquals(og149.t.destino, null, 'nunca vai ao cadastro sem pagar');

  const og = novaTela(false);
  og.abrir();
  og.fechar('declined', PAYWALL_OG);
  assertEquals(og.t.pedidos, ['paywall_onboarding', 'paywall_downsell', ]);
  og.fechar('declined', DOWNSELL_ANTIGO);
  assertEquals(og.t.pedidos.at(-1), 'paywall_onboarding');

  // Folha da Apple: mesmo resultado de antes.
  const apple = novaTela(false);
  apple.abrir();
  assertEquals(apple.abandonar(OG_149), 'paywall_downsell_149');
  assertEquals(apple.abandonar(DOWNSELL_149), null);
  const apple2 = novaTela(false);
  apple2.abrir();
  assertEquals(apple2.abandonar(PAYWALL_OG), 'paywall_downsell');

  // Paywall que não aparece: "pede de novo" o MESMO paywall (nunca cadastro, nunca downsell).
  const skip = novaTela(false);
  skip.abrir();
  assertEquals(skip.naoApareceu(), 'tentar_de_novo');
  assertEquals(skip.t.pedidos, ['paywall_onboarding', 'paywall_onboarding']);
});

Deno.test('1.67 (3): "não apareceu" não gasta o downsell — o 1º X de verdade ainda leva ao downsell certo', () => {
  const tela = novaTela(false);
  tela.abrir();
  tela.naoApareceu(); // onSkip
  tela.naoApareceu(); // onError
  assertEquals(tela.t.pedidos, ['paywall_onboarding', 'paywall_onboarding', 'paywall_onboarding']);
  assertEquals(vezesDownsell(tela.t.pedidos), 0, 'nenhum downsell pedido por paywall que não apareceu');
  tela.fechar('declined', OG_149);
  assertEquals(tela.t.pedidos.at(-1), 'paywall_downsell_149', 'braço OG 149: o downsell 149, não o antigo');
  assertEquals(tela.t.destino, null);
});

Deno.test('G) o mapa de downsell só mudou para o Novo Convidada', () => {
  for (const id of [OG_149, PAYWALL_OG, DOWNSELL_149, DOWNSELL_ANTIGO, '', null, undefined, 'example-paywall-outro']) {
    assertEquals(downsellPlacementPara(id), downsellAntes(id), `identifier ${id}`);
  }
  assertEquals(downsellPlacementPara(NOVO_CONVIDADA), 'paywall_downsell_149');
  assertEquals(downsellAntes(NOVO_CONVIDADA), 'paywall_downsell');
});

Deno.test('G2) Android sem identifier preenchido: sai de um paywall desconhecido para um downsell, nunca sem paywall', () => {
  // Até as cópias do Android existirem no Superwall, os identifiers do Android ficam vazios.
  assertEquals(PAYWALL_OG_149_IDENTIFIER_ANDROID, null);
  assertEquals(PAYWALL_CONVIDADA_IDENTIFIER_ANDROID, null);
  const tela = novaTela(false);
  tela.abrir();
  tela.fechar('declined', 'paywall-og-149-android-ainda-sem-identifier');
  assertEquals(tela.t.pedidos.at(-1), 'paywall_downsell', 'cai no downsell de sempre');
  assertEquals(tela.t.destino, null, 'sem acesso');
  tela.fechar('declined', 'downsell-android');
  assertEquals(tela.t.pedidos.at(-1), 'paywall_onboarding', 'depois do downsell, o paywall de novo');
  assertEquals(tela.t.destino, null, 'sem acesso');
  // Os do iPhone continuam no downsell 149.
  assertEquals(downsellPlacementPara(OG_149), 'paywall_downsell_149');
  assertEquals(downsellPlacementPara(NOVO_CONVIDADA), 'paywall_downsell_149');
});

// ── H) Restaurar ─────────────────────────────────────────────────────────────
Deno.test('H) convidada restaura (no paywall_convidada ou no downsell) → pós-compra, sem downsell', () => {
  const tela = novaTela(true);
  tela.abrir();
  assertEquals(tela.fechar('restored', NOVO_CONVIDADA), { tipo: 'pos_compra', compra: 'restored' });
  assertEquals(vezesDownsell(tela.t.pedidos), 0);
  const t2 = novaTela(true);
  t2.abrir();
  t2.fechar('declined', NOVO_CONVIDADA);
  assertEquals(t2.fechar('restored', DOWNSELL_149), { tipo: 'pos_compra', compra: 'restored' });
  assertEquals(t2.t.idasAoCadastro, 0);
  assertEquals(aberturaDoCadastro('restaurar', true), 'pagou');
});

// ── Extras ───────────────────────────────────────────────────────────────────
Deno.test('supressão consumida pelo dismiss() do abandono: o purchased seguinte é pós-compra', () => {
  const tela = novaTela(true);
  tela.abrir();
  tela.abandonar(NOVO_CONVIDADA); // arma e consome a supressão
  // Sem supressão pendente, um purchased volta a ser pós-compra.
  assertEquals(tela.fechar('purchased', DOWNSELL_149).tipo, 'pos_compra');
});

Deno.test('1.67 (3): supressão armada SEM onDismiss (dismiss falhou) não engole a compra', () => {
  for (const compra of ['purchased', 'restored'] as const) {
    for (const convidada of [false, true]) {
      const tela = novaTela(convidada);
      tela.abrir();
      armSuppressReapresentar(); // cupom ou folha da Apple; o dismiss() falha e não vem onDismiss
      assertEquals(tela.fechar(compra, OG_149), { tipo: 'pos_compra', compra }, `${compra}, convidada=${convidada}`);
      assertEquals(tela.t.telaPosCompra, INICIO_DO_POS_COMPRA);
      // A supressão foi descartada: o próximo fechamento dela NÃO é ignorado.
      assertEquals(consumeSuppressReapresentar(), false, 'supressão não pode ficar armada depois da compra');
    }
  }
});

Deno.test('supressão armada continua ignorando o fechamento sem compra (cupom)', () => {
  const tela = novaTela(false);
  tela.abrir();
  armSuppressReapresentar();
  assertEquals(tela.fechar('declined', OG_149), { tipo: 'ignorar' });
  assertEquals(tela.t.pedidos, ['paywall_onboarding'], 'não reapresenta nem gasta o downsell');
  assertEquals(tela.fechar('declined', OG_149).tipo, 'apresentar', 'uso único');
});

Deno.test('convidada com o downsell já usado na sessão (por outro caminho): como antes do downsell', () => {
  const tela = novaTela(true);
  // Outro caminho já gastou o flag (ex.: abandono num paywall anterior da sessão).
  assert(decidirAbandonoDaCompra(PAYWALL_OG) !== null);
  decidirAoFechar({ resultado: null, convidada: true, convidadaViuDownsell: false }); // consome a supressão
  tela.abrir();
  assertEquals(tela.fechar('declined', NOVO_CONVIDADA), { tipo: 'cadastro_convidada', etapa: 'paywall' });
  assertEquals(vezesDownsell(tela.t.pedidos), 0);
});

// ── Bug da 1.67 (1): Apple ID com assinatura ativa ───────────────────────────
// TestFlight, 28/nov 23:42 BRT: o Superwall viu `pro` ativo (compra sandbox antiga do Apple ID)
// e respondeu `no_rule_match` ao `paywall_downsell_149` (audiência `activeEntitlements == 0`).
Deno.test('bug 1.67 (1): downsell sem público (Apple ID com assinatura) → cadastro, sem ciclo nem paywall_convidada', () => {
  const tela = novaTela(true);
  tela.abrir();
  assertEquals(tela.abandonar(NOVO_CONVIDADA), 'paywall_downsell_149'); // ela cancelou a folha da Apple
  assertEquals(tela.naoApareceu(), 'cadastro_convidada'); // onSkip(NoAudienceMatch)
  assertEquals(tela.t.idasAoCadastro, 1);
  assertEquals(tela.t.pedidos, ['paywall_convidada', 'paywall_downsell_149']);
});

// ── Parte 2: pós-compra da convidada que paga ────────────────────────────────
Deno.test('P2-a) convidada compra no paywall_convidada → mesmo pós-compra (pc-boas-vindas) da usuária normal', () => {
  const conv = novaTela(true);
  conv.abrir();
  conv.fechar('purchased', NOVO_CONVIDADA);
  const normal = novaTela(false);
  normal.abrir();
  normal.fechar('purchased', OG_149);
  assertEquals(conv.t.telaPosCompra, '/(onboarding)/pc-boas-vindas');
  assertEquals(conv.t.telaPosCompra, normal.t.telaPosCompra);
  assertEquals(conv.t.idasAoCadastro, 0, 'não pula para o cadastro de convidada');
});

Deno.test('P2-b) convidada compra no downsell (roleta ou presente) → mesmo pós-compra; pelo X e pela folha da Apple', () => {
  for (const caminho of ['x', 'apple'] as const) {
    const tela = novaTela(true);
    tela.abrir();
    if (caminho === 'x') tela.fechar('declined', NOVO_CONVIDADA);
    else tela.abandonar(NOVO_CONVIDADA);
    assertEquals(tela.t.pedidos.at(-1), 'paywall_downsell_149');
    assertEquals(tela.fechar('purchased', DOWNSELL_149), { tipo: 'pos_compra', compra: 'purchased' }, caminho);
    assertEquals(tela.t.telaPosCompra, '/(onboarding)/pc-boas-vindas', caminho);
    assertEquals(tela.t.idasAoCadastro, 0, caminho);
  }
});

Deno.test('P2-c) "Você entrou": plano certo para anual.149, mensal.v2, com.niksai.anual129 e anual.99', () => {
  assertEquals(planoDoProduto('br.com.niksai.app.anual.149'), 'anual');
  assertEquals(planoDoProduto('br.com.niksai.app.mensal.v2'), 'mensal');
  assertEquals(planoDoProduto('com.niksai.anual129'), 'anual');
  assertEquals(planoDoProduto('br.com.niksai.app.anual.99'), 'anual');
  // Os outros do app continuam iguais.
  assertEquals(planoDoProduto('br.com.niksai.app.mensal.39'), 'mensal');
  assertEquals(planoDoProduto('br.com.niksai.app.anual.promo10'), 'anual');
  assertEquals(planoDoProduto('br.com.niksai.app.anual.notrial'), 'anual');
  assertEquals(planoDoProduto('br.com.niksai.app.mensal.notrial'), 'mensal');
  // Sem dado ou id desconhecido: nunca um plano chutado.
  assertEquals(planoDoProduto(undefined), null);
  assertEquals(planoDoProduto(''), null);
  assertEquals(planoDoProduto('br.com.niksai.app.semanal.10'), null);
});

Deno.test('P2-d) convidada que pagou: cadastro abre como "pagou" e manda a compra ao servidor antes de entrar no grupo', () => {
  // O sinal de compra vence o convite (paywall ou downsell); a compra vai junto (`enviarComprovantes`)
  // e só então `entrarNoGrupoGuardado()` → `entrar_grupo` → `tipo_de_entrada` = 'assinante'.
  for (const sinal of ['compra', 'restaurar'] as const) {
    assertEquals(aberturaDoCadastro(sinal, true), 'pagou');
    assertEquals(transferirNoCadastro(sinal), sinal);
  }
  // Quem não pagou: cadastro de convidada, sem transferir nada.
  assertEquals(aberturaDoCadastro(null, true), 'convidada');
  assertEquals(transferirNoCadastro(null), undefined);
});

// ── Página do paywall que não carrega (`webViewFailedToLoad`, varredura 01/dez/2026) ──
// Antes: o fechamento por falha de carregamento era um "X", o paywall reabria na hora e o
// `onPresent` zerava as falhas — 17 usuárias em loop (até 643 reaberturas), nenhuma compra.
Deno.test('webViewFailedToLoad: 3 seguidas → "Tentar de novo", sem loop e sem gastar o downsell', () => {
  const tela = novaTela(false);
  tela.abrir();
  for (let i = 1; i <= 10; i++) {
    if (tela.t.semPaywall) break;
    tela.apresentou(); // onPresent vem ANTES da falha de carregamento
    const a = tela.fechar(null, OG_149, 'webViewFailedToLoad');
    assertEquals(a, { tipo: 'nao_apareceu' });
  }
  assertEquals(tela.t.semPaywall, true, 'mostra "Não conseguimos carregar agora"');
  assertEquals(tela.t.falhas, MAX_FALHAS_SEGUIDAS);
  // abertura + 2 novas tentativas; a 3ª falha para (antes: pedia sem fim)
  assertEquals(tela.t.pedidos, ['paywall_onboarding', 'paywall_onboarding', 'paywall_onboarding']);
  assertEquals(vezesDownsell(tela.t.pedidos), 0, 'não carregar não é recusa: o downsell fica guardado');
  // "Tentar de novo": zera e pede de novo; carregou e ela fechou no X → downsell, como sempre.
  tela.tentarDeNovo();
  assertEquals(tela.t.semPaywall, false);
  tela.apresentou();
  assertEquals(tela.fechar('declined', OG_149, 'manualClose'), { tipo: 'apresentar', placement: 'paywall_downsell_149' });
  assertEquals(tela.t.falhas, 0);
});

Deno.test('webViewFailedToLoad: carregar no meio zera a sequência; a falha refaz o placement que falhou', () => {
  const tela = novaTela(false);
  tela.abrir();
  tela.apresentou();
  tela.fechar(null, OG_149, 'webViewFailedToLoad');
  tela.apresentou();
  tela.fechar(null, OG_149, 'webViewFailedToLoad');
  assertEquals(tela.t.falhas, 2);
  // Abriu e carregou: ela fecha no X → downsell. A sequência de falhas recomeça.
  tela.apresentou();
  tela.fechar('declined', OG_149, 'manualClose');
  assertEquals(tela.t.falhas, 0);
  // O downsell não carrega: pede o MESMO downsell de novo (não volta ao paywall normal).
  tela.apresentou();
  tela.fechar(null, DOWNSELL_149, 'webViewFailedToLoad');
  assertEquals(tela.t.pedidos.at(-1), 'paywall_downsell_149');
  assertEquals(tela.t.semPaywall, false);
});

Deno.test('webViewFailedToLoad: compra e convidada', () => {
  // Compra vence qualquer closeReason.
  const t1 = novaTela(false);
  t1.abrir();
  assertEquals(t1.fechar('purchased', OG_149, 'webViewFailedToLoad'), { tipo: 'pos_compra', compra: 'purchased' });
  // Convidada cujo downsell não carrega: cadastro de convidada (como o downsell que não aparece).
  const t2 = novaTela(true);
  t2.abrir();
  t2.fechar('declined', NOVO_CONVIDADA);
  t2.apresentou();
  t2.fechar(null, DOWNSELL_149, 'webViewFailedToLoad');
  assertEquals(t2.t.destino, 'cadastro_convidada');
  // Convidada cujo paywall_convidada não carrega: tenta de novo o paywall dela, nunca o downsell.
  const t3 = novaTela(true);
  t3.abrir();
  t3.apresentou();
  t3.fechar(null, NOVO_CONVIDADA, 'webViewFailedToLoad');
  assertEquals(t3.t.pedidos, ['paywall_convidada', 'paywall_convidada']);
  // Supressão esquecida (dismiss do cupom que falhou em silêncio) não engole a falha.
  const t4 = novaTela(false);
  t4.abrir();
  armSuppressReapresentar();
  assertEquals(t4.fechar(null, OG_149, 'webViewFailedToLoad'), { tipo: 'nao_apareceu' });
  assertEquals(consumeSuppressReapresentar(), false);
});

Deno.test('contador de falhas (puro)', () => {
  assertEquals(registrarFalha(0), { falhas: 1, parar: false });
  assertEquals(registrarFalha(2), { falhas: 3, parar: true });
  assertEquals(falhasAoApresentar(2, true), 2);
  assertEquals(falhasAoApresentar(2, false), 0);
  assertEquals(falhouAoCarregar('webViewFailedToLoad'), true);
  assertEquals(falhouAoCarregar('manualClose'), false);
  assertEquals(falhouAoCarregar(null), false);
});
