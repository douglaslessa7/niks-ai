// deno test --no-lock --no-config lib/tentativaCadastro_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  comSinalDoLogin, criarTentativas, foiCancelado, LoginCancelado, tipoDoErro, usarSinalNoLogin,
} from './tentativaCadastro.ts';

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function montar(limites = { janela: 30, login: 30, gravacao: 30 }) {
  const eventos: [string, Record<string, unknown>][] = [];
  const estados: (string | null)[] = [];
  const avisos: string[] = [];
  const c = criarTentativas({
    track: (e, p) => { eventos.push([e, p]); },
    aoMudar: (m) => { estados.push(m); },
    aoPassarDoLimite: (m) => { avisos.push(m); },
    limites,
  });
  return { c, eventos, estados, avisos };
}

Deno.test('uma tentativa por vez; soltar libera a próxima', () => {
  const { c, estados } = montar();
  const a = c.iniciar('apple', 'janela')!;
  assertEquals(c.iniciar('google', 'janela'), null);
  a.soltar();
  const b = c.iniciar('google', 'janela')!;
  assert(b.vale() && !a.vale());
  b.soltar();
  assertEquals(estados, ['apple', null, 'google', null]);
});

Deno.test('login passa do limite: registra, destrava, avisa uma vez, cancela o pedido e não vira erro', async () => {
  const { c, eventos, estados, avisos } = montar();
  const a = c.iniciar('apple', 'janela')!;
  a.etapa('login');
  await espera(60);
  assertEquals(eventos, [['signup_timed_out', { method: 'apple', etapa: 'login', limite_s: 0 }]]);
  assertEquals(estados, ['apple', null]);
  assert(a.sinal.aborted);
  assertEquals(a.erro(new Error('Aborted')), false);
  assertEquals(avisos, ['apple']);
  assertEquals(eventos.length, 1);
  const b = c.iniciar('apple', 'janela');
  assert(b !== null);
  b!.soltar();
});

Deno.test('janela passa do limite: a resposta atrasada ainda vale e trava de novo', async () => {
  const { c, estados } = montar();
  const a = c.iniciar('google', 'janela')!;
  await espera(60);
  assert(a.vale() && !a.sinal.aborted);
  a.etapa('login');
  assertEquals(estados, ['google', null, 'google']);
  a.soltar();
});

Deno.test('janela passa do limite e depois dá erro: registra e mostra o alerta', async () => {
  const { c, eventos } = montar();
  const a = c.iniciar('google', 'janela')!;
  await espera(60);
  assertEquals(a.erro({ code: 'ERR_X' }), true);
  assertEquals(eventos.map((e) => e[0]), ['signup_timed_out', 'signup_failed']);
});

Deno.test('tentativa velha não mexe na nova', async () => {
  const { c, eventos, estados } = montar({ janela: 30, login: 1000, gravacao: 1000 });
  const a = c.iniciar('apple', 'janela')!;
  await espera(60);
  const b = c.iniciar('google', 'janela')!;
  b.etapa('login');
  a.etapa('login');
  a.soltar();
  a.cancelou();
  assertEquals(a.erro(new Error('x')), false);
  assertEquals(estados, ['apple', null, 'google']);
  assertEquals(eventos.length, 1);
  b.soltar();
});

Deno.test('concluir para o limite, sem aviso, e mantém travado', async () => {
  const { c, eventos, estados, avisos } = montar();
  const a = c.iniciar('apple', 'janela')!;
  a.etapa('gravacao');
  a.concluir();
  await espera(60);
  assertEquals(eventos, []);
  assertEquals(avisos, []);
  assertEquals(estados, ['apple']);
});

Deno.test('voltar do e-mail: parado, durante o login e durante a gravação', () => {
  const { c, eventos, estados } = montar();
  c.voltouDoEmail();
  const a = c.iniciar('email', 'login')!;
  c.voltouDoEmail();
  assert(a.sinal.aborted && !a.vale());
  const b = c.iniciar('email', 'login')!;
  b.etapa('gravacao');
  c.voltouDoEmail();
  assert(b.vale() && !b.sinal.aborted);
  b.soltar();
  c.voltouDoEmail('confirmacao');
  assertEquals(eventos.map((e) => e[1].etapa), ['formulario', 'login', 'gravacao', 'confirmacao']);
  assertEquals(estados, ['email', null, 'email', null]);
});

Deno.test('tipo do erro: só código, nunca a mensagem', () => {
  assertEquals(tipoDoErro({ code: 'user_already_exists', message: 'a@b.com' }), 'user_already_exists');
  assertEquals(tipoDoErro({ code: 'erro de a@b.com' }), 'desconhecido');
  assertEquals(tipoDoErro(new Error('a@b.com')), 'desconhecido');
  assertEquals(tipoDoErro({ code: -5 }), '-5');
  assertEquals(tipoDoErro({ name: 'AuthApiError', status: 500 }), 'http_500');
  assertEquals(tipoDoErro({ name: 'AuthRetryableFetchError', status: 0 }), 'sem_conexao');
  assertEquals(tipoDoErro(new TypeError('x')), 'TypeError');
  assertEquals(tipoDoErro(null), 'desconhecido');
});

Deno.test('cancelamento do Google é reconhecido e mantém a mensagem da tela de Login', () => {
  const e = new LoginCancelado('Sem token do Google');
  assert(foiCancelado(e) && !foiCancelado(new Error('x')));
  assertEquals(e.message, 'Sem token do Google');
});

Deno.test('sinal: só nos pedidos que criam sessão, e um pedido só', () => {
  const base = 'https://x.supabase.co';
  const init = { method: 'POST' };
  const ctrl = new AbortController();
  usarSinalNoLogin(ctrl.signal);
  for (const u of ['/rest/v1/users', '/auth/v1/token?grant_type=refresh_token', '/functions/v1/signup']) {
    assertEquals(comSinalDoLogin(base + u, init), init);
  }
  assertEquals(comSinalDoLogin(base + '/auth/v1/token?grant_type=id_token', init)?.signal, ctrl.signal);
  assertEquals(comSinalDoLogin(base + '/auth/v1/token?grant_type=id_token', init), init);
  usarSinalNoLogin(ctrl.signal);
  assertEquals(comSinalDoLogin(base + '/auth/v1/signup?redirect_to=x', init)?.signal, ctrl.signal);
});
