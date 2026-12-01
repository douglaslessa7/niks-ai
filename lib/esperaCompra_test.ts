// Testes da espera pela confirmação da compra (Deno): deno test --no-lock --no-config lib/esperaCompra_test.ts
// Usado pelo paywall do onboarding e pelo cadeado da convidada (1.67 (3)). Relógio falso: nada
// espera de verdade.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { deveEsperarServidor, esperarConfirmacao, type RespostaServidor } from './esperaCompra.ts';

// Relógio que só anda quando alguém "dorme".
function relogio() {
  let t = 0;
  return { agora: () => t, dormir: (ms: number) => { t += ms; return Promise.resolve(); } };
}

Deno.test('decisão: compra sem confirmação, sem transferência e sem outra conta → espera o servidor', () => {
  assert(deveEsperarServidor({ tipo: 'purchased', transferenciaFalhou: false, outraConta: false }));
});

Deno.test('decisão: restaurar não espera (não há webhook novo)', () => {
  assert(!deveEsperarServidor({ tipo: 'restored', transferenciaFalhou: false, outraConta: false }));
});

Deno.test('decisão: transferência que falhou não espera (o aviso de transferência vale)', () => {
  assert(!deveEsperarServidor({ tipo: 'purchased', transferenciaFalhou: true, outraConta: false }));
});

Deno.test('decisão: compra ligada a outra conta não espera', () => {
  assert(!deveEsperarServidor({ tipo: 'purchased', transferenciaFalhou: false, outraConta: true }));
});

Deno.test('servidor confirma na 3ª consulta → ok, fonte servidor', async () => {
  const r = relogio();
  let n = 0;
  const res = await esperarConfirmacao({
    servidor: () => Promise.resolve(++n >= 3 ? { confirmado: true } : { confirmado: false }),
    portao: () => Promise.resolve({ confirmado: false }),
    viva: () => true, ...r,
  });
  assertEquals(res.ok, true);
  assertEquals(res.fonte, 'servidor');
  assertEquals(res.consultas, 3);
  assertEquals(res.ms, 6000);
  assert(res.servidorRespondeu);
});

Deno.test('portão confirma antes do servidor → ok, fonte portao_na_espera', async () => {
  const r = relogio();
  const res = await esperarConfirmacao({
    servidor: () => Promise.resolve({ confirmado: false }),
    portao: () => Promise.resolve({ confirmado: true }),
    viva: () => true, ...r,
  });
  assertEquals(res.ok, true);
  assertEquals(res.fonte, 'portao_na_espera');
  assertEquals(res.consultas, 1);
});

Deno.test('com conta: compra confirmada mas ela ainda não é assinante → continua esperando', async () => {
  const r = relogio();
  const res = await esperarConfirmacao({
    servidor: () => Promise.resolve({ confirmado: true, assinante: false } as RespostaServidor),
    portao: () => Promise.resolve({ confirmado: false }),
    viva: () => true, ...r,
  });
  assertEquals(res.ok, false);
  assertEquals(res.ms, 30000);
});

Deno.test('ninguém confirma → para em 30 s, 10 consultas, nunca libera por tempo', async () => {
  const r = relogio();
  const res = await esperarConfirmacao({
    servidor: () => Promise.resolve(null),
    portao: () => Promise.resolve({ confirmado: false }),
    viva: () => true, ...r,
  });
  assertEquals(res.ok, false);
  assertEquals(res.fonte, null);
  assertEquals(res.consultas, 10);
  assertEquals(res.ms, 30000);
  assertEquals(res.servidorRespondeu, false);
});

Deno.test('erro de rede nas consultas não derruba a espera', async () => {
  const r = relogio();
  let n = 0;
  const res = await esperarConfirmacao({
    servidor: () => (++n < 2 ? Promise.reject(new Error('rede')) : Promise.resolve({ confirmado: true })),
    portao: () => Promise.reject(new Error('rede')),
    viva: () => true, ...r,
  });
  assertEquals(res.ok, true);
  assertEquals(res.fonte, 'servidor');
  assertEquals(res.consultas, 2);
});

Deno.test('a tela saiu → para na hora, sem liberar', async () => {
  const r = relogio();
  let viva = true;
  const res = await esperarConfirmacao({
    servidor: () => { viva = false; return Promise.resolve({ confirmado: false }); },
    portao: () => Promise.resolve({ confirmado: false }),
    viva: () => viva, ...r,
  });
  assertEquals(res.ok, false);
  assertEquals(res.consultas, 1);
});
