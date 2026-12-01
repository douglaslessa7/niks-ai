// Testes do crédito das boas-vindas (Deno):
//   deno test --no-lock --no-config lib/creditoBoasVindas_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import {
  _zerarCreditoParaTestes, creditarBoasVindasCom, pedidoDasBoasVindas,
  type DadosBoasVindas, type DepsCredito, type PedidoBoasVindas,
} from './creditoBoasVindas.ts';

type Falso = DepsCredito & { pedidos: PedidoBoasVindas[]; fotos: string[]; pendentes: unknown[]; limpou: number };
function deps(opts: { falharRede?: number; resposta?: { ok: boolean; motivo?: string } } = {}): Falso {
  let falhas = opts.falharRede ?? 0;
  const d: Falso = {
    pedidos: [], fotos: [], pendentes: [], limpou: 0,
    chamarCartas: async (p) => {
      d.pedidos.push(p);
      if (falhas > 0) { falhas--; throw new Error('sem rede'); }
      return opts.resposta ?? { ok: true, pontos: 100 };
    },
    subirFotoPartida: async (_uid, uri) => { d.fotos.push(uri); },
    guardarPendente: async (p) => { d.pendentes.push(p); },
    limparPendente: async () => { d.limpou++; },
    invalidar: async () => {},
    registrarResposta: () => {},
  };
  return d;
}
const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const bv = (extra: Partial<DadosBoasVindas> = {}): DadosBoasVindas =>
  ({ fotoUri: 'file:///partida.jpg', pactoEm: '2026-11-30T12:00:00Z', produtosIds: [ID1, ID2], ...extra });

Deno.test('cadastro: credita uma vez, com os ids e a foto de partida', async () => {
  _zerarCreditoParaTestes();
  const d = deps();
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv(), 'cadastro'), 'creditado');
  assertEquals(d.pedidos, [{ acao: 'boas_vindas', produtos_ids: [ID1, ID2] }]);
  assertEquals(d.fotos, ['file:///partida.jpg']);
  assertEquals(d.pendentes.length, 0);
});

Deno.test('ex-convidada: o mesmo crédito (pacto + produtos + foto), sem cadastro', async () => {
  _zerarCreditoParaTestes();
  const d = deps();
  assertEquals(await creditarBoasVindasCom(d, 'ex', bv(), 'ex_convidada'), 'creditado');
  assertEquals(d.pedidos.length, 1);
  assertEquals(d.fotos.length, 1);
});

Deno.test('não duplica: 2ª chamada da mesma conta (tela de espera de novo / ex-convidada que cai no cadastro)', async () => {
  _zerarCreditoParaTestes();
  const d = deps();
  await creditarBoasVindasCom(d, 'u1', bv(), 'ex_convidada');
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv(), 'cadastro'), 'ja_feito');
  assertEquals(d.pedidos.length, 1);
  assertEquals(d.fotos.length, 1);
});

Deno.test('não duplica: duas chamadas ao mesmo tempo', async () => {
  _zerarCreditoParaTestes();
  const d = deps();
  const [a, b] = await Promise.all([
    creditarBoasVindasCom(d, 'u1', bv(), 'cadastro'),
    creditarBoasVindasCom(d, 'u1', bv(), 'cadastro'),
  ]);
  assertEquals([a, b].sort(), ['creditado', 'ja_feito']);
  assertEquals(d.pedidos.length, 1);
});

Deno.test('sem pacto selado: nada (nem foto, nem pontos)', async () => {
  _zerarCreditoParaTestes();
  const d = deps();
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv({ pactoEm: null }), 'cadastro'), 'sem_pacto');
  assertEquals(await creditarBoasVindasCom(d, 'u1', null, 'ex_convidada'), 'sem_pacto');
  assertEquals(d.pedidos.length + d.fotos.length, 0);
});

Deno.test('sem rede nas 2 tentativas: guarda o pendente com os ids', async () => {
  _zerarCreditoParaTestes();
  const d = deps({ falharRede: 2 });
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv(), 'ex_convidada'), 'pendente');
  assertEquals(d.pendentes, [{ uid: 'u1', pedido: { acao: 'boas_vindas', produtos_ids: [ID1, ID2] } }]);
});

Deno.test('1ª tentativa falha, 2ª dá certo: sem pendente', async () => {
  _zerarCreditoParaTestes();
  const d = deps({ falharRede: 1 });
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv(), 'cadastro'), 'creditado');
  assertEquals(d.pedidos.length, 2);
  assertEquals(d.pendentes.length, 0);
});

Deno.test('recusa do servidor (ex.: ja_recebeu) não vira pendente', async () => {
  _zerarCreditoParaTestes();
  const d = deps({ resposta: { ok: false, motivo: 'ja_recebeu' } });
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv(), 'cadastro'), 'recusado');
  assertEquals(d.pendentes.length, 0);
});

Deno.test('pedido: ids sem repetir e até 7; registro antigo (só número) vai no formato antigo, teto 7', () => {
  const muitos = Array.from({ length: 9 }, (_, i) => `id${i}`);
  assertEquals(pedidoDasBoasVindas(bv({ produtosIds: [...muitos, 'id0'] })), { acao: 'boas_vindas', produtos_ids: muitos.slice(0, 7) });
  assertEquals(pedidoDasBoasVindas(bv({ produtosIds: undefined, produtos: 10 })), { acao: 'boas_vindas', produtos: 7 });
  assertEquals(pedidoDasBoasVindas(bv({ produtosIds: [] })), { acao: 'boas_vindas', produtos_ids: [] });
});

