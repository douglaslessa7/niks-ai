// Teste do conserto do "Completar perfil" (1.71 (2), 15/dez/2026) num Postgres local (PGlite), sem
// tocar em produção. Reproduz o erro da 1.70 e prova que o caminho novo grava.
//   deno test --no-lock --no-config --no-check -A supabase/tests/completar_perfil_test.ts
// (PGLITE aponta para o pglite instalado em supabase/tests/pglite; padrão abaixo.)
import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { gravarCamposDoPerfil, type ClientePerfil } from '../../lib/gravarPerfil.ts';

const PGLITE = Deno.env.get('PGLITE') ??
  new URL('./pglite/node_modules/@electric-sql/pglite/dist/index.js', import.meta.url).href;
const { PGlite } = await import(PGLITE);

const COM_LINHA = '00000000-0000-0000-0000-0000000000a1';
const SEM_LINHA = '00000000-0000-0000-0000-0000000000a2';

// Banco com a restrição que importa: `users.email` NOT NULL (igual a produção).
async function banco() {
  const db = new PGlite();
  await db.exec(`create table users (id uuid primary key, email text not null, pregnancy_status text,
    concerns text[], tipo_pele text, idade int, isotretinoina boolean)`);
  await db.query(`insert into users (id, email) values ($1, 'conta@teste')`, [COM_LINHA]);
  return db;
}

// Mesmo SQL que o PostgREST gera para `.upsert(obj)` (como a 1.70 gravava).
async function upsertComoNa170(db: any, obj: Record<string, unknown>) {
  const cols = Object.keys(obj);
  const sets = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  await db.query(
    `insert into users (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})
     on conflict (id) do update set ${sets}`,
    cols.map((c) => obj[c]),
  );
}

// Cliente que traduz `.from('users').update(c).eq('id', v).select('id')` para SQL, como o PostgREST.
function cliente(db: any): ClientePerfil {
  return {
    from: () => ({
      update: (campos) => ({
        eq: (_c, v) => ({
          select: async () => {
            const cols = Object.keys(campos);
            try {
              const r = await db.query(
                `update users set ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} where id = $${cols.length + 1} returning id`,
                [...cols.map((c) => campos[c]), v],
              );
              return { data: r.rows, error: null };
            } catch (e) {
              return { data: null, error: e };
            }
          },
        }),
      }),
    }),
  };
}

const RESPOSTAS = { pregnancy_status: 'none', concerns: ['Acne/espinhas'], isotretinoina: false };

Deno.test('1.70: upsert só com id e respostas falha com "null value in column email"', async () => {
  const db = await banco();
  await assertRejects(() => upsertComoNa170(db, { id: COM_LINHA, ...RESPOSTAS }), Error, 'null value in column "email"');
  const r = await db.query(`select pregnancy_status from users where id = $1`, [COM_LINHA]);
  assertEquals((r.rows[0] as any).pregnancy_status, null);
});

Deno.test('1.71 (2): update grava as respostas e mantém o e-mail', async () => {
  const db = await banco();
  await gravarCamposDoPerfil(cliente(db), COM_LINHA, RESPOSTAS);
  const r = (await db.query(`select email, pregnancy_status, concerns, isotretinoina from users where id = $1`, [COM_LINHA])).rows[0] as any;
  assertEquals(r.pregnancy_status, 'none');
  assertEquals(r.concerns, ['Acne/espinhas']);
  assertEquals(r.isotretinoina, false);
  assertEquals(r.email, 'conta@teste');
});

Deno.test('1.71 (2): conta sem linha em users dá erro e não cria linha', async () => {
  const db = await banco();
  await assertRejects(() => gravarCamposDoPerfil(cliente(db), SEM_LINHA, RESPOSTAS), Error, 'sem linha');
  const r = await db.query(`select count(*)::int as n from users where id = $1`, [SEM_LINHA]);
  assert((r.rows[0] as any).n === 0);
});
