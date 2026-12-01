// Teste da migration 20261231140000_rotina_trava_e_versao.sql num Postgres local (PGlite),
// sem tocar em produção. Reproduz o caso de suporte (30/nov/2026) e falha se o bug voltar.
//
// Rodar (PGlite instalado numa pasta FORA do repo):
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite@0.2
//   PGLITE=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/rotina_trava_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const { PGlite } = await import(process.env.PGLITE ?? '@electric-sql/pglite')
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')
const MIGRATION = readFileSync(join(raiz, '20261231140000_rotina_trava_e_versao.sql'), 'utf8')
const RETINOIDE = readFileSync(join(raiz, '20261009130000_minha_rotina_pula_retinoide.sql'), 'utf8')
  .match(/create or replace function public\.passo_tem_retinoide[\s\S]*?\$\$;/)[0]

let falhas = 0, ok = 0
const confere = (nome, cond, extra = '') => {
  if (cond) { ok++; console.log('  ✓', nome) } else { falhas++; console.log('  ✗', nome, extra) }
}

const db = new PGlite()
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table users (id uuid primary key, pregnancy_status text, concerns text[], isotretinoina boolean, allergy_description text);
  create table produtos (id uuid primary key, marca text, nome text, ativos_principais text[], seguro_gestante boolean);
  create table skin_scans (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now());
  create table protocolos (id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id),
    skin_scan_id uuid, rotina_am jsonb not null default '[]', rotina_pm jsonb not null default '[]', dicas text[], updated_at timestamptz default now());
  create table recomendacoes_produtos (id uuid primary key default gen_random_uuid(), user_id uuid unique references users(id),
    scan_id uuid, recomendacao jsonb not null default '[]', created_at timestamptz default now());
  create table product_scans (id uuid primary key default gen_random_uuid(), user_id uuid, produto_marca text, produto_nome text, resultado jsonb);
  create table colecao_produtos (id uuid primary key default gen_random_uuid(), user_id uuid, produto_id uuid, product_scan_id uuid, marca text, nome text);
  create table minha_rotina_passos (id uuid primary key default gen_random_uuid(), user_id uuid not null, periodo text, ordem int,
    nome text, ingrediente text, colecao_item_id uuid, produto_catalogo_id uuid, product_scan_id uuid,
    aviso_nivel text not null default 'nenhum', aviso_texto text);
  ${RETINOIDE}
`)
await db.exec(MIGRATION)
await db.exec(MIGRATION) // idempotente
confere('migration aplica duas vezes', true)

const VIV = '00000000-0000-0000-0000-000000000001'
const OUTRA = '00000000-0000-0000-0000-000000000002'
const ISO = '00000000-0000-0000-0000-000000000003'
const RET = '10000000-0000-0000-0000-000000000001' // produto com retinol
const SUAVE = '10000000-0000-0000-0000-000000000002'
const SAL = '10000000-0000-0000-0000-000000000003'

const passo = (name, ingredient, ativo = null) => ({ name, ingredient, ativo })
const ROTINA_1 = {
  am: [passo('Gel de Limpeza Suave', 'Gel de limpeza suave'), passo('Hidratante Leve', 'Hidratante leve'), passo('Protetor Solar', 'FPS 50')],
  pm: [passo('Gel de Limpeza Suave', 'Gel de limpeza suave'), passo('Sérum de Retinol', 'Sérum de Retinol 0,2% (Ter/Qui/Sáb)', 'retinoide'), passo('Hidratante Reparador', 'Ceramidas')],
}
const nomes = (l) => l.map((s) => s.name)
const eventos = async (uid, tipo) => (await db.query(`select detalhe from rotina_eventos where user_id = $1 and tipo = $2`, [uid, tipo])).rows

await db.query(`insert into produtos values ($1,'The Ordinary','Retinol 0.5%','{retinol,esqualano}',false), ($2,'Principia','Gel GL-02','{glicerina}',true), ($3,'COSRX','BHA','{acido_salicilico}',false)`, [RET, SUAVE, SAL])

// ── Caso de 30/nov às 02:31: conta SEM as respostas do onboarding ainda ─────────
console.log('\nPerfil incompleto (respostas do onboarding ainda não gravadas)')
await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, null, '{}')`, [VIV])
let r = await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm, updated_at) values ($1,$2,$3,'2026-11-30T02:31:47Z') returning rotina_pm`,
  [VIV, JSON.stringify(ROTINA_1.am), JSON.stringify(ROTINA_1.pm)])
confere('retinol NÃO entra com perfil incompleto (opção mais segura)', !nomes(r.rows[0].rotina_pm).includes('Sérum de Retinol'), JSON.stringify(nomes(r.rows[0].rotina_pm)))
confere('básicos continuam', nomes(r.rows[0].rotina_pm).includes('Gel de Limpeza Suave') && nomes(r.rows[0].rotina_pm).includes('Hidratante Reparador'))
let ev = await eventos(VIV, 'trava_contraindicacao')
confere('trava registrada em rotina_eventos, com perfil_incompleto', ev.length === 1 && ev[0].detalhe.perfil_incompleto === true)

// ── Mesmo caso com o perfil "tentando engravidar" ──────────────────────────────
console.log('\nTentando engravidar')
await db.query(`update users set pregnancy_status = 'trying', concerns = '{Acne/espinhas,Oleosidade}' where id = $1`, [VIV])
r = await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1,$2,$3) returning rotina_am, rotina_pm`, [VIV,
  JSON.stringify([passo('Gel de Limpeza com Ácido Salicílico', 'Gel de limpeza com ácido salicílico 2%'), passo('Sérum de Niacinamida', 'Niacinamida 5%', 'niacinamida')]),
  JSON.stringify([passo('Sérum de Adapaleno', 'Adapaleno 0,1%', 'retinoide'), passo('Bakuchiol', 'Bakuchiol (alternativa ao retinol)')])])
