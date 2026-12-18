// deno test --no-lock --no-config --unstable-sloppy-imports lib/regraLembrete2h_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import {
  aoAparecerConta, deveAgendar, DUAS_HORAS_MS, estadoVazio, lerEstado, modoParaEvento, pendente, precisaConferirConta,
  rotaDoLembrete, segundosAte, somar, type EstadoLembrete2h, type RegistroLembrete,
} from './regraLembrete2h.ts';

const AGORA = Date.parse('2026-12-18T12:00:00Z');
const reg = (p: Partial<RegistroLembrete> = {}): RegistroLembrete =>
  ({ uid: null, disparaEm: AGORA + DUAS_HORAS_MS, modo: null, cancelado: false, ...p });
const est = (p: Partial<EstadoLembrete2h> = {}): EstadoLembrete2h => ({ ...estadoVazio(), ...p });

Deno.test('compra sem conta, com permissão: agenda', () => {
  assertEquals(deveAgendar({ permitida: true, uid: null, jaFez: null, estado: est() }), true);
});
Deno.test('sem permissão: nunca agenda', () => {
  assertEquals(deveAgendar({ permitida: false, uid: null, jaFez: null, estado: est() }), false);
  assertEquals(deveAgendar({ permitida: false, uid: 'a', jaFez: false, estado: est() }), false);
});
Deno.test('sem conta: segunda compra confirmada não reagenda', () => {
  assertEquals(deveAgendar({ permitida: true, uid: null, jaFez: null, estado: est({ registro: reg() }) }), false);
  assertEquals(deveAgendar({ permitida: true, uid: null, jaFez: null, estado: est({ registro: reg({ disparaEm: AGORA - 1 }) }) }), false);
});
Deno.test('com conta: uma vez só, e nunca para quem já fez ou já começou skincare', () => {
  assertEquals(deveAgendar({ permitida: true, uid: 'a', jaFez: false, estado: est() }), true);
  assertEquals(deveAgendar({ permitida: true, uid: 'a', jaFez: false, estado: est({ contas: ['a'] }) }), false);
  assertEquals(deveAgendar({ permitida: true, uid: 'a', jaFez: true, estado: est() }), false);
  assertEquals(deveAgendar({ permitida: true, uid: 'a', jaFez: false, estado: est({ comecaram: ['a'] }) }), false);
  assertEquals(deveAgendar({ permitida: true, uid: 'b', jaFez: false, estado: est({ contas: ['a'] }) }), true);
});

Deno.test('conta nova aparece: o lembrete passa a ser dela', () => {
  assertEquals(aoAparecerConta(est({ registro: reg() }), 'a', false), { tipo: 'ligar' });
});
Deno.test('entrou numa conta que já fez skincare ou já recebeu: cancela', () => {
  assertEquals(aoAparecerConta(est({ registro: reg() }), 'a', true), { tipo: 'cancelar', motivo: 'ja_fez_skincare' });
  assertEquals(aoAparecerConta(est({ registro: reg(), comecaram: ['a'] }), 'a', false), { tipo: 'cancelar', motivo: 'ja_fez_skincare' });
  assertEquals(aoAparecerConta(est({ registro: reg(), contas: ['a'] }), 'a', false), { tipo: 'cancelar', motivo: 'ja_recebeu' });
  assertEquals(aoAparecerConta(est({ registro: reg({ uid: 'b' }) }), 'a', false), { tipo: 'cancelar', motivo: 'outra_conta' });
});
Deno.test('não deu para saber: mantém e confere na próxima', () => {
  const e = est({ registro: reg() });
  assertEquals(aoAparecerConta(e, 'a', null), { tipo: 'nada' });
  assertEquals(precisaConferirConta(e, 'a'), true);
});
Deno.test('já ligado, cancelado ou sem lembrete: nada', () => {
  assertEquals(precisaConferirConta(est({ registro: reg({ uid: 'a' }) }), 'a'), false);
  assertEquals(precisaConferirConta(est(), 'a'), false);
  assertEquals(aoAparecerConta(est({ registro: reg({ cancelado: true }) }), 'a', true), { tipo: 'nada' });
});

Deno.test('trocar o modo mantém a hora: conta só o que falta', () => {
  assertEquals(segundosAte(AGORA + DUAS_HORAS_MS, AGORA), 7200);
  assertEquals(segundosAte(AGORA + DUAS_HORAS_MS, AGORA + 5 * 60_000), 6900);
  assertEquals(segundosAte(AGORA - 10, AGORA), 1);
});
Deno.test('pendente: só antes da hora e sem cancelamento', () => {
  assertEquals(pendente(reg(), AGORA), true);
  assertEquals(pendente(reg(), AGORA + DUAS_HORAS_MS), false);
  assertEquals(pendente(reg({ cancelado: true }), AGORA), false);
  assertEquals(pendente(null, AGORA), false);
});
Deno.test('toque: zero abre a Rotina, o resto a Home; nunca a sessão', () => {
  assertEquals(rotaDoLembrete('zero'), '/protocolo');
  for (const m of ['casa', 'misto', 'sem_modo', null, undefined]) assertEquals(rotaDoLembrete(m), '/home');
  assertEquals(modoParaEvento(null), 'sem_modo');
  assertEquals(modoParaEvento('zero'), 'zero');
});
Deno.test('estado gravado: ida e volta; lixo vira vazio', () => {
  const e = est({ registro: reg({ uid: 'a', modo: 'zero' }), contas: ['a'], comecaram: ['b'] });
  assertEquals(lerEstado(JSON.stringify(e)), e);
  for (const x of [null, '', '{', '[]', 'null', '{"v":2}']) assertEquals(lerEstado(x), estadoVazio());
  assertEquals(lerEstado('{"v":1,"registro":{"disparaEm":"x"},"contas":[1,"a"]}'), est({ contas: ['a'] }));
  assertEquals(somar(['a'], 'a'), ['a']);
});
