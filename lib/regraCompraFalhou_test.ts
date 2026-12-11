// Testes da reconferência depois de uma compra "falhou" (Deno):
// deno test --no-lock --no-config lib/regraCompraFalhou_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { compraAprovada, dentroDaJanela, JANELA_RECONFERIR_MS } from './regraCompraFalhou.ts';

Deno.test('janela: sem falha registrada não reconfere', () => {
  assert(!dentroDaJanela(null, 1000));
});

Deno.test('janela: até 10 min depois da falha reconfere, depois não', () => {
  assert(dentroDaJanela(0, 1));
  assert(dentroDaJanela(0, JANELA_RECONFERIR_MS));
  assert(!dentroDaJanela(0, JANELA_RECONFERIR_MS + 1));
});

Deno.test('janela: relógio que voltou para trás não reconfere', () => {
  assert(!dentroDaJanela(5000, 1000));
});

Deno.test('aprovada: portão confirmado libera', () => {
  assertEquals(compraAprovada({ confirmado: true }, null), 'portao');
});

Deno.test('aprovada: servidor achou a compra deste aparelho (sem conta) libera', () => {
  assertEquals(compraAprovada({ confirmado: false }, { confirmado: true }), 'servidor');
});

Deno.test('aprovada: com conta, servidor achou a compra mas ela não é assinante → não libera', () => {
  assertEquals(compraAprovada({ confirmado: false }, { confirmado: true, assinante: false }), null);
});

Deno.test('aprovada: nada confirmado (ou sem resposta) não libera', () => {
  assertEquals(compraAprovada({ confirmado: false }, { confirmado: false }), null);
  assertEquals(compraAprovada(null, null), null);
});
