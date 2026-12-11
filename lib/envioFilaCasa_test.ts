// deno test --no-lock --no-config lib/envioFilaCasa_test.ts
import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { ehErroDoServidor, enviarLoteDaFila, type FilaParaEnvio, type OperacoesEnvio } from './envioFilaCasa.ts';

const rede = () => new TypeError('Network request failed');
const http = (status: number) => Object.assign(new Error(`HTTP ${status}`), { context: { status } });
class Teto extends Error {}

// Servidor falso: lotes desta conta (código + caminhos + quando), bucket e a fila guardada.
function cenario(op: { perderResposta?: number; recusar?: number } = {}) {
  const lotes: { id: string; caminhos: string[]; criadoEm: string }[] = [];
  const bucket = new Set<string>();
  const fila: FilaParaEnvio = { criadaEm: '2026-12-10T12:00:00.000Z', loteId: null, caminhos: null };
  let envios = 0;
  let chamadas = 0;
  const ops: OperacoesEnvio = {
    procurarLotePorCaminhos: async (c) => lotes.find((l) => l.caminhos[0] === c[0])?.id ?? null,
    loteDeHojeDepoisDe: async (desde) => lotes.find((l) => l.criadoEm >= desde)?.id ?? null,
    enviarFotos: async () => {
      envios++;
      const c = [`u/${envios}-1.jpg`, `u/${envios}-2.jpg`];
      c.forEach((x) => bucket.add(x));
      return c;
    },
    gravarCaminhos: async (c) => { fila.caminhos = c; },
    esquecerCaminhos: async () => { fila.caminhos = null; },
    iniciarLote: async (c) => {
      chamadas++;
      if (op.recusar === chamadas) throw http(500);
      if (lotes.length) throw new Teto('teto'); // 1 por dia
      const id = `lote-${lotes.length + 1}`;
      lotes.push({ id, caminhos: c, criadoEm: '2026-12-10T12:01:00.000Z' });
      if (op.perderResposta === chamadas) throw rede(); // criou, mas a resposta não chegou
      return id;
    },
    removerFotos: async (c) => { c.forEach((x) => bucket.delete(x)); },
    ehTeto: (e) => e instanceof Teto,
  };
  return { lotes, bucket, fila, ops, get envios() { return envios; }, get chamadas() { return chamadas; } };
}

Deno.test('erro do servidor × rede', () => {
  assertEquals(ehErroDoServidor(http(500)), true);
  assertEquals(ehErroDoServidor(http(429)), true);
  assertEquals(ehErroDoServidor(Object.assign(new Error('sem lote_id'), { servidor: true })), true);
  assertEquals(ehErroDoServidor(rede()), false);
  assertEquals(ehErroDoServidor(new Error('Failed to send a request to the Edge Function')), false);
});

Deno.test('envio normal: cria o lote e guarda os caminhos antes', async () => {
  const c = cenario();
  const r = await enviarLoteDaFila(c.fila, c.ops);
  assertEquals(r, { fim: 'enviada', loteId: 'lote-1', retomado: false });
  assertEquals(c.fila.caminhos, ['u/1-1.jpg', 'u/1-2.jpg']);
});

Deno.test('resposta perdida: a 2ª tentativa acha o lote pelos caminhos, sem reenviar nem teto', async () => {
  const c = cenario({ perderResposta: 1 });
  await assertRejects(() => enviarLoteDaFila(c.fila, c.ops), TypeError);
  // Falha de rede: as fotos ficam no bucket e os caminhos na fila.
  assertEquals(c.bucket.size, 2);
  assertEquals(c.fila.caminhos, ['u/1-1.jpg', 'u/1-2.jpg']);
  const r = await enviarLoteDaFila(c.fila, c.ops);
  assertEquals(r, { fim: 'enviada', loteId: 'lote-1', retomado: 'caminhos' });
  assertEquals(c.envios, 1);   // não subiu as fotos de novo
  assertEquals(c.chamadas, 1); // não chamou o servidor de novo
  assertEquals(c.lotes.length, 1);
  assertEquals(c.bucket.size, 2); // as fotos do lote continuam lá
});

Deno.test('resposta perdida de uma fila antiga (sem caminhos guardados): o teto reconhece o lote de hoje', async () => {
  const c = cenario({ perderResposta: 1 });
  await assertRejects(() => enviarLoteDaFila(c.fila, c.ops), TypeError);
  c.fila.caminhos = null; // build antiga: a fila não guardava os caminhos
  const r = await enviarLoteDaFila(c.fila, c.ops);
  assertEquals(r, { fim: 'enviada', loteId: 'lote-1', retomado: 'teto' });
  // As fotos do lote ficam; só as reenviadas agora (que sobraram) saem.
  assertEquals([...c.bucket].sort(), ['u/1-1.jpg', 'u/1-2.jpg']);
});

Deno.test('falha de rede sem lote criado: reaproveita as fotos já enviadas', async () => {
  const c = cenario();
  const iniciar = c.ops.iniciarLote;
  let primeira = true;
  c.ops.iniciarLote = async (x) => { if (primeira) { primeira = false; throw rede(); } return iniciar(x); };
  await assertRejects(() => enviarLoteDaFila(c.fila, c.ops), TypeError);
  const r = await enviarLoteDaFila(c.fila, c.ops);
  assertEquals(r.fim, 'enviada');
  assertEquals(c.envios, 1);
  assertEquals(c.lotes[0].caminhos, ['u/1-1.jpg', 'u/1-2.jpg']);
});

Deno.test('erro do servidor: apaga as fotos e esquece os caminhos', async () => {
  const c = cenario({ recusar: 1 });
  await assertRejects(() => enviarLoteDaFila(c.fila, c.ops));
  assertEquals(c.bucket.size, 0);
  assertEquals(c.fila.caminhos, null);
  const r = await enviarLoteDaFila(c.fila, c.ops);
  assertEquals(r, { fim: 'enviada', loteId: 'lote-1', retomado: false });
  assertEquals(c.envios, 2);
});

Deno.test('teto de verdade (lote de hoje é de ANTES da fila): teto_do_dia e fotos apagadas', async () => {
  const c = cenario();
  c.lotes.push({ id: 'da-rotina', caminhos: ['x/1.jpg'], criadoEm: '2026-12-10T09:00:00.000Z' });
  const r = await enviarLoteDaFila(c.fila, c.ops);
  assertEquals(r, { fim: 'teto_do_dia' });
  assertEquals(c.bucket.size, 0);
  assertEquals(c.fila.caminhos, null);
});

Deno.test('lote já confirmado na fila: não chama nada', async () => {
  const c = cenario();
  const r = await enviarLoteDaFila({ ...c.fila, loteId: 'lote-9' }, c.ops);
  assertEquals(r, { fim: 'enviada', loteId: 'lote-9', retomado: 'fila' });
  assertEquals(c.chamadas, 0);
});
