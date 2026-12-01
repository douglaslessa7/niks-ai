// deno test --no-lock --no-config lib/retomadaPosCompra_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import {
  decidirRetomada, ehTelaPosCompra, lerProgressoSerializado, minutosDesde, VALIDADE_PROGRESSO_MS,
  type ProgressoPosCompra,
} from './retomadaPosCompra.ts';

const AGORA = Date.parse('2026-12-01T12:00:00Z');
const base = (p: Partial<ProgressoPosCompra> = {}): ProgressoPosCompra => ({
  v: 1, tela: '/pc-foto', em: '2026-12-01T11:50:00Z', inicioEm: '2026-12-01T11:45:00Z',
  uid: null, ex: false, aceitos: [], semProdutos: false, qtdProdutos: 0, ...p,
});

Deno.test('sem conta: volta à tela em que parou', () => {
  assertEquals(decidirRetomada(base(), null, AGORA), { retomar: true, rota: '/(onboarding)/pc-foto', tela: '/pc-foto' });
});

Deno.test('sem conta: o cadastro também retoma (era o fim do fluxo)', () => {
  assertEquals(decidirRetomada(base({ tela: '/signup' }), null, AGORA), { retomar: true, rota: '/(onboarding)/signup', tela: '/signup' });
});

Deno.test('câmera dos produtos retoma na tela de antes, não com a câmera aberta', () => {
  const d = decidirRetomada(base({ tela: '/pc-camera' }), null, AGORA);
  assertEquals(d.retomar && d.rota, '/(onboarding)/pc-criar-rotina');
});

Deno.test('sem progresso → caminho de sempre', () => {
  assertEquals(decidirRetomada(null, null, AGORA), { retomar: false, motivo: 'sem_progresso' });
});

Deno.test('progresso com mais de 7 dias não vale', () => {
  const velho = new Date(AGORA - VALIDADE_PROGRESSO_MS - 1000).toISOString();
  assertEquals(decidirRetomada(base({ em: velho }), null, AGORA), { retomar: false, motivo: 'vencido' });
});

Deno.test('ex-convidada que assinou nunca retoma (com ou sem sessão, em qualquer tela)', () => {
  const nao = { retomar: false, motivo: 'ex_convidada' } as const;
  assertEquals(decidirRetomada(base({ uid: 'u1', ex: true }), 'u1', AGORA), nao);
  assertEquals(decidirRetomada(base({ uid: 'u1', ex: true, tela: '/pc-boas-vindas' }), 'u1', AGORA), nao);
  assertEquals(decidirRetomada(base({ uid: 'u1', ex: true, tela: '/bv-pacto' }), 'u1', AGORA), nao);
  assertEquals(decidirRetomada(base({ uid: null, ex: true }), null, AGORA), nao);
  // Vencido continua sendo "vencido" (a ordem dos motivos não muda o que já existia).
  const velho = new Date(AGORA - VALIDADE_PROGRESSO_MS - 1000).toISOString();
  assertEquals(decidirRetomada(base({ uid: 'u1', ex: true, em: velho }), 'u1', AGORA), { retomar: false, motivo: 'vencido' });
});

Deno.test('com conta: só o progresso desta conta, e nunca no cadastro', () => {
  assertEquals(decidirRetomada(base({ uid: 'u1' }), 'u1', AGORA).retomar, true);
  assertEquals(decidirRetomada(base({ uid: 'u1' }), 'u2', AGORA), { retomar: false, motivo: 'outra_conta' });
  // Progresso anônimo + sessão = ela criou a conta: a tela de espera cuida, não o pós-compra.
  assertEquals(decidirRetomada(base({ uid: null }), 'u1', AGORA), { retomar: false, motivo: 'outra_conta' });
  assertEquals(decidirRetomada(base({ uid: 'u1', tela: '/signup' }), 'u1', AGORA), { retomar: false, motivo: 'cadastro_com_conta' });
});

Deno.test('leitura tolerante: formato errado = sem progresso; produtos sem id saem', () => {
  assertEquals(lerProgressoSerializado(null), null);
  assertEquals(lerProgressoSerializado('{x'), null);
  assertEquals(lerProgressoSerializado(JSON.stringify({ ...base(), tela: '/home' })), null);
  assertEquals(lerProgressoSerializado(JSON.stringify({ ...base(), v: 2 })), null);
  const p = lerProgressoSerializado(JSON.stringify({ ...base(), aceitos: [{ fotoId: 'f1', id: 'p1', marca: 'M', nome: 'N' }, { nome: 'sem id' }] }));
  assertEquals(p?.aceitos, [{ fotoId: 'f1', id: 'p1', marca: 'M', nome: 'N' }]);
});

Deno.test('ida e volta: o que é gravado é lido igual', () => {
  const p = base({ uid: 'u1', ex: true, aceitos: [{ fotoId: 'f1', id: 'p1', marca: 'M', nome: 'N' }], qtdProdutos: 1 });
  assertEquals(lerProgressoSerializado(JSON.stringify(p)), p);
});

Deno.test('telas e minutos', () => {
  assertEquals(ehTelaPosCompra('/pc-recompensa'), true);
  assertEquals(ehTelaPosCompra('/home'), false);
  assertEquals(ehTelaPosCompra(null), false);
  assertEquals(minutosDesde('2026-12-01T11:45:00Z', AGORA), 15);
  assertEquals(minutosDesde('lixo', AGORA), null);
});
