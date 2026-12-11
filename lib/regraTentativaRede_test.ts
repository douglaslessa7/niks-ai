// deno test --no-lock --no-config lib/regraTentativaRede_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { ehErroDeRede, esperaAntesDeTentarDeNovo } from './regraTentativaRede.ts';

Deno.test('rede: "Network request failed" é erro de rede', () => {
  assert(ehErroDeRede(new TypeError('Network request failed')));
  assert(ehErroDeRede('The network connection was lost.'));
});

Deno.test('rede: HTTP e formato não são erro de rede', () => {
  assert(!ehErroDeRede(new Error('HTTP 500: {}')));
  assert(!ehErroDeRede(new Error('resposta fora do formato')));
});

Deno.test('rede: até 4 tentativas, esperando 2 s, 4 s e 8 s', () => {
  assertEquals([1, 2, 3, 4].map((t) => esperaAntesDeTentarDeNovo(t, true)), [2000, 4000, 8000, null]);
});

Deno.test('outro erro: 2 tentativas com 2 s, como antes', () => {
  assertEquals([1, 2].map((t) => esperaAntesDeTentarDeNovo(t, false)), [2000, null]);
});
