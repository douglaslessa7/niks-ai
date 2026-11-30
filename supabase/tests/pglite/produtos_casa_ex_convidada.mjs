// PGlite: migrations dos produtos de casa (boas-vindas com produtos) e da ex-convidada, sobre
// um esquema mínimo com o que elas usam. Aplica 2x (reaplicar não quebra) e confere os casos.
// Rodar: cd supabase/tests/pglite && npm install && node produtos_casa_ex_convidada.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const R = fileURLToPath(new URL('../../migrations/', import.meta.url));
const MIGS = ['20261231120000_produtos_casa.sql', '20261231130000_boas_vindas_ex_convidada.sql'];
const db = new PGlite();
let falhas = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) falhas++; };
const um = async (q) => (await db.query(q)).rows[0];

await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users (id uuid primary key, created_at timestamptz not null default now());
create table public.users (id uuid primary key);
create table public.cartas_config (id int primary key, boas_vindas jsonb);
insert into public.cartas_config values (1, '{"ativa": true, "pontos": 100, "sequencia": 1, "pontos_produto": 20, "produtos_max": 10}');
create table public.grupo_membros (grupo_id uuid, user_id uuid, tipo text);
create table public.assinantes_stub (user_id uuid primary key);
create function public.assinante(p uuid) returns boolean language sql stable as $$ select exists (select 1 from public.assinantes_stub where user_id = p) $$;
create table public.pontos_eventos (id uuid primary key default gen_random_uuid(), user_id uuid, dia date, acao text, pontos int, base int, decisao jsonb, unique (user_id, dia, acao));
create table public.contas_teste (user_id uuid primary key);
create table public.assinatura_transferencias (para_user_id uuid, criado_em timestamptz);
create table public.assinaturas_loja (original_transaction_id text, user_id uuid, status text, expira_em timestamptz);
create table public.loja_eventos (original_transaction_id text, tipo text, ocorrido_em timestamptz);
create table public.rotinas_concluidas (user_id uuid);
create table public.sequencias (user_id uuid primary key, atual int not null default 0, recorde int not null default 0, ultimo_dia date, atualizada_em timestamptz);
create table public.pontos_usuario (user_id uuid primary key, total int default 0, nivel int default 1, nivel_visto int default 1, atualizado_em timestamptz);
create function public.dia_sessao(t timestamptz) returns date language sql as $$ select ((t at time zone 'America/Sao_Paulo') - interval '4 hours')::date $$;
create function public.v2_somar(p uuid, pts int) returns jsonb language plpgsql as $$
begin
  insert into public.pontos_usuario (user_id, total) values (p, pts)
  on conflict (user_id) do update set total = public.pontos_usuario.total + pts;
  return jsonb_build_object('total', (select total from public.pontos_usuario where user_id = p));
end $$;
`);

for (let i = 1; i <= 2; i++) {
  for (const m of MIGS) await db.exec(readFileSync(R + m, 'utf8'));
  ok(true, `migrations aplicadas (${i}ª vez)`);
}

ok((await um(`select (boas_vindas->>'produtos_max')::int as m from cartas_config where id=1`)).m === 7, 'produtos_max passou a 7');

const U = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const nova = async (n, criada = 'now()') => db.exec(`insert into auth.users values ('${U(n)}', ${criada}); insert into public.users values ('${U(n)}');`);
const prod = async (id, marca, nome, extra = {}) => {
  const cat = extra.categoria ?? 'hidratante', corpo = extra.corpo ?? false, quando = extra.criado ?? 'now()', dono = extra.dono ? `'${extra.dono}'` : 'null';
  await db.exec(`insert into pos_compra_produtos (id, marca, nome, marca_norm, nome_norm, categoria, corpo, criado_em, resgatado_por)
    values ('${id}', '${marca}', '${nome}', lower('${marca}'), lower('${nome}'), '${cat}', ${corpo}, ${quando}, ${dono})`);
};
const P = (n) => `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const chamar = async (uid, ids) => (await um(`select boas_vindas_com_produtos('${uid}', array[${ids.map((x) => `'${x}'`).join(',')}]::uuid[]) as r`)).r;

