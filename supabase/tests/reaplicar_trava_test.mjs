// Teste da migration 20261231320000 (reaplicar a trava na conta depois de completar o perfil) num
// Postgres local (PGlite), sem tocar em produção. Rodar:
//   PGLITE=supabase/tests/pglite/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/reaplicar_trava_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
const AQUI = dirname(fileURLToPath(import.meta.url))
const R = join(AQUI, '..', 'migrations') + '/'
const { PGlite } = await import(resolve(process.env.PGLITE ?? '@electric-sql/pglite'))
const ler = (f) => readFileSync(R + f, 'utf8')
const RET = ler('20261009130000_minha_rotina_pula_retinoide.sql').match(/create or replace function public\.passo_tem_retinoide[\s\S]*?\$\$;/)[0]
const NOVA = ler('20261231320000_reaplicar_trava_da_conta.sql')
const VOLTA = readFileSync(join(AQUI, '..', 'rollback', '20261231320000_reaplicar_trava_da_conta_volta.sql'), 'utf8')
let f = 0; const ok = (n, c, x = '') => { console.log(c ? '  ✓' : '  ✗', n, c ? '' : x); if (!c) f++ }
const db = new PGlite()
await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid $$;
  create table users (id uuid primary key, pregnancy_status text, concerns text[], isotretinoina boolean, allergy_description text);
  create table produtos (id uuid primary key, marca text, nome text, ativos_principais text[], seguro_gestante boolean);
  create table skin_scans (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now());
  create table protocolos (id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id), rotina_am jsonb, rotina_pm jsonb, skin_scan_id uuid, gerado_em timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());
  create table recomendacoes_produtos (id uuid primary key default gen_random_uuid(), user_id uuid unique references users(id), recomendacao jsonb, created_at timestamptz default now());
  create table product_scans (id uuid primary key default gen_random_uuid(), user_id uuid, produto_marca text, produto_nome text, resultado jsonb);
  create table colecao_produtos (id uuid primary key default gen_random_uuid(), user_id uuid, produto_id uuid, product_scan_id uuid, marca text, nome text);
  create table minha_rotina_passos (id uuid primary key default gen_random_uuid(), user_id uuid not null, periodo text, ordem int, nome text, ingrediente text, origem text, colecao_item_id uuid, produto_catalogo_id uuid, product_scan_id uuid, aviso_nivel text not null default 'nenhum', aviso_texto text);
  create table rotina_estado (user_id uuid primary key, revisao int not null default 0, versao_id uuid, alterada_em timestamptz, alterada_por text, mudanca_em timestamptz, editada_em timestamptz);
  create function minha_rotina_edicao() returns trigger language plpgsql as $$ begin
    if coalesce(current_setting('niks.gravador', true), '') = 'on' then return null; end if;
    insert into rotina_estado as e (user_id, revisao) values (coalesce(new.user_id, old.user_id), 1)
      on conflict (user_id) do update set revisao = e.revisao + 1; return null; end $$;
  create trigger minha_rotina_edicao after insert or delete or update on minha_rotina_passos for each row execute function minha_rotina_edicao();`)
for (const m of [RET, ler('20261231140000_rotina_trava_e_versao.sql'), ler('20261231300000_trava_incompleto_texto_neutro.sql'), ler('20261231310000_trava_sem_gravidez_incompleto.sql')]) await db.exec(m)
await db.exec(NOVA); await db.exec(NOVA); ok('migration aplica duas vezes', true)

const U = '00000000-0000-0000-0000-0000000000e1', OUTRA = '00000000-0000-0000-0000-0000000000e2'
const RETINOL = '10000000-0000-0000-0000-0000000000f1', HIDRA = '10000000-0000-0000-0000-0000000000f2'
// Antes de completar o perfil: "nenhuma" gravidez, sem isotretinoína → retinol permitido.
await db.query(`insert into users (id, pregnancy_status, concerns, isotretinoina) values ($1,'none','{Acne/espinhas}',false), ($2,'none','{Rugas}',false)`, [U, OUTRA])
await db.query(`insert into produtos values ($1,'Marca','Sérum Retinol','{retinol}',true), ($2,'Marca','Hidratante','{}',true)`, [RETINOL, HIDRA])
const item = async (uid, prod) => (await db.query(`insert into colecao_produtos (user_id, produto_id, marca, nome) values ($1,$2,'Marca','x') returning id`, [uid, prod])).rows[0].id
const passo = async (uid, origem, nome, prod) => (await db.query(
  `insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, origem, colecao_item_id) values ($1,'pm',1,$2,$2,$3,$4) returning id`,
  [uid, nome, origem, await item(uid, prod)])).rows[0].id
const pSistema = await passo(U, 'ideal', 'Sérum noturno', RETINOL)
const pDela = await passo(U, 'usuaria', 'Meu sérum', RETINOL)
const pHidra = await passo(U, 'ideal', 'Hidratante', HIDRA)
const pRetinolNome = await passo(U, 'ideal', 'Sérum de Retinol', RETINOL)
const pOutra = await passo(OUTRA, 'ideal', 'Sérum noturno', RETINOL)
await db.query(`insert into recomendacoes_produtos (user_id, recomendacao) values ($1, $2)`, [U, JSON.stringify([{ passo: 'Sérum', produtos: [{ produto_id: RETINOL, principal: true }] }])])
await db.exec(`delete from rotina_estado`)

// Ela completa o perfil: isotretinoína "sim".
await db.query(`update users set isotretinoina = true where id = $1`, [U])
const linha = async (id) => (await db.query(`select colecao_item_id, aviso_nivel, aviso_texto from minha_rotina_passos where id = $1`, [id])).rows[0]
ok('antes de reaplicar: o retinol continua no passo do sistema (o buraco)', (await linha(pSistema)).colecao_item_id !== null)

let erro = null
try { await db.query(`select reaplicar_trava_da_conta()`) } catch (e) { erro = e.message }
ok('sem sessão: recusa', /sem sessão/.test(erro ?? ''), erro)

await db.exec(`select set_config('request.jwt.claims', '{"role":"authenticated","sub":"${U}"}', false)`)
const r = (await db.query(`select reaplicar_trava_da_conta() r`)).rows[0].r
await db.exec(`select set_config('request.jwt.claims', '', false)`)
ok('devolve que a Minha rotina mudou', r.minha_rotina_mudou === true, JSON.stringify(r))
let p = await linha(pSistema)
// Regra da trava no ar: produto contraindicado num passo de nome neutro sai sem aviso; o aviso só
// vem quando o próprio passo é contraindicado (caso abaixo).
ok('passo do sistema: o retinol sai', p.colecao_item_id === null, JSON.stringify(p))
p = await linha(pRetinolNome)
ok('passo de retinol (do sistema): fica vazio, com o aviso forte', p.colecao_item_id === null && p.aviso_nivel === 'forte', JSON.stringify(p))
p = await linha(pDela)
ok('passo DELA: o produto fica, com o aviso forte', p.colecao_item_id !== null && p.aviso_nivel === 'forte' && /Converse com o seu médico/.test(p.aviso_texto), JSON.stringify(p))
p = await linha(pHidra)
ok('produto permitido: nada muda', p.colecao_item_id !== null && p.aviso_nivel === 'nenhum', JSON.stringify(p))
p = await linha(pOutra)
ok('outra conta: intocada', p.colecao_item_id !== null && p.aviso_nivel === 'nenhum', JSON.stringify(p))
const est = (await db.query(`select revisao from rotina_estado where user_id = $1`, [U])).rows[0]
ok('revisão da Minha rotina sobe uma vez só', est?.revisao === 1, JSON.stringify(est))
const rec = (await db.query(`select recomendacao from recomendacoes_produtos where user_id = $1`, [U])).rows[0].recomendacao
ok('recomendação: o retinol sai', !JSON.stringify(rec).includes(RETINOL), JSON.stringify(rec))

// Sem nada contraindicado: não mexe na revisão.
await db.exec(`select set_config('request.jwt.claims', '{"role":"authenticated","sub":"${OUTRA}"}', false)`)
await db.query(`update users set isotretinoina = false where id = $1`, [OUTRA])
const r2 = (await db.query(`select reaplicar_trava_da_conta() r`)).rows[0].r
await db.exec(`select set_config('request.jwt.claims', '', false)`)
ok('nada a mudar: revisão intacta', r2.minha_rotina_mudou === false && !(await db.query(`select 1 from rotina_estado where user_id = $1`, [OUTRA])).rows.length, JSON.stringify(r2))

await db.exec(VOLTA)
const existe = (await db.query(`select count(*)::int n from pg_proc where proname = 'reaplicar_trava_da_conta'`)).rows[0].n
ok('volta: a função sai', existe === 0)
console.log(f ? `FALHOU ${f}` : 'TUDO OK'); process.exit(f ? 1 : 0)
