// Teste da migration 20261231300000 (aviso neutro para perfil só incompleto) num Postgres local
// (PGlite), sem tocar em produção. Rodar como o rotina_trava_test.mjs:
//   PGLITE=supabase/tests/pglite/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/trava_incompleto_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
const AQUI = dirname(fileURLToPath(import.meta.url))
const R = join(AQUI, '..', 'migrations') + '/'
const { PGlite } = await import(resolve(process.env.PGLITE ?? '@electric-sql/pglite'))
const BASE = readFileSync(R + '20261231140000_rotina_trava_e_versao.sql', 'utf8')
const RET = readFileSync(R + '20261009130000_minha_rotina_pula_retinoide.sql', 'utf8').match(/create or replace function public\.passo_tem_retinoide[\s\S]*?\$\$;/)[0]
const NOVA = readFileSync(R + '20261231300000_trava_incompleto_texto_neutro.sql', 'utf8')
const VOLTA = readFileSync(join(AQUI, '..', 'rollback', '20261231300000_trava_incompleto_texto_neutro_volta.sql'), 'utf8')
let f = 0; const ok = (n, c, x = '') => { console.log(c ? '  ✓' : '  ✗', n, c ? '' : x); if (!c) f++ }
const db = new PGlite()
await db.exec(`create role anon; create role authenticated; create role service_role;
  create table users (id uuid primary key, pregnancy_status text, concerns text[], isotretinoina boolean, allergy_description text);
  create table produtos (id uuid primary key, marca text, nome text, ativos_principais text[], seguro_gestante boolean);
  create table skin_scans (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now());
  create table protocolos (id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id), rotina_am jsonb, rotina_pm jsonb, skin_scan_id uuid, created_at timestamptz default now(), updated_at timestamptz default now());
  create table recomendacoes_produtos (id uuid primary key default gen_random_uuid(), user_id uuid unique references users(id), recomendacao jsonb, created_at timestamptz default now());
  create table product_scans (id uuid primary key default gen_random_uuid(), user_id uuid, produto_marca text, produto_nome text, resultado jsonb);
  create table colecao_produtos (id uuid primary key default gen_random_uuid(), user_id uuid, produto_id uuid, product_scan_id uuid, marca text, nome text);
  create table minha_rotina_passos (id uuid primary key default gen_random_uuid(), user_id uuid not null, periodo text, ordem int, nome text, ingrediente text, colecao_item_id uuid, produto_catalogo_id uuid, product_scan_id uuid, aviso_nivel text not null default 'nenhum', aviso_texto text);`)
await db.exec(RET); await db.exec(BASE)
await db.exec(NOVA); await db.exec(NOVA); ok('migration aplica duas vezes', true)
const INC = '00000000-0000-0000-0000-0000000000a1', GRAV = '00000000-0000-0000-0000-0000000000a2', PROD = '10000000-0000-0000-0000-0000000000b1'
await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, null, '{}'), ($2, 'pregnant', '{Acne/espinhas}')`, [INC, GRAV])
await db.query(`insert into produtos values ($1,'LRP','Effaclar A.Z.','{acido_azelaico}',false)`, [PROD])
const passo = async (uid) => {
  const c = (await db.query(`insert into colecao_produtos (user_id, produto_id, marca, nome) values ($1,$2,'LRP','Effaclar A.Z.') returning id`, [uid, PROD])).rows[0].id
  await db.exec(`select set_config('request.jwt.claims', '{"role":"authenticated"}', false)`)
  const id = (await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',1,'Sérum de Ácido Salicílico','Sérum de Ácido Salicílico 2% (Seg/Qua/Sex)',$2) returning id`, [uid, c])).rows[0].id
  await db.exec(`select set_config('request.jwt.claims', '', false)`)
  return id
}
const pInc = await passo(INC), pGrav = await passo(GRAV)
for (const id of [pInc, pGrav]) await db.query(`update minha_rotina_passos set colecao_item_id = null where id = $1`, [id])
const ler = async (id) => (await db.query(`select colecao_item_id, aviso_nivel, aviso_texto from minha_rotina_passos where id = $1`, [id])).rows[0]
let r = await ler(pInc)
ok('incompleto: passo fica, sem produto', r && r.colecao_item_id === null)
ok('incompleto: aviso leve e neutro', r.aviso_nivel === 'leve' && r.aviso_texto === 'Por segurança para o seu momento, este passo ficou sem produto recomendado.', JSON.stringify(r))
r = await ler(pGrav)
ok('gestante declarada: aviso forte igual a antes', r.aviso_nivel === 'forte' && /Converse com o seu médico/.test(r.aviso_texto), JSON.stringify(r))
await db.exec(VOLTA)
await db.query(`update minha_rotina_passos set aviso_nivel='nenhum', aviso_texto=null, colecao_item_id=null, nome = nome || '' where id = $1`, [pInc])
r = await ler(pInc)
ok('volta: incompleto recebe o forte de novo', r.aviso_nivel === 'forte', JSON.stringify(r))
console.log(f ? `FALHOU ${f}` : 'TUDO OK'); process.exit(f ? 1 : 0)