confere('adapaleno sai', !nomes(r.rows[0].rotina_pm).includes('Sérum de Adapaleno'))
confere('bakuchiol "alternativa ao retinol" fica', nomes(r.rows[0].rotina_pm).includes('Bakuchiol'))
confere('limpeza com salicílico vira a suave (não some)', nomes(r.rows[0].rotina_am)[0] === 'Gel de Limpeza Suave' && !/salic/i.test(r.rows[0].rotina_am[0].ingredient))
confere('niacinamida fica', nomes(r.rows[0].rotina_am).includes('Sérum de Niacinamida'))

// ── Quem não tem contraindicação: nada muda ────────────────────────────────────
console.log('\nSem contraindicação')
await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'none', '{Rugas}')`, [OUTRA])
r = await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1,$2,$3) returning rotina_pm`, [OUTRA, JSON.stringify(ROTINA_1.am), JSON.stringify(ROTINA_1.pm)])
confere('retinol fica para quem pode usar', nomes(r.rows[0].rotina_pm).includes('Sérum de Retinol'))
confere('nenhum evento de trava', (await eventos(OUTRA, 'trava_contraindicacao')).length === 0)

// ── Conclusão atrasada da compra: rotina mais antiga não vira a atual ──────────
console.log('\nRotina gerada antes não sobrescreve a mais nova')
await db.query(`delete from protocolos where user_id = $1`, [OUTRA])
await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm, gerado_em, updated_at) values ($1,'[]',$2,'2026-11-30T02:31:39Z','2026-11-30T02:31:47Z')`,
  [OUTRA, JSON.stringify([passo('Scan do app', 'nova')])])
await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm, gerado_em, updated_at) values ($1,'[]',$2,'2026-11-30T02:20:54Z','2026-11-30T03:00:45Z')`,
  [OUTRA, JSON.stringify([passo('Pré-gerada na compra', 'antiga')])])
