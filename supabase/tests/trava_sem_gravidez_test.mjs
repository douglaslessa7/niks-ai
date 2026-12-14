// Teste da migration 20261231310000 ("sem resposta de gravidez" = incompleto, mesmo com queixas)
// num Postgres local (PGlite), sem tocar em produção. Rodar:
//   PGLITE=supabase/tests/pglite/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/trava_sem_gravidez_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
const AQUI = dirname(fileURLToPath(import.meta.url))
const R = join(AQUI, '..', 'migrations') + '/'
const { PGlite } = await import(resolve(process.env.PGLITE ?? '@electric-sql/pglite'))
const BASE = readFileSync(R + '20261231140000_rotina_trava_e_versao.sql', 'utf8')
const RET = readFileSync(R + '20261009130000_minha_rotina_pula_retinoide.sql', 'utf8').match(/create or replace function public\.passo_tem_retinoide[\s\S]*?\$\$;/)[0]
const NEUTRO = readFileSync(R + '20261231300000_trava_incompleto_texto_neutro.sql', 'utf8')
const NOVA = readFileSync(R + '20261231310000_trava_sem_gravidez_incompleto.sql', 'utf8')
const VOLTA = readFileSync(join(AQUI, '..', 'rollback', '20261231310000_trava_sem_gravidez_incompleto_volta.sql'), 'utf8')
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
await db.exec(RET); await db.exec(BASE); await db.exec(NEUTRO)
const Q = '00000000-0000-0000-0000-0000000000c1' // queixas, sem gravidez (as 551)
const V = '00000000-0000-0000-0000-0000000000c2' // nada respondido
const N = '00000000-0000-0000-0000-0000000000c3' // respondeu "nenhuma"
const E = '00000000-0000-0000-0000-0000000000c4' // texto vazio
await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, null, '{Rugas}'), ($2, null, '{}'), ($3, 'none', '{}'), ($4, '', '{Manchas}')`, [Q, V, N, E])
const perfil = async (id) => (await db.query(`select gravida, incompleto from perfil_seguranca($1)`, [id])).rows[0]
let p = await perfil(Q)
ok('antes: queixas sem gravidez NÃO contava como gestante (o buraco)', p.gravida === false && p.incompleto === false, JSON.stringify(p))
await db.exec(NOVA); await db.exec(NOVA); ok('migration aplica duas vezes', true)
p = await perfil(Q); ok('queixas sem gravidez: incompleta e gestante', p.gravida === true && p.incompleto === true, JSON.stringify(p))
p = await perfil(V); ok('nada respondido: igual a antes (incompleta e gestante)', p.gravida === true && p.incompleto === true, JSON.stringify(p))
p = await perfil(N); ok('"nenhuma": completa, não gestante', p.gravida === false && p.incompleto === false, JSON.stringify(p))
p = await perfil(E); ok('texto vazio conta como sem resposta', p.gravida === true && p.incompleto === true, JSON.stringify(p))
// Efeito na Minha rotina: produto não seguro na gestação sai, com o aviso neutro (perfil incompleto)
const PROD = '10000000-0000-0000-0000-0000000000d1'
await db.query(`insert into produtos values ($1,'Marca','Sérum Retinol','{retinol}',false)`, [PROD])
const c = (await db.query(`insert into colecao_produtos (user_id, produto_id, marca, nome) values ($1,$2,'Marca','Sérum Retinol') returning id`, [Q, PROD])).rows[0].id
const ins = (await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',1,'Sérum de Retinol','Retinol',$2) returning colecao_item_id, aviso_nivel`, [Q, c])).rows
ok('Minha rotina (gravação do sistema): retinol barrado para queixas sem gravidez', ins.length === 0 || ins[0].colecao_item_id === null, JSON.stringify(ins))
await db.exec(VOLTA)
p = await perfil(Q); ok('volta: regra antiga de novo', p.gravida === false && p.incompleto === false, JSON.stringify(p))
const c2 = (await db.query(`insert into colecao_produtos (user_id, produto_id, marca, nome) values ($1,$2,'Marca','Sérum Retinol') returning id`, [Q, PROD])).rows[0].id
const ins2 = (await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',2,'Sérum de Retinol','Retinol',$2) returning colecao_item_id`, [Q, c2])).rows
ok('volta: com a regra antiga o retinol passava (confirma o buraco)', ins2.length === 1 && ins2[0].colecao_item_id === c2, JSON.stringify(ins2))
console.log(f ? `FALHOU ${f}` : 'TUDO OK'); process.exit(f ? 1 : 0)