// Conta nova com 3 válidos, 1 repetido, 1 "outro", 1 de corpo, 1 vencido, 1 de outra conta.
await nova(1); await nova(9);
await prod(P(1), 'CeraVe', 'Gel de Limpeza');
await prod(P(2), 'Creamy', 'Sérum Niacinamida');
await prod(P(3), 'Principia', 'Hidratante');
await prod(P(4), 'cerave', 'gel de limpeza');
await prod(P(5), 'Marca', 'Escova', { categoria: 'outro' });
await prod(P(6), 'Nivea', 'Body', { corpo: true });
await prod(P(7), 'Velha', 'Antigo', { criado: "now() - interval '8 days'" });
await prod(P(8), 'Outra', 'Dela', { dono: U(9) });
let r = await chamar(U(1), [P(1), P(2), P(3), P(4), P(5), P(6), P(7), P(8)]);
ok(r.ok === true, 'conta nova: crédito aceito');
ok(r.produtos_validos === 3, `só os 3 válidos contam (repetido, "outro", corpo, vencido e de outra conta não) → ${r.produtos_validos}`);
ok(r.pontos === 160, `pontos = 100 do pacto + 3 × 20 → ${r.pontos}`);
ok((await um(`select count(*)::int c from pos_compra_produtos where resgatado_por='${U(1)}'`)).c === 3, 'os 3 produtos ficaram resgatados por ela');
ok((await um(`select atual from sequencias where user_id='${U(1)}'`)).atual === 1, 'sequência de 1 dia');

r = await chamar(U(1), [P(1)]);
ok(r.ok === false && r.motivo === 'ja_recebeu', 'segunda vez: recusa (ja_recebeu)');

// Teto de 7.
await nova(2);
const ids = [];
for (let i = 20; i < 30; i++) { await prod(P(i), `M${i}`, `N${i}`); ids.push(P(i)); }
r = await chamar(U(2), ids);
ok(r.produtos_validos === 7 && r.pontos === 240, `teto de 7 produtos → ${r.produtos_validos} produtos, ${r.pontos} pontos`);

// Conta antiga, não convidada → recusa.
await nova(3, "now() - interval '30 days'");
r = await chamar(U(3), []);
ok(r.ok === false && r.motivo === 'conta_antiga', 'conta antiga comum: recusa (conta_antiga)');

// Ex-convidada: conta antiga, convidada no grupo, assinante, transferência recente → aceita.
await nova(4, "now() - interval '30 days'");
await db.exec(`insert into grupo_membros values (gen_random_uuid(), '${U(4)}', 'convidada'); insert into assinantes_stub values ('${U(4)}');
  insert into assinatura_transferencias values ('${U(4)}', now() - interval '1 hour');`);
await prod(P(40), 'X', 'Y');
r = await chamar(U(4), [P(40)]);
ok(r.ok === true && r.ex_convidada === true && r.pontos === 120, `ex-convidada recém-assinante: aceita com produtos → ${r.pontos} pontos`);

// Ex-convidada sem compra recente (assinatura antiga) → recusa.
await nova(5, "now() - interval '30 days'");
await db.exec(`insert into grupo_membros values (gen_random_uuid(), '${U(5)}', 'convidada'); insert into assinantes_stub values ('${U(5)}');
  insert into assinaturas_loja values ('t5', '${U(5)}', 'ativa', now() + interval '300 days');
  insert into loja_eventos values ('t5', 'INITIAL_PURCHASE', now() - interval '20 days');`);
r = await chamar(U(5), []);
ok(r.ok === false && r.motivo === 'conta_antiga', 'ex-convidada com compra de 20 dias: recusa');

// Ex-convidada com compra recente pela loja (tipo em maiúsculas) → aceita.
await nova(6, "now() - interval '30 days'");
await db.exec(`insert into grupo_membros values (gen_random_uuid(), '${U(6)}', 'convidada'); insert into assinantes_stub values ('${U(6)}');
  insert into assinaturas_loja values ('t6', '${U(6)}', 'ativa', now() + interval '300 days');
  insert into loja_eventos values ('t6', 'INITIAL_PURCHASE', now() - interval '2 hours');`);
r = await chamar(U(6), []);
ok(r.ok === true && r.ex_convidada === true, 'ex-convidada com compra de 2 h pela loja (INITIAL_PURCHASE): aceita');

// Permissões: o app não executa.
for (const role of ['anon', 'authenticated']) {
  let negou = false;
  try { await db.exec(`set role ${role}; select boas_vindas_com_produtos('${U(1)}', '{}');`); } catch { negou = true; }
  await db.exec('reset role');
  ok(negou, `${role} não executa boas_vindas_com_produtos`);
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
