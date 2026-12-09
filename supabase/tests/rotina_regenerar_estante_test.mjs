// Teste da migration 20261231260000_rotina_regenerar_estante.sql (etapa 4: a geração e a
// regeneração montam a Minha rotina a partir da estante) num Postgres local (PGlite), sem tocar
// em produção.
//
// Rodar (PGlite instalado numa pasta FORA do repo):
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite@0.3.14
//   PGLITE=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/rotina_regenerar_estante_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const { PGlite } = await import(process.env.PGLITE ?? '@electric-sql/pglite')
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')
const ler = (f) => readFileSync(join(raiz, f), 'utf8')
const fn = (arquivo, nome) => ler(arquivo).match(new RegExp(`create or replace function public\\.${nome}[\\s\\S]*?\\$\\$;`, 'i'))[0]
const TRAVA = ler('20261231140000_rotina_trava_e_versao.sql')
const MIGRATION = ler('20261231170000_rotina_gravador_unico.sql')
const NOVA = ler('20261231250000_rotina_produto_dela.sql')
const ESTA = ler('20261231260000_rotina_regenerar_estante.sql')
const VOLTA = readFileSync(join(raiz, '..', 'rollback', '20261231260000_rotina_regenerar_estante_volta.sql'), 'utf8')

let falhas = 0, ok = 0
const confere = (nome, cond, extra = '') => {
  if (cond) { ok++; console.log('  ✓', nome) } else { falhas++; console.log('  ✗', nome, extra) }
}

const db = new PGlite()
const papel = async (role, sub = null) =>
  db.query(`select set_config('request.jwt.claims', $1, false)`, [role ? JSON.stringify(sub ? { role, sub } : { role }) : ''])

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub', '')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role' $$;

  create table users (id uuid primary key, pregnancy_status text, concerns text[], isotretinoina boolean,
    allergy_description text, minha_rotina_criada_em timestamptz);
  create table produtos (id uuid primary key, marca text, nome text, categoria text, imagem_url text,
    ativos_principais text[], seguro_gestante boolean);
  create table skin_scans (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now());
  create table protocolos (id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
    skin_scan_id uuid, rotina_am jsonb not null default '[]', rotina_pm jsonb not null default '[]', dicas text[], updated_at timestamptz default now());
  create table recomendacoes_produtos (id uuid primary key default gen_random_uuid(), user_id uuid unique references users(id) on delete cascade,
    scan_id uuid, recomendacao jsonb not null default '[]', created_at timestamptz default now());
  create table product_scans (id uuid primary key default gen_random_uuid(), user_id uuid, produto_marca text, produto_nome text, resultado jsonb, client_scan_id text);
  create table colecao_produtos (id uuid primary key default gen_random_uuid(), user_id uuid references users(id) on delete cascade,
    produto_id uuid, product_scan_id uuid, marca text, nome text, categoria text, imagem_url text, origem text, status text default 'tenho',
    created_at timestamptz default now());
  create unique index on colecao_produtos (user_id, produto_id) where produto_id is not null;
  create table minha_rotina_passos (id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    periodo text check (periodo in ('am','pm')), ordem int, nome text, ingrediente text, instrucao text, como_usar jsonb,
    tempo_espera text, cor text, dias text[],
    origem text check (origem in ('ideal','ia_produtos','usuaria','scan_avulso','chat')),
    passo_ideal jsonb,
    colecao_item_id uuid references colecao_produtos(id) on delete set null,
    produto_catalogo_id uuid, product_scan_id uuid,
    aviso_nivel text not null default 'nenhum', aviso_texto text,
    created_at timestamptz default now(), updated_at timestamptz default now());
  create table rotina_lotes (id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
    status text not null default 'processando', caminhos text[] not null default '{}', tem_rotulo boolean[] not null default '{}',
    resultado jsonb, erro text, criado_em timestamptz not null default now(), concluido_em timestamptz,
    notificado_em timestamptz, visto_em timestamptz, aplicado_em timestamptz);
  create table minha_rotina_backup (id uuid primary key default gen_random_uuid(), user_id uuid, motivo text, passos jsonb,
    protocolo jsonb, recomendacao jsonb, minha_rotina_criada_em timestamptz, criado_em timestamptz default now());
  create table motor_config (id int primary key, contas uuid[]);
  ${fn('20261009130000_minha_rotina_pula_retinoide.sql', 'passo_tem_retinoide')}
  ${fn('20261009150000_minha_rotina_dias.sql', 'dias_do_ingrediente')}
  ${fn('20261212120000_motor_rotina_v2.sql', 'motor_item_estante')}
