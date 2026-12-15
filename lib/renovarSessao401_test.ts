// deno test --no-lock --no-config lib/renovarSessao401_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { criarRenovacao } from './renovarSessao401.ts';

const ANON = 'chave-anon';
const URL_FN = 'https://exemplo.supabase.co/functions/v1/analisar-produto';

// Servidor falso: aceita só o token "válido"; guarda o Authorization de cada pedido.
function montar(opcoes: { valido: string; salvo: string; renovado?: string | null; renovarDemora?: number }) {
  const pedidos: string[] = [];
  let renovacoes = 0;
  let salvo = opcoes.salvo;
  const fetch = (_input: RequestInfo | URL, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get('Authorization') ?? '';
    pedidos.push(auth);
    const ok = auth === `Bearer ${opcoes.valido}` || auth === `Bearer ${ANON}`;
    return Promise.resolve(new Response(ok ? '{}' : '{"msg":"Invalid JWT"}', { status: ok ? 200 : 401 }));
  };
  const ren = criarRenovacao({
    fetch,
    anonKey: ANON,
    tokenAtual: () => Promise.resolve(salvo),
    renovar: async () => {
      renovacoes++;
      if (opcoes.renovarDemora) await new Promise((r) => setTimeout(r, opcoes.renovarDemora));
      const novo = opcoes.renovado === undefined ? opcoes.valido : opcoes.renovado;
      if (novo) salvo = novo;
      return novo;
    },
    tetoMs: 50,
  });
  return { f: ren.fetch, ren, pedidos, renovacoes: () => renovacoes, mudarSalvo: (t: string) => { salvo = t; } };
}

const comToken = (t: string): RequestInit => ({ method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: '{"a":1}' });

Deno.test('401 com token vencido: renova uma vez e repete com o token novo', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho' });
  const r = await s.f(URL_FN, comToken('velho'));
  assertEquals(r.status, 200);
  assertEquals(s.renovacoes(), 1);
  assertEquals(s.pedidos, ['Bearer velho', 'Bearer novo']);
});

Deno.test('200 de primeira: não renova', async () => {
  const s = montar({ valido: 'bom', salvo: 'bom' });
  const r = await s.f(URL_FN, comToken('bom'));
  assertEquals(r.status, 200);
  assertEquals(s.renovacoes(), 0);
  assertEquals(s.pedidos.length, 1);
});

Deno.test('repete só uma vez: se o token novo também volta 401, devolve o 401', async () => {
  const s = montar({ valido: 'outro', salvo: 'velho', renovado: 'novo-mas-recusado' });
  const r = await s.f(URL_FN, comToken('velho'));
  assertEquals(r.status, 401);
  assertEquals(s.pedidos.length, 2);
});

Deno.test('renovação falhou (sem sessão): devolve o 401 sem repetir', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho', renovado: null });
  const r = await s.f(URL_FN, comToken('velho'));
  assertEquals(r.status, 401);
  assertEquals(s.pedidos.length, 1);
});

Deno.test('outro pedido já renovou: usa o token salvo sem renovar de novo', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho' });
  s.mudarSalvo('novo');
  const r = await s.f(URL_FN, comToken('velho'));
  assertEquals(r.status, 200);
  assertEquals(s.renovacoes(), 0);
});

Deno.test('vários 401 ao mesmo tempo: uma renovação só', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho', renovarDemora: 5 });
  const rs = await Promise.all([1, 2, 3].map(() => s.f(URL_FN, comToken('velho'))));
  assertEquals(rs.map((r) => r.status), [200, 200, 200]);
  assertEquals(s.renovacoes(), 1);
});

Deno.test('renovação travada: passa do teto e devolve o 401', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho', renovarDemora: 200 });
  const r = await s.f(URL_FN, comToken('velho'));
  assertEquals(r.status, 401);
  assertEquals(s.pedidos.length, 1);
  await new Promise((r) => setTimeout(r, 200)); // deixa a renovação lenta terminar
});

Deno.test('sem login (chave anon) e pedidos do /auth/v1/: não renova', async () => {
  const s = montar({ valido: 'x', salvo: 'velho' });
  await s.f(URL_FN, comToken(ANON));
  await s.f('https://exemplo.supabase.co/auth/v1/token?grant_type=refresh_token', comToken('velho'));
  assertEquals(s.renovacoes(), 0);
  assertEquals(s.pedidos.length, 2);
});

Deno.test('pedido cancelado: não repete', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho' });
  const c = new AbortController();
  c.abort();
  const r = await s.f(URL_FN, { ...comToken('velho'), signal: c.signal });
  assertEquals(r.status, 401);
  assertEquals(s.pedidos.length, 1);
});

Deno.test('chat (XHR): tokenNovoApos401 dá o token novo uma vez, ou null se não renovou', async () => {
  const s = montar({ valido: 'novo', salvo: 'velho' });
  assertEquals(await s.ren.tokenNovoApos401('velho'), 'novo');
  assertEquals(s.renovacoes(), 1);
  const s2 = montar({ valido: 'novo', salvo: 'velho', renovado: null });
  assertEquals(await s2.ren.tokenNovoApos401('velho'), null);
});
