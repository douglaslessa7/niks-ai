// deno test --no-lock --no-config lib/comTempoMaximo_test.ts
import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { comTempoMaximo, TempoEsgotado } from './comTempoMaximo.ts';

Deno.test('responde antes do limite: devolve o valor', async () => {
  assertEquals(await comTempoMaximo(Promise.resolve('foto'), 50, 'camera'), 'foto');
});

Deno.test('erro antes do limite: repassa o erro original', async () => {
  const e = await assertRejects(() => comTempoMaximo(Promise.reject(new Error('camera ocupada')), 50, 'camera'));
  assertEquals((e as Error).message, 'camera ocupada');
});

Deno.test('sem resposta: rejeita com TempoEsgotado', async () => {
  const nunca = new Promise<string>(() => {});
  const e = await assertRejects(() => comTempoMaximo(nunca, 20, 'camera'), TempoEsgotado);
  assertEquals((e as Error).name, 'TempoEsgotado');
  assertEquals((e as Error).message, 'camera: sem resposta em 20 ms');
});
