// Teste da migration 20261231330000 (users.modo_rotina) num Postgres local (PGlite), sem tocar
// em produção. Rodar:
//   PGLITE=supabase/tests/pglite/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/users_modo_rotina_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
const AQUI = dirname(fileURLToPath(import.meta.url))
const { PGlite } = await import(resolve(process.env.PGLITE ?? '@electric-sql/pglite'))
const NOVA = readFileSync(join(AQUI, '..', 'migrations', '20261231330000_users_modo_rotina.sql'), 'utf8')
const VOLTA = readFileSync(join(AQUI, '..', 'rollback', '20261231330000_users_modo_rotina_volta.sql'), 'utf8')
let f = 0; const ok = (n, c, x = '') => { console.log(c ? '  ✓' : '  ✗', n, c ? '' : x); if (!c) f++ }
const falha = async (sql, p) => { try { await db.query(sql, p); return false } catch { return true } }
const db = new PGlite()
await db.exec(`create table public.users (id uuid primary key, pregnancy_status text, concerns text[]);`)
const A = '00000000-0000-0000-0000-0000000000e1', B = '00000000-0000-0000-0000-0000000000e2'
await db.query(`insert into users values ($1,'none','{Acne}'), ($2,null,'{}')`, [A, B])
await db.exec(NOVA); await db.exec(NOVA); ok('migration aplica duas vezes', true)
let r = (await db.query(`select id, modo_rotina from users order by id`)).rows
ok('contas existentes ficam com null (como hoje)', r.every((x) => x.modo_rotina === null), JSON.stringify(r))
ok('dados antigos intactos', (await db.query(`select pregnancy_status from users where id=$1`, [A])).rows[0].pregnancy_status === 'none')
for (const v of ['casa', 'misto', 'zero']) {
  await db.query(`update users set modo_rotina=$2 where id=$1`, [A, v])
  ok(`aceita '${v}'`, (await db.query(`select modo_rotina from users where id=$1`, [A])).rows[0].modo_rotina === v)
}
ok('aceita voltar para null', !(await falha(`update users set modo_rotina=null where id=$1`, [A])))
ok("recusa 'Casa' (maiúscula)", await falha(`update users set modo_rotina='Casa' where id=$1`, [A]))
ok("recusa ''", await falha(`update users set modo_rotina='' where id=$1`, [A]))
ok("recusa 'outro'", await falha(`update users set modo_rotina='outro' where id=$1`, [A]))
ok('conta nova sem o campo nasce com null', (await db.query(`insert into users (id) values (gen_random_uuid()) returning modo_rotina`)).rows[0].modo_rotina === null)
const n = (await db.query(`select count(*)::int n from pg_constraint where conname='users_modo_rotina_check'`)).rows[0].n
ok('uma checagem só, mesmo aplicando duas vezes', n === 1, String(n))
await db.query(`update users set modo_rotina='misto' where id=$1`, [A])
await db.exec(VOLTA); await db.exec(VOLTA)
const col = (await db.query(`select 1 from information_schema.columns where table_name='users' and column_name='modo_rotina'`)).rows
ok('volta remove a coluna (duas vezes sem erro)', col.length === 0)
ok('volta mantém o resto', (await db.query(`select count(*)::int n from users`)).rows[0].n === 3)
console.log(f ? `FALHOU ${f}` : 'TUDO OK'); process.exit(f ? 1 : 0)