Deno.test('sem foto de partida: credita igual', async () => {
  _zerarCreditoParaTestes();
  const d = deps();
  assertEquals(await creditarBoasVindasCom(d, 'u1', bv({ fotoUri: null }), 'ex_convidada'), 'creditado');
  assertEquals(d.fotos.length, 0);
});

// ── Pendente persistido (ex-convidada: app fechado entre o pacto e a saída) ─────────────────
import {
  deveReenviarPendente, fluxoExAberto, lerPendenteBoasVindas, marcarFluxoEx, pendenteSerializado,
} from './creditoBoasVindas.ts';

/** Simula o AsyncStorage + a nova tentativa do `estadoCartas` (lib/cartasServidor.ts). */
function aparelho() {
  let guardado: string | null = null;
  const d = deps();
  const depsComDisco: DepsCredito = {
    ...d,
    chamarCartas: (p) => d.chamarCartas(p), // delega: o teste pode trocar a de `d` depois
    guardarPendente: async (p) => { guardado = pendenteSerializado(p.uid, p.pedido); },
    limparPendente: async () => { guardado = null; },
  };
  return {
    d, depsComDisco,
    get guardado() { return guardado; },
    pacto(uid: string, dados: DadosBoasVindas) { // o que `selarPacto` grava para a ex-convidada
      marcarFluxoEx(true);
      guardado = pendenteSerializado(uid, pedidoDasBoasVindas(dados), true);
    },
    async novaTentativa(uidAtual: string | null) { // `buscarEstado` do estadoCartas
      const p = lerPendenteBoasVindas(guardado);
      if (!deveReenviarPendente(p, uidAtual) || !p) return false;
      await d.chamarCartas({ acao: 'boas_vindas', ...p.corpo } as PedidoBoasVindas);
      guardado = null;
      return true;
    },
    reabrirApp() { _zerarCreditoParaTestes(); }, // memória volta ao começo; o disco fica
  };
}

Deno.test('ex-convidada: o pacto grava o pendente com os ids (sobrevive a fechar o app)', () => {
  _zerarCreditoParaTestes();
  const a = aparelho();
  a.pacto('ex', bv());
  const p = lerPendenteBoasVindas(a.guardado);
  assertEquals(p, { uid: 'ex', corpo: { produtos_ids: [ID1, ID2] }, n: 2, ex: true });
});

Deno.test('ex-convidada: app fechado entre o pacto e a saída → a próxima abertura credita, uma vez só', async () => {
  _zerarCreditoParaTestes();
  const a = aparelho();
  a.pacto('ex', bv());
  a.reabrirApp();
  assertEquals(fluxoExAberto(), false);
  assertEquals(await a.novaTentativa('ex'), true);
  assertEquals(a.d.pedidos, [{ acao: 'boas_vindas', produtos_ids: [ID1, ID2] }]);
  assertEquals(await a.novaTentativa('ex'), false); // nada mais guardado
  assertEquals(a.d.pedidos.length, 1);
});

Deno.test('ex-convidada: na MESMA abertura a nova tentativa espera; a saída credita e apaga o pendente', async () => {
  _zerarCreditoParaTestes();
  const a = aparelho();
  a.pacto('ex', bv());
  assertEquals(await a.novaTentativa('ex'), false); // ainda no fluxo: não credita antes da hora
  assertEquals(await creditarBoasVindasCom(a.depsComDisco, 'ex', bv(), 'ex_convidada'), 'creditado');
  assertEquals(a.guardado, null);
  assertEquals(await a.novaTentativa('ex'), false);
  assertEquals(a.d.pedidos.length, 1);
});

Deno.test('ex-convidada: saída sem rede → pendente normal, que a nova tentativa manda depois', async () => {
  _zerarCreditoParaTestes();
  const a = aparelho();
  a.d.chamarCartas = async () => { throw new Error('sem rede'); };
  a.pacto('ex', bv());
  assertEquals(await creditarBoasVindasCom(a.depsComDisco, 'ex', bv(), 'ex_convidada'), 'pendente');
  assertEquals(lerPendenteBoasVindas(a.guardado)?.ex, false);
  assertEquals(fluxoExAberto(), false);
});

Deno.test('pendente de outra conta no aparelho não é enviado', async () => {
  _zerarCreditoParaTestes();
  const a = aparelho();
  a.pacto('ex', bv());
  a.reabrirApp();
  assertEquals(await a.novaTentativa('outra'), false);
  assertEquals(await a.novaTentativa(null), false);
});

Deno.test('leitura do pendente: formatos antigos e lixo', () => {
  assertEquals(lerPendenteBoasVindas('u-antigo'), { uid: 'u-antigo', corpo: { produtos: 0 }, n: 0, ex: false });
  assertEquals(lerPendenteBoasVindas('{"uid":"u","produtos":10}'), { uid: 'u', corpo: { produtos: 7 }, n: 7, ex: false });
  assertEquals(lerPendenteBoasVindas('{"uid":"u","produtos_ids":["a","a",3,"b"]}'), { uid: 'u', corpo: { produtos_ids: ['a', 'b'] }, n: 2, ex: false });
  assertEquals(lerPendenteBoasVindas('{quebrado'), null);
  assertEquals(lerPendenteBoasVindas(null), null);
  assertEquals(lerPendenteBoasVindas('{"produtos":3}'), null);
});