r = await db.query(`select rotina_pm from protocolos where user_id = $1 order by updated_at desc limit 1`, [OUTRA])
confere('a atual continua a do scan do app', r.rows[0].rotina_pm[0].name === 'Scan do app', r.rows[0].rotina_pm[0].name)
confere('as duas ficam no histórico', (await db.query(`select count(*)::int n from protocolos where user_id = $1`, [OUTRA])).rows[0].n === 2)
confere('evento rotina_antiga_preservada', (await eventos(OUTRA, 'rotina_antiga_preservada')).length === 1)
// App antigo (sem gerado_em) gravando 30 min depois: vira a atual, mas o monitor registra.
await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm, updated_at) values ($1,'[]','[]','2026-11-30T03:01:00Z')`, [OUTRA])
ev = await eventos(OUTRA, 'rotina_sobrescrita_2h')
confere('monitor: rotina trocada em menos de 2 h', ev.length >= 1 && Number(ev[ev.length - 1].detalhe.minutos) === 29, JSON.stringify(ev))

// ── Recomendados ───────────────────────────────────────────────────────────────
console.log('\nRecomendados')
r = await db.query(`insert into recomendacoes_produtos (user_id, recomendacao) values ($1,$2) returning recomendacao`, [VIV, JSON.stringify([
  { passo: 'Sérum de Retinol', periodo: 'pm', produtos: [{ produto_id: RET, principal: true }] },
  { passo: 'Gel de Limpeza', periodo: 'am+pm', produtos: [{ produto_id: SAL, principal: true }, { produto_id: SUAVE, principal: false }] },
])])
const rec = r.rows[0].recomendacao
confere('passo só com retinol fica sem produto', rec[0].sem_produto === true && rec[0].produtos.length === 0)
confere('BHA sai e o suave vira o principal', rec[1].produtos.length === 1 && rec[1].produtos[0].produto_id === SUAVE && rec[1].produtos[0].principal === true)
r = await db.query(`insert into recomendacoes_produtos (user_id, recomendacao) values ($1,$2) returning recomendacao`, [OUTRA, JSON.stringify([
  { passo: 'Sérum de Retinol', periodo: 'pm', produtos: [{ produto_id: RET, principal: true }] }])])
confere('quem pode usar mantém o retinol recomendado', r.rows[0].recomendacao[0].produtos.length === 1)

// ── Minha rotina ───────────────────────────────────────────────────────────────
console.log('\nMinha rotina')
const col = (await db.query(`insert into colecao_produtos (user_id, produto_id, marca, nome) values ($1,$2,'The Ordinary','Retinol 0.5%') returning id`, [VIV, RET])).rows[0].id
r = await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',2,'Hidratante Leve','Hidratante',$2) returning colecao_item_id, aviso_nivel`, [VIV, col])
confere('sistema: produto com retinol sai do passo', r.rows[0].colecao_item_id === null)
r = await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente) values ($1,'pm',3,'Sérum de Retinol','Retinol 0,2%') returning id`, [VIV])
confere('sistema: passo de retinol não entra', r.rows.length === 0)
const scan = (await db.query(`insert into product_scans (user_id, produto_marca, produto_nome, resultado) values ($1,'Kokeshi','Sérum Booster',$2) returning id`,
  [VIV, JSON.stringify({ produto: { ativos_detectados: ['Ácido Glicólico', 'Retinol'] } })])).rows[0].id
r = await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, product_scan_id) values ($1,'pm',4,'Sérum','Sérum',$2) returning product_scan_id`, [VIV, scan])
confere('sistema: produto escaneado com retinol sai', r.rows[0].product_scan_id === null)
// Escolha dela pelo app (papel authenticated): fica, com aviso forte.
await db.exec(`select set_config('request.jwt.claims', '{"role":"authenticated"}', false)`)
r = await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',5,'Sérum','Sérum',$2) returning colecao_item_id, aviso_nivel`, [VIV, col])
confere('app: escolha dela fica, com aviso forte', r.rows[0].colecao_item_id === col && r.rows[0].aviso_nivel === 'forte')
// Perfil só incompleto: a escolha dela fica SEM aviso (seria falso dizer que não é indicado).
const INC = '00000000-0000-0000-0000-000000000004'
await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, null, '{}')`, [INC])
const colInc = (await db.query(`insert into colecao_produtos (user_id, produto_id, marca, nome) values ($1,$2,'The Ordinary','Retinol 0.5%') returning id`, [INC, RET])).rows[0].id
r = await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',1,'Sérum','Sérum',$2) returning colecao_item_id, aviso_nivel`, [INC, colInc])
confere('app + perfil só incompleto: fica e sem aviso', r.rows[0].colecao_item_id === colInc && r.rows[0].aviso_nivel === 'nenhum')
await db.exec(`select set_config('request.jwt.claims', '', false)`)
r = await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, ingrediente, colecao_item_id) values ($1,'pm',2,'Hidratante','Hidratante',$2) returning colecao_item_id`, [INC, colInc])
confere('sistema + perfil incompleto: produto com retinol sai (opção segura)', r.rows[0].colecao_item_id === null)

// ── Isotretinoína: só básicos ──────────────────────────────────────────────────
console.log('\nIsotretinoína')
await db.query(`insert into users (id, pregnancy_status, concerns, isotretinoina) values ($1,'none','{Acne/espinhas}',true)`, [ISO])
r = await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1,$2,'[]') returning rotina_am`, [ISO,
  JSON.stringify([passo('Gel de Limpeza Suave', 'Suave'), passo('Sérum de Niacinamida', 'Niacinamida', 'niacinamida'), passo('Hidratante Leve', 'Ceramidas'), passo('Protetor Solar', 'FPS 50')])])
confere('tratamento sai, básicos ficam', JSON.stringify(nomes(r.rows[0].rotina_am)) === JSON.stringify(['Gel de Limpeza Suave', 'Hidratante Leve', 'Protetor Solar']), JSON.stringify(nomes(r.rows[0].rotina_am)))

// ── Alergia declarada ──────────────────────────────────────────────────────────
console.log('\nAlergia declarada')
await db.query(`update users set allergy_description = 'Tive reação a ácido salicílico' where id = $1`, [OUTRA])
r = await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1,$2,'[]') returning rotina_am`, [OUTRA,
  JSON.stringify([passo('Sérum de Ácido Salicílico', 'Ácido salicílico 2%', 'salicilico'), passo('Sérum de Retinol', 'Retinol', 'retinoide')])])
confere('o ativo da alergia sai, o resto fica', JSON.stringify(nomes(r.rows[0].rotina_am)) === JSON.stringify(['Sérum de Retinol']), JSON.stringify(nomes(r.rows[0].rotina_am)))

// ── Permissões ─────────────────────────────────────────────────────────────────
console.log('\nPermissões')
await db.exec('set role authenticated')
let negado = false
try { await db.query('select * from rotina_eventos') } catch { negado = true }
confere('app não lê rotina_eventos', negado)
negado = false
try { await db.query(`select * from perfil_seguranca($1)`, [VIV]) } catch { negado = true }
confere('app não chama perfil_seguranca', negado)
await db.exec('reset role')

console.log(`\n${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