`)
await db.exec(TRAVA)


await db.exec(MIGRATION)
await db.exec(NOVA)
await db.exec(ESTA)
await db.exec(ESTA) // idempotente
confere('migration aplica duas vezes', true)

const um = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const todos = async (sql, p = []) => (await db.query(sql, p)).rows
const passos = (uid, per) => todos(`select id, nome, origem, colecao_item_id, aviso_nivel, aviso_texto from minha_rotina_passos
  where user_id = $1 and periodo = $2 order by ordem`, [uid, per])
const nomes = async (uid, per) => (await passos(uid, per)).map((x) => x.nome)
let n = 0
const conta = async (perfil = 'not_pregnant', criada = true) => {
  const U = `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`
  await db.query(`insert into users (id, pregnancy_status, concerns, minha_rotina_criada_em) values ($1, $2, '{acne}', $3)`,
    [U, perfil, criada ? new Date(Date.now() - 864e5).toISOString() : null])
  return U
}
const chave = (...contas) => db.query(`update rotina_config set gravador = 'contas', contas = $1::uuid[] where id = 1`, [contas])
const estante = async (U, nome) =>
  (await um(`insert into colecao_produtos (user_id, nome, marca, status, origem) values ($1, $2, 'Marca', 'tenho', 'scan') returning id`, [U, nome])).id
const passo = async (U, per, ordem, nome, origem, item = null) =>
  (await um(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem, colecao_item_id)
    values ($1, $2, $3, $4, $5, $6) returning id`, [U, per, ordem, nome, origem, item])).id
const motor = (periodo, nome, extra = {}) => ({ periodo, nome, ingrediente: nome, instrucao: 'Use.', ...extra })
const regenerar = async (U, lista, fora = []) => {
  await papel('service_role')
  const r = (await um(`select regenerar_minha_rotina($1, $2::jsonb, $3::jsonb) as n`, [U, JSON.stringify(lista), JSON.stringify(fora)])).n
  await papel(null)
  return r
}
const MANHA = [motor('am', 'Gel de Limpeza Suave'), motor('am', 'Tônico', { passo_ideal: null }), motor('am', 'Hidratante'), motor('am', 'Protetor Solar')]

console.log('fora da chave: como antes (só preenche produto de passo vazio)')
{
  const U = await conta()
  await chave()
  await passo(U, 'am', 1, 'Limpeza antiga', 'ideal')
  const item = await estante(U, 'Gel X')
  await regenerar(U, [motor('am', 'Limpeza antiga', { produto: { colecao_id: item } }), motor('am', 'Hidratante')])
  const p = await passos(U, 'am')
  confere('não troca os passos', JSON.stringify(p.map((x) => x.nome)) === JSON.stringify(['Limpeza antiga']), JSON.stringify(p.map((x) => x.nome)))
  confere('preenche o produto do passo vazio', p[0].colecao_item_id === item)
  confere('sem cópia', !(await um(`select 1 as x from minha_rotina_backup where user_id = $1`, [U])))
}

console.log('na chave, sem Minha rotina: cria com os passos do motor')
{
  const U = await conta('not_pregnant', false)
  await chave(U)
  const item = await estante(U, 'Tônico Calmante')
  const n1 = await regenerar(U, [motor('am', 'Gel de Limpeza Suave'), motor('am', 'Tônico', { produto: { colecao_id: item } }), motor('am', 'Protetor Solar')])
  confere('3 passos gravados', n1 === 3, String(n1))
  const p = await passos(U, 'am')
  confere('origem ideal e o tônico com o produto dela', p.every((x) => x.origem === 'ideal') && p[1].colecao_item_id === item)
  confere('minha_rotina_criada_em preenchido', !!(await um(`select minha_rotina_criada_em as d from users where id = $1`, [U])).d)
  confere('versão com origem geracao', (await um(`select count(*)::int as c from rotina_versoes where user_id = $1 and origem = 'geracao'`, [U])).c === 1)
}

