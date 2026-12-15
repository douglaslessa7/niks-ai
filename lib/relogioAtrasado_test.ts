// deno test --no-lock --no-config lib/relogioAtrasado_test.ts
// Caso de suporte de 12/dez/2026: iPhone com o relógio ~2 h atrasado. O app acha que o token
// ainda vale (pelo relógio dele) e não renova; o servidor, com a hora certa, devolve 401.
// Aqui o "token" leva o vencimento (exp) e o servidor confere com a hora DELE.
import { assertEquals } from 'jsr:@std/assert@1';
import { criarRenovacao } from './renovarSessao401.ts';

const ANON = 'chave-anon';
const URL_FN = 'https://exemplo.supabase.co/functions/v1/analisar-produto';
const URL_DB = 'https://exemplo.supabase.co/rest/v1/users?select=nome';
const HORA = 3600;

function cenario(atrasoAparelhoS: number) {
  let agoraServidor = 1_800_000_000; // segundos
  const agoraAparelho = () => agoraServidor - atrasoAparelhoS;
  const emitir = () => `tok.${agoraServidor + HORA}`; // token de 1 h, vencimento pela hora do servidor
  const exp = (t: string) => Number(t.split('.')[1]);
  let salvo = emitir();
  let renovacoes = 0;
  const pedidos: number[] = [];

  const fetch = (_i: RequestInfo | URL, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get('Authorization') ?? '';
    const t = auth.replace(/^Bearer\s+/, '');
    const ok = t === ANON || exp(t) > agoraServidor;
    pedidos.push(ok ? 200 : 401);
    return Promise.resolve(new Response(ok ? '{}' : '{"msg":"JWT expired"}', { status: ok ? 200 : 401 }));
  };
  const ren = criarRenovacao({
    fetch,
    anonKey: ANON,
    tokenAtual: () => Promise.resolve(salvo),
    // Como o `refreshSession()` do supabase-js: vai ao servidor mesmo com o token "válido" no aparelho.
    renovar: () => { renovacoes++; salvo = emitir(); return Promise.resolve(salvo); },
    tetoMs: 100,
  });
  return {
    f: ren.fetch,
    passar: (s: number) => { agoraServidor += s; },
    tokenValeNoAparelho: () => exp(salvo) > agoraAparelho(),
    salvo: () => salvo,
    renovacoes: () => renovacoes,
    pedidos,
  };
}

const comToken = (t: string): RequestInit => ({ method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: '{}' });

Deno.test('relógio 2 h atrasado: o scan volta 401, renova uma vez e passa', async () => {
  const c = cenario(2 * HORA);
  c.passar(HORA + 60); // 1 h depois: venceu no servidor
  assertEquals(c.tokenValeNoAparelho(), true); // o app acha que ainda vale (não renovaria sozinho)
  const r = await c.f(URL_FN, comToken(c.salvo()));
  assertEquals(r.status, 200);
  assertEquals(c.pedidos, [401, 200]);
  assertEquals(c.renovacoes(), 1);
});

Deno.test('relógio 2 h atrasado: a hora seguinte também se resolve com uma renovação', async () => {
  const c = cenario(2 * HORA);
  c.passar(HORA + 60);
  assertEquals((await c.f(URL_DB, comToken(c.salvo()))).status, 200);
  c.passar(30 * 60); // dentro da hora do token novo: sem renovar de novo
  assertEquals((await c.f(URL_DB, comToken(c.salvo()))).status, 200);
  assertEquals(c.renovacoes(), 1);
  c.passar(HORA); // o token novo também venceu no servidor
  assertEquals((await c.f(URL_FN, comToken(c.salvo()))).status, 200);
  assertEquals(c.renovacoes(), 2);
});

Deno.test('relógio certo: token dentro da hora não renova', async () => {
  const c = cenario(0);
  c.passar(10 * 60);
  assertEquals((await c.f(URL_FN, comToken(c.salvo()))).status, 200);
  assertEquals(c.renovacoes(), 0);
  assertEquals(c.pedidos, [200]);
});
