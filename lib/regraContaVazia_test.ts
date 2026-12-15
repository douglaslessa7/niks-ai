// deno test --no-lock --no-config lib/regraContaVazia_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { contaSemScanNemRotina } from './regraContaVazia.ts';

Deno.test('sem scan, sem protocolo e sem Minha rotina: vazia', () => {
  assertEquals(contaSemScanNemRotina({ scans: 0, protocolos: 0, minhaRotinaCriadaEm: null }), true);
});

Deno.test('qualquer coisa na conta: não é vazia', () => {
  assertEquals(contaSemScanNemRotina({ scans: 1, protocolos: 0, minhaRotinaCriadaEm: null }), false);
  assertEquals(contaSemScanNemRotina({ scans: 0, protocolos: 1, minhaRotinaCriadaEm: null }), false);
  assertEquals(contaSemScanNemRotina({ scans: 0, protocolos: 0, minhaRotinaCriadaEm: '2026-12-12T20:48:00Z' }), false);
});

Deno.test('leitura que falhou: não desvia (segue para a Home)', () => {
  assertEquals(contaSemScanNemRotina({ scans: null, protocolos: 0, minhaRotinaCriadaEm: null }), false);
  assertEquals(contaSemScanNemRotina({ scans: 0, protocolos: null, minhaRotinaCriadaEm: null }), false);
});