console.log('na chave, com Minha rotina: troca só os passos do motor; os dela ficam')
{
  const U = await conta()
  await chave(U)
  await passo(U, 'am', 1, 'Limpeza Velha', 'ideal')
  await passo(U, 'am', 2, 'Sérum Velho', 'ia_produtos')
  const agua = await passo(U, 'am', 3, 'Água termal', 'usuaria')
  const hid = await estante(U, 'Hidratante Dela')
  const doChat = await passo(U, 'am', 4, 'Hidratante', 'chat', hid)
  const lista = [motor('am', 'Gel de Limpeza Suave'), motor('am', 'Hidratante', { produto: { colecao_id: hid } }), motor('am', 'Protetor Solar')]
  await regenerar(U, lista)
  const p = await passos(U, 'am')
  confere('passos do motor trocados; Água termal (dela) fica antes do protetor; o hidratante dela vai no passo do motor',
    JSON.stringify(p.map((x) => x.nome)) === JSON.stringify(['Gel de Limpeza Suave', 'Hidratante', 'Água termal', 'Protetor Solar']), JSON.stringify(p.map((x) => x.nome)))
  confere('Água termal com o mesmo id', p.some((x) => x.id === agua))
  confere('o produto dela segue na rotina', p.some((x) => x.colecao_item_id === hid))
  confere('passo do chat com o produto que o motor levou sai', !p.some((x) => x.id === doChat))
  confere('cópia antes de trocar', (await um(`select count(*)::int as c from minha_rotina_backup where user_id = $1 and motivo = 'regeneracao'`, [U])).c === 1)
  confere('versão com origem geracao e resumo de regeneração',
    !!(await um(`select 1 as x from rotina_versoes where user_id = $1 and origem = 'geracao' and status = 'aplicada'`, [U])))
}

console.log('produto dela cortado por segurança: o passo dela fica, com o aviso')
{
  const U = await conta()
  await chave(U)
  const ret = await estante(U, 'Sérum Retinol')
  await passo(U, 'pm', 1, 'Meu Sérum', 'usuaria', ret)
  await regenerar(U, [motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Hidratante')],
    [{ colecao_item_id: ret, tipo: 'reacao', texto: 'Você marcou reação a retinol, então ele fica fora.', nivel: 'forte' }])
  const p = (await passos(U, 'pm')).find((x) => x.colecao_item_id === ret)
  confere('aviso forte no passo dela', p?.aviso_nivel === 'forte' && /retinol/.test(p?.aviso_texto ?? ''), JSON.stringify(p))
}

console.log('trava: gestante não recebe passo com retinoide do motor')
{
  const U = await conta('pregnant')
  await chave(U)
  await passo(U, 'pm', 1, 'Limpeza', 'ideal')
  await regenerar(U, [motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Sérum de Retinol', { ingrediente: 'Retinol 0,3%' }), motor('pm', 'Hidratante')])
  confere('o retinol não entra', !(await nomes(U, 'pm')).some((x) => /retinol/i.test(x)), JSON.stringify(await nomes(U, 'pm')))
}

console.log('lista vazia não apaga a rotina')
{
  const U = await conta()
  await chave(U)
  await passo(U, 'am', 1, 'Limpeza', 'ideal')
  confere('devolve 0', (await regenerar(U, [])) === 0)
  confere('rotina igual', JSON.stringify(await nomes(U, 'am')) === JSON.stringify(['Limpeza']))
}

console.log('chave desligada: repassa para a montar_minha_rotina_v2')
{
  const U = await conta()
  await db.query(`update rotina_config set gravador = 'desligado' where id = 1`)
  await passo(U, 'am', 1, 'Limpeza', 'ideal')
  await regenerar(U, MANHA)
  confere('rotina igual', JSON.stringify(await nomes(U, 'am')) === JSON.stringify(['Limpeza']))
}

console.log('volta')
await db.exec(VOLTA)
confere('a função sai', !(await um(`select 1 as x from pg_proc where proname = 'regenerar_minha_rotina'`)))

console.log(`\n${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
