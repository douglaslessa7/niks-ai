// Teste da migration 20261231250000_rotina_produto_dela.sql (produto dela com prioridade e passo
// em dobro por categoria) num Postgres local (PGlite), sem tocar em produção.
//
// Rodar (PGlite instalado numa pasta FORA do repo):
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite@0.3.14
//   PGLITE=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/rotina_produto_dela_test.mjs
//
// Casos de 09/dez/2026 (Água termal, sérum de niacinamida do chat, Hidratante × Hidratante Leve),
// as 4 regras do produto dela, dupla limpeza, compra, migration duas vezes e a volta.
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
const VOLTA = readFileSync(join(raiz, '..', 'rollback', '20261231250000_rotina_produto_dela_volta.sql'), 'utf8')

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
await db.exec(NOVA) // idempotente
confere('migration aplica duas vezes', true)
await db.exec(`update rotina_config set gravador = 'todas' where id = 1`)

const um = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const todos = async (sql, p = []) => (await db.query(sql, p)).rows
const passos = (uid, per) => todos(`select id, nome, origem, colecao_item_id, aviso_nivel, aviso_texto from minha_rotina_passos
  where user_id = $1 and periodo = $2 order by ordem`, [uid, per])
const nomes = async (uid, per) => (await passos(uid, per)).map((x) => x.nome)
const eventos = (uid) => todos(`select detalhe from rotina_eventos where user_id = $1 and tipo = 'rotina_produto_dela_mantido' order by criado_em`, [uid])

// ── Categoria do passo ─────────────────────────────────────────────────────────
console.log('categoria do passo')
for (const [nome, cat] of [
  ['Gel de Limpeza Suave', 'limpeza'], ['Sabonete Facial', 'limpeza'], ['Gentle Cleanser', 'limpeza'],
  ['Água Micelar', 'demaquilante'], ['Óleo de Limpeza', 'demaquilante'], ['Demaquilante Suave', 'demaquilante'],
  ['Tônico Calmante', 'tonico'], ['Toner', 'tonico'], ['Tonificação', 'tonico'], ['Hidratação', 'hidratante'], ['Cleasing oil', 'demaquilante'],
  ['Sérum de Niacinamida', 'serum'], ['Sérum de Tratamento', 'serum'],
  ['Hidratante', 'hidratante'], ['Hidratante Leve', 'hidratante'], ['Hidratante com Ceramidas', 'hidratante'], ['Moisturizer', 'hidratante'],
  ['Protetor Solar', 'protetor'], ['Protetor Solar FPS 50', 'protetor'], ['Hidratante com FPS 30', 'protetor'], ['Sunscreen', 'protetor'],
  ['Creme para Olhos', 'olhos'], ['Eye Cream', 'olhos'], ['Sérum para a área dos olhos', 'olhos'],
  ['Água termal', null], ['Hidratante Labial', null], ['Máscara Hidratante', null], ['Essência hidratante', null],
  ['Protetor em pó', null], ['Bruma facial', null], ['Esfoliante', null],
]) {
  const r = (await um(`select categoria_passo($1) as c`, [nome])).c
  confere(`${nome} → ${cat ?? 'sem categoria'}`, r === cat, String(r))
}

// ── Montagem dos casos ─────────────────────────────────────────────────────────
let n = 0
const conta = async (perfil = 'not_pregnant') => {
  const U = `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, $2, '{acne}')`, [U, perfil])
  return U
}
const estante = async (U, nome, status = 'tenho', produto = null) =>
  (await um(`insert into colecao_produtos (user_id, nome, marca, status, produto_id, origem) values ($1, $2, 'Marca', $3, $4, 'scan') returning id`, [U, nome, status, produto])).id
