// deno test --no-lock --no-config lib/numeroDoPasso_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { numerarDoDia } from './numeroDoPasso.ts';

Deno.test('passo de outro dia fica sem número e não empurra a contagem', () => {
  // 6 passos, 2 de outro dia → 1 a 4, como o contador "/4".
  assertEquals(numerarDoDia([true, false, true, true, false, true]), [1, null, 2, 3, null, 4]);
});

Deno.test('todos de hoje / nenhum / vazio', () => {
  assertEquals(numerarDoDia([true, true]), [1, 2]);
  assertEquals(numerarDoDia([false, false]), [null, null]);
  assertEquals(numerarDoDia([]), []);
});
