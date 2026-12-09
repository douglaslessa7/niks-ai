// Reproduz o caso de suporte (30/nov/2026) e falha se o bug voltar.
// Rodar: deno test --no-lock --no-config lib/regraRotinaCompra_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { decidirGravacaoDaCompra, perfilIncompleto, scanDaCompraPerdido } from './regraRotinaCompra.ts';
import { comTravaDaRotina } from './travaRotina.ts';

const COMPRA = '2026-11-30T02:20:00.000Z'; // rotina pré-gerada na compra
const SCAN_APP = '2026-11-30T02:31:37.000Z'; // scan feito no app enquanto a compra estava adiada
const ROTINA_APP = '2026-11-30T02:31:47.000Z'; // rotina do 1º scan no app

Deno.test('caso de 30/nov: conclusão atrasada NÃO grava a rotina da compra por cima da do app', () => {
  const d = decidirGravacaoDaCompra({ compraEm: COMPRA, rotinaMaisNovaEm: ROTINA_APP, scanMaisNovoEm: SCAN_APP });
  assertEquals(d.gravarRotina, false);
  assertEquals(d.motivo, 'scan_e_rotina_mais_novos');
});

Deno.test('caso de 30/nov: o scan da compra entra com a data real (não vira o último scan)', () => {
  const d = decidirGravacaoDaCompra({ compraEm: COMPRA, rotinaMaisNovaEm: ROTINA_APP, scanMaisNovoEm: SCAN_APP });
  assertEquals(d.scanCriadoEm, COMPRA);
  assert(Date.parse(d.scanCriadoEm!) < Date.parse(SCAN_APP));
});

Deno.test('conta nova, sem nada depois da compra: grava tudo como sempre', () => {
  const d = decidirGravacaoDaCompra({ compraEm: COMPRA, rotinaMaisNovaEm: null, scanMaisNovoEm: null });
  assertEquals(d, { scanCriadoEm: null, gravarRotina: true, motivo: 'normal' });
});

Deno.test('refazendo o onboarding numa conta antiga: a rotina antiga é mais velha que a compra → grava', () => {
  const d = decidirGravacaoDaCompra({ compraEm: COMPRA, rotinaMaisNovaEm: '2026-10-01T10:00:00Z', scanMaisNovoEm: '2026-10-01T09:59:00Z' });
  assertEquals(d.gravarRotina, true);
  assertEquals(d.scanCriadoEm, null);
});

Deno.test('sem a data da compra (registro antigo): não muda nada', () => {
  assertEquals(decidirGravacaoDaCompra({ compraEm: null, rotinaMaisNovaEm: ROTINA_APP, scanMaisNovoEm: SCAN_APP }).gravarRotina, true);
});

Deno.test('perfil incompleto = sem gravidez e sem queixas (linha users antes da conclusão da compra)', () => {
  assert(perfilIncompleto({ pregnancy_status: null, concerns: [] }));
  assert(perfilIncompleto(null));
  assert(!perfilIncompleto({ pregnancy_status: 'trying', concerns: [] }));
  assert(!perfilIncompleto({ pregnancy_status: null, concerns: ['Rugas'] }));
});

Deno.test('uma geração por vez: a 2ª só começa quando a 1ª termina, mesmo se a 1ª falhar', async () => {
  const ordem: string[] = [];
  const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const a = comTravaDaRotina(async () => { ordem.push('a-começa'); await espera(30); ordem.push('a-termina'); throw new Error('falhou'); });
  const b = comTravaDaRotina(async () => { ordem.push('b-começa'); await espera(5); ordem.push('b-termina'); return 'ok'; });
  await a.catch(() => {});
  assertEquals(await b, 'ok');
  assertEquals(ordem, ['a-começa', 'a-termina', 'b-começa', 'b-termina']);
});

Deno.test('scan da compra perdido: só sem scan no aparelho, sem scan salvo e sem scan na conta', () => {
  assertEquals(scanDaCompraPerdido({ temScanNoAparelho: false, scanSalvoDaCompra: null, scanNaConta: false }), true);
  assertEquals(scanDaCompraPerdido({ temScanNoAparelho: true, scanSalvoDaCompra: null, scanNaConta: false }), false);
  assertEquals(scanDaCompraPerdido({ temScanNoAparelho: false, scanSalvoDaCompra: 'id-do-scan', scanNaConta: false }), false);
  assertEquals(scanDaCompraPerdido({ temScanNoAparelho: false, scanSalvoDaCompra: undefined, scanNaConta: true }), false);
});