const dela = async (U, per, ordem, nome, origem = 'usuaria', item = null, aviso = null) =>
  (await um(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem, colecao_item_id, aviso_nivel, aviso_texto)
    values ($1, $2, $3, $4, $5, $6, coalesce($7, 'nenhum'), $8) returning id`, [U, per, ordem, nome, origem, item, aviso?.nivel ?? null, aviso?.texto ?? null])).id
const motor = (periodo, nome, extra = {}) => ({ periodo, nome, ingrediente: nome, instrucao: 'Use.', ...extra })
const lote = async (U, lista, fora = null) => {
  await papel('service_role')
  const l = (await um(`insert into rotina_lotes (user_id, resultado) values ($1, $2::jsonb) returning id`, [U, fora ? JSON.stringify({ fora_colecao: fora }) : null])).id
  const r = (await um(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [l, JSON.stringify(lista)])).n
  await papel(null)
  return r
}
const COSRX = '00000000-0000-0000-0000-00000000c05a'
await db.query(`insert into produtos (id, marca, nome, categoria, ativos_principais, seguro_gestante) values ($1, 'COSRX', 'Niacinamida 5', 'serum', '{niacinamida}', true)`, [COSRX])
const MANHA = [motor('am', 'Gel de Limpeza Suave'), motor('am', 'Tônico Calmante'), motor('am', 'Hidratante Leve'), motor('am', 'Protetor Solar')]

// ── Casos de hoje ──────────────────────────────────────────────────────────────
console.log('Água termal (passo dela sem categoria)')
{
  const U = await conta()
  const id = await dela(U, 'am', 1, 'Água termal')
  await lote(U, MANHA)
  const p = await passos(U, 'am')
  confere('fica, com o mesmo id, antes do protetor (mesmo com Tônico do motor)',
    JSON.stringify(p.map((x) => x.nome)) === JSON.stringify(['Gel de Limpeza Suave', 'Tônico Calmante', 'Hidratante Leve', 'Água termal', 'Protetor Solar'])
    && p.some((x) => x.id === id), JSON.stringify(p.map((x) => x.nome)))
}

console.log('sérum de niacinamida do chat, sem produto dela')
{
  const U = await conta()
  await dela(U, 'pm', 1, 'Sérum de Niacinamida', 'chat')
  await lote(U, [motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Sérum de Niacinamida', { produto: { produto_id: COSRX } }), motor('pm', 'Hidratante Leve')])
  const p = await passos(U, 'pm')
  confere('fica só o do motor (com o produto do catálogo)', p.filter((x) => x.nome === 'Sérum de Niacinamida').length === 1
    && p.find((x) => x.nome === 'Sérum de Niacinamida').origem === 'ia_produtos', JSON.stringify(p))
  confere('sem evento de produto dela', (await eventos(U)).length === 0)
}

console.log('sérum de niacinamida do chat, com produto dela')
{
  const U = await conta()
  const item = await estante(U, 'Niacinamide 10% + Zinc')
  const id = await dela(U, 'pm', 1, 'Sérum de Niacinamida', 'chat', item)
  await lote(U, [motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Sérum de Niacinamida', { produto: { produto_id: COSRX } }), motor('pm', 'Hidratante Leve')])
  const p = await passos(U, 'pm')
  confere('fica o dela, no lugar do do motor', JSON.stringify(p.map((x) => [x.nome, x.origem])) ===
    JSON.stringify([['Gel de Limpeza Suave', 'ia_produtos'], ['Sérum de Niacinamida', 'chat'], ['Hidratante Leve', 'ia_produtos']])
    && p[1].id === id && p[1].colecao_item_id === item, JSON.stringify(p))
  const e = await eventos(U)
  confere('evento rotina_produto_dela_mantido', e.length === 1 && e[0].detalhe.no_lugar_de === 'Sérum de Niacinamida'
    && e[0].detalhe.periodo === 'pm' && e[0].detalhe.motor_tinha_produto === true && !!e[0].detalhe.lote, JSON.stringify(e))
}

console.log('Hidratante (dela) × Hidratante Leve (motor)')
{
  const U = await conta()
  await dela(U, 'am', 1, 'Hidratante')
  await lote(U, MANHA)
  confere('sem produto dela: fica um só, o do motor', JSON.stringify(await nomes(U, 'am')) ===
    JSON.stringify(['Gel de Limpeza Suave', 'Tônico Calmante', 'Hidratante Leve', 'Protetor Solar']), JSON.stringify(await nomes(U, 'am')))
  const V = await conta()
  const item = await estante(V, 'Hydro Boost')
  await dela(V, 'am', 1, 'Hidratante', 'usuaria', item)
  await lote(V, MANHA)
  const p = await passos(V, 'am')
  confere('com produto dela: fica um só, o dela, na posição do hidratante', JSON.stringify(p.map((x) => x.nome)) ===
    JSON.stringify(['Gel de Limpeza Suave', 'Tônico Calmante', 'Hidratante', 'Protetor Solar']) && p[2].colecao_item_id === item, JSON.stringify(p))
  confere('evento', (await eventos(V)).length === 1)
}

// ── Regras ─────────────────────────────────────────────────────────────────────
console.log('passo de scan avulso conta como dela')
{
  const U = await conta()
  const item = await estante(U, 'Creme escaneado')
  const id = await dela(U, 'am', 1, 'Hidratante', 'scan_avulso', item)
  await dela(U, 'pm', 1, 'Esfoliante', 'scan_avulso')
  await lote(U, [...MANHA, motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Hidratante Leve')])
  const am = await passos(U, 'am')
  confere('com produto dela: fica no lugar do hidratante do motor', am[2]?.id === id && am[2]?.origem === 'scan_avulso', JSON.stringify(am.map((x) => x.nome)))
  confere('sem passo equivalente: fica (antes era apagado pelo lote)', (await nomes(U, 'pm')).includes('Esfoliante'), JSON.stringify(await nomes(U, 'pm')))
}

console.log('séruns diferentes convivem')
{
  const U = await conta()
  await dela(U, 'am', 1, 'Sérum de Vitamina C')
  await lote(U, [motor('am', 'Gel de Limpeza Suave'), motor('am', 'Sérum de Niacinamida'), motor('am', 'Protetor Solar')])
  confere('os dois séruns ficam', JSON.stringify(await nomes(U, 'am')) ===
    JSON.stringify(['Gel de Limpeza Suave', 'Sérum de Niacinamida', 'Sérum de Vitamina C', 'Protetor Solar']), JSON.stringify(await nomes(U, 'am')))
}

console.log('produto "quero comprar" não é produto dela')
{
  const U = await conta()
  const item = await estante(U, 'Hidratante da vitrine', 'quero_comprar')
  await dela(U, 'am', 1, 'Hidratante', 'usuaria', item)
  await lote(U, MANHA)
  confere('fica o do motor', JSON.stringify(await nomes(U, 'am')) ===
    JSON.stringify(['Gel de Limpeza Suave', 'Tônico Calmante', 'Hidratante Leve', 'Protetor Solar']), JSON.stringify(await nomes(U, 'am')))
}

console.log('o motor já usa o produto dela')
{
  const U = await conta()
  const item = await estante(U, 'Hydro Boost')
  await dela(U, 'am', 1, 'Meu creme', 'usuaria', item)
  await lote(U, [motor('am', 'Gel de Limpeza Suave'), motor('am', 'Hidratante Leve', { produto: { colecao_id: item } }), motor('am', 'Protetor Solar')])
  const p = await passos(U, 'am')
  confere('o passo dela sai, o produto fica no passo do motor', JSON.stringify(p.map((x) => x.nome)) ===
    JSON.stringify(['Gel de Limpeza Suave', 'Hidratante Leve', 'Protetor Solar']) && p[1].colecao_item_id === item, JSON.stringify(p))
}

console.log('motor deixou o produto dela de fora por segurança')
{
  const U = await conta()
  const item = await estante(U, 'Ácido forte')
  const outro = await estante(U, 'Sérum sem lista')
  await dela(U, 'pm', 1, 'Hidratante', 'usuaria', item)
  await dela(U, 'pm', 2, 'Meu tratamento', 'usuaria', outro)
  await lote(U, [motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Hidratante Leve')], [
    { colecao_item_id: item, tipo: 'gravidez', texto: 'Evite na gravidez.', nivel: 'forte' },
    { colecao_item_id: outro, tipo: 'forte_sem_lista', texto: 'Sem a lista.', nivel: 'leve' },
  ])
  const p = await passos(U, 'pm')
  const h = p.find((x) => x.nome === 'Hidratante'), t = p.find((x) => x.nome === 'Meu tratamento')
  confere('o passo dela fica, com o motivo visível', !!h && h.aviso_nivel === 'forte' && h.aviso_texto === 'Evite na gravidez.' && !p.some((x) => x.nome === 'Hidratante Leve'), JSON.stringify(p))
  confere('sem passo equivalente: fica também com o motivo', !!t && t.aviso_nivel === 'leve' && t.aviso_texto === 'Sem a lista.', JSON.stringify(t))
  confere('evento com o motivo', (await eventos(U)).some((e) => e.detalhe.motivo_fora === 'gravidez'))
}

console.log('aviso forte dela não é rebaixado')
{
  const U = await conta()
  const item = await estante(U, 'Escolha dela')
  await dela(U, 'am', 1, 'Meu sérum', 'usuaria', item, { nivel: 'forte', texto: 'Aviso da trava.' })
  await lote(U, MANHA, [{ colecao_item_id: item, tipo: 'sensivel', texto: 'Leve.', nivel: 'leve' }])
  const s = (await passos(U, 'am')).find((x) => x.nome === 'Meu sérum')
  confere('continua forte, com o texto da trava', s?.aviso_nivel === 'forte' && s?.aviso_texto === 'Aviso da trava.', JSON.stringify(s))
}

console.log('a trava continua valendo')
{
  const U = await conta('pregnant')
  const RET = '00000000-0000-0000-0000-00000000e7e7'
  await db.query(`insert into produtos (id, marca, nome, categoria, ativos_principais, seguro_gestante) values ($1, 'X', 'Retinol 1%', 'serum', '{retinoide}', false)`, [RET])
  await lote(U, [motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Hidratante Leve', { produto: { produto_id: RET } })])
  const h = (await passos(U, 'pm')).find((x) => x.nome === 'Hidratante Leve')
  confere('produto contraindicado do motor sai do passo', !!h && !h.colecao_item_id, JSON.stringify(h))
}

console.log('dupla limpeza do motor')
{
  const U = await conta()
  await dela(U, 'pm', 1, 'Água Micelar')
  await lote(U, [motor('pm', 'Demaquilante Suave'), motor('pm', 'Gel de Limpeza Suave'), motor('pm', 'Hidratante Leve')])
  confere('demaquilante e limpeza ficam; a micelar dela (sem produto) dá lugar ao demaquilante',
    JSON.stringify(await nomes(U, 'pm')) === JSON.stringify(['Demaquilante Suave', 'Gel de Limpeza Suave', 'Hidratante Leve']), JSON.stringify(await nomes(U, 'pm')))
}

console.log('dois passos dela com produto para o mesmo passo do motor')
{
  const U = await conta()
  const a = await estante(U, 'Creme A'), b = await estante(U, 'Creme B')
  await dela(U, 'am', 1, 'Hidratante A', 'usuaria', a)
  await dela(U, 'am', 2, 'Hidratante B', 'usuaria', b)
  await lote(U, MANHA)
  confere('o primeiro troca o do motor; o segundo fica como dela (escolha dela)',
    JSON.stringify(await nomes(U, 'am')) === JSON.stringify(['Gel de Limpeza Suave', 'Tônico Calmante', 'Hidratante A', 'Hidratante B', 'Protetor Solar']),
    JSON.stringify(await nomes(U, 'am')))
}

console.log('lote antigo e compra (rotina_com_preservados de 2 argumentos)')
{
  const U = await conta()
  const item = await estante(U, 'Hydro Boost')
  await dela(U, 'am', 1, 'Hidratante', 'usuaria', item)
  await dela(U, 'am', 2, 'Tônico da vó')
  const r = (await um(`select rotina_com_preservados($1, $2::jsonb) as r`, [U, JSON.stringify(MANHA.map((x) => ({ ...x, origem: 'ia_produtos' })))])).r
  confere('mesma regra: o dela troca o hidratante; o tônico sem produto dá lugar ao do motor',
    JSON.stringify(r.map((x) => x.nome)) === JSON.stringify(['Gel de Limpeza Suave', 'Tônico Calmante', 'Hidratante', 'Protetor Solar']), JSON.stringify(r.map((x) => x.nome)))
}

// ── Volta ──────────────────────────────────────────────────────────────────────
console.log('volta')
await db.exec(VOLTA)
confere('funções novas saem', !(await um(`select 1 as x from pg_proc where proname in ('categoria_passo', 'passos_equivalentes')`)))
{
  const U = await conta()
  await dela(U, 'am', 1, 'Hidratante')
  await lote(U, MANHA)
  confere('depois da volta: como antes (os dois hidratantes ficam)', (await nomes(U, 'am')).filter((x) => /hidratante/i.test(x)).length === 2, JSON.stringify(await nomes(U, 'am')))
}

console.log(`\n${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
