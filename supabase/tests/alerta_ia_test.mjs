// Teste da migration 20261231290000_alerta_ia_sem_credito.sql num Postgres local (PGlite),
// sem tocar em produção. O push (net.http_post) é trocado por uma tabela que guarda o envio.
//   PGLITE=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/alerta_ia_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const { PGlite } = await import(process.env.PGLITE ?? '@electric-sql/pglite')
const MIGRATION = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations',
  '20261231290000_alerta_ia_sem_credito.sql'), 'utf8')

let falhas = 0, ok = 0
const confere = (nome, cond, extra = '') => {
  if (cond) { ok++; console.log('  ✓', nome) } else { falhas++; console.log('  ✗', nome, extra) }
}

const db = new PGlite()
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema net;
  create table net.enviados (url text, body jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as
    $$ insert into net.enviados values (url, body); select 1::bigint $$;
  create table users (id uuid primary key, push_token text);
  create table erros_app (id uuid primary key default gen_random_uuid(), criado_em timestamptz not null default now(),
    sessao uuid not null, user_id uuid, tela text not null, nome text, mensagem text, stack text, versao text,
    build text, plataforma text, assinatura text);
  create table anthropic_contas (id int primary key, sem_credito_em timestamptz, ultimo_erro text);
  insert into users values ('00000000-0000-0000-0000-000000000001', 'ExponentPushToken[a]'),
    ('00000000-0000-0000-0000-000000000002', 'simulator-token'),
    ('00000000-0000-0000-0000-000000000003', null);
  insert into anthropic_contas values (1, null, null), (2, null, null);
`)
await db.exec(MIGRATION)
await db.exec(MIGRATION) // idempotente
await db.exec(`insert into alertas_ia_destinos (user_id) values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'), ('00000000-0000-0000-0000-000000000003')`)

const um = async (sql) => (await db.query(sql)).rows[0]
const pushes = async () => (await um(`select count(*)::int n from net.enviados`)).n
const erros = async () => (await um(`select count(*)::int n from erros_app where nome = 'ia_sem_credito'`)).n

console.log('OpenAI sem cota')
confere('1º aviso sai', (await um(`select alertar_ia('openai', 'HTTP 429 insufficient_quota') v`)).v === true)
confere('push só para quem tem token de verdade', (await um(`select jsonb_array_length(body) n from net.enviados`)).n === 1)
confere('grava em erros_app', await erros() === 1)
confere('2º aviso em menos de 2 h não sai', (await um(`select alertar_ia('openai', 'de novo') v`)).v === false)
confere('sem push nem erro repetidos', await pushes() === 1 && await erros() === 1)
await db.exec(`update alertas_ia_enviados set enviado_em = now() - interval '3 hours' where chave = 'openai'`)
confere('depois de 2 h avisa de novo', (await um(`select alertar_ia('openai', 'ainda sem cota') v`)).v === true && await pushes() === 2)

console.log('OpenAI voltou')
confere('avisa que voltou', (await um(`select alertar_ia_voltou('openai') v`)).v === true && await pushes() === 3)
confere('não repete o "voltou"', (await um(`select alertar_ia_voltou('openai') v`)).v === false && await pushes() === 3)
confere('caiu de novo logo depois: avisa', (await um(`select alertar_ia('openai', 'caiu de novo') v`)).v === true && await pushes() === 4)
confere('"voltou" sem queda avisada não manda nada', (await um(`select alertar_ia_voltou('anthropic', '9') v`)).v === false)

console.log('Anthropic (gatilho)')
await db.exec(`update anthropic_contas set sem_credito_em = now(), ultimo_erro = 'sem_credito: credit balance too low' where id = 2`)
confere('conta marcada sem crédito avisa', await pushes() === 5 &&
  (await um(`select mensagem from erros_app order by criado_em desc, mensagem limit 1`)) !== undefined)
confere('chave por conta', (await um(`select count(*)::int n from alertas_ia_enviados where chave = 'anthropic:2'`)).n === 1)
await db.exec(`update anthropic_contas set sem_credito_em = now() + interval '1 minute' where id = 2`)
confere('outra instância marca de novo: sem push repetido', await pushes() === 5)
await db.exec(`update anthropic_contas set ultimo_erro = 'x' where id = 1`)
confere('update sem sem_credito_em não avisa', await pushes() === 5)
await db.exec(`update anthropic_contas set sem_credito_em = null where id = 2`)
confere('recarregou (null) não avisa', await pushes() === 5)
await db.exec(`drop function public.alertar_ia_push(text, text)`)
await db.exec(`update anthropic_contas set sem_credito_em = now() where id = 1`)
confere('alerta quebrado não impede marcar a conta', (await um(`select sem_credito_em is not null v from anthropic_contas where id = 1`)).v === true)

console.log(`\n${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
