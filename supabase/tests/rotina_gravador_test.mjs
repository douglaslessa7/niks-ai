// Teste da migration 20261231170000_rotina_gravador_unico.sql (gravador único da Minha rotina)
// num Postgres local (PGlite), sem tocar em produção.
//
// Rodar (PGlite instalado numa pasta FORA do repo):
//   mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite@0.3.14
//   PGLITE=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/rotina_gravador_test.mjs
//
// Casos: v0 de quem já tem rotina; geração dupla em menos de 1 minuto; lote depois de edição
// manual (vira proposta; aplicar a proposta); lote sem edição (aplica e preserva os passos dela);
// compra atrasada com scan antigo (proposta) e sem rotina (aplica direto); chat com passo barrado
// e com base velha; lote antigo pela build antiga; build antiga não recebe proposta; "Manter a
// atual"; marca da estante; chave desligada (funções de antes); conta apagada; volta completa.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const { PGlite } = await import(process.env.PGLITE ?? '@electric-sql/pglite')
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')
const ler = (f) => readFileSync(join(raiz, f), 'utf8')
const fn = (arquivo, nome) => ler(arquivo).match(new RegExp(`create or replace function public\\.${nome}[\\s\\S]*?\\$\\$;`, 'i'))[0]
const TRAVA = ler('20261231140000_rotina_trava_e_versao.sql')
const MIGRATION = ler('20261231170000_rotina_gravador_unico.sql')
const VOLTA = readFileSync(join(raiz, '..', 'rollback', '20261231170000_rotina_gravador_unico_volta.sql'), 'utf8')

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

// Rotina de antes da migration (vira a v0).
const ANTIGA = '00000000-0000-0000-0000-0000000000a1'
await db.query(`insert into users (id, pregnancy_status, concerns, minha_rotina_criada_em) values ($1, 'not_pregnant', '{acne}', now() - interval '10 days')`, [ANTIGA])
await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem, updated_at) values
  ($1,'am',1,'Limpeza','ideal', now() - interval '10 days'), ($1,'am',2,'Protetor Solar','ideal', now() - interval '10 days')`, [ANTIGA])

// Estante de antes: uma foto de lote e um scan avulso.
const FOTO = (await db.query(`insert into product_scans (user_id, client_scan_id) values ($1, 'lote:x:1') returning id`, [ANTIGA])).rows[0].id
const AVULSO = (await db.query(`insert into product_scans (user_id) values ($1) returning id`, [ANTIGA])).rows[0].id
await db.query(`insert into colecao_produtos (user_id, product_scan_id, nome, origem) values ($1, $2, 'Da foto', 'scan'), ($1, $3, 'Do scan', 'scan')`, [ANTIGA, FOTO, AVULSO])

let t0 = Date.now()
await db.exec(MIGRATION)
const msMigration = Date.now() - t0
await db.exec(MIGRATION) // idempotente
confere('migration aplica duas vezes', true)
confere('entra com a chave em "contas" e sem ninguém', (await db.query(`select gravador, contas from rotina_config`)).rows[0].gravador === 'contas')
{
  const m = (await db.query(`select nome, marcado_em from colecao_produtos where user_id = $1 order by nome`, [ANTIGA])).rows
  confere('foto de lote ganha marcado_em; scan avulso não', m[0].nome === 'Da foto' && !!m[0].marcado_em && !m[1].marcado_em, JSON.stringify(m))
}

// ── Chave desligada para a conta: tudo como antes ─────────────────────────────
console.log('chave desligada (funções de antes)')
{
  const U = '00000000-0000-0000-0000-0000000000a2'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`)
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [U, JSON.stringify([{ periodo: 'am', nome: 'Limpeza' }, { periodo: 'am', nome: 'Protetor' }])])
  await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem) values ($1, 'pm', 1, 'Meu passo', 'usuaria')`, [U])
  const lote = (await db.query(`insert into rotina_lotes (user_id, aceita_proposta) values ($1, true) returning id`, [U])).rows[0].id
  const n = (await db.query(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [lote, JSON.stringify([{ periodo: 'am', nome: 'Sabonete' }])])).rows[0].n
  await db.query(`select set_config('request.jwt.claims', '', false)`)
  const p = (await db.query(`select nome from minha_rotina_passos where user_id = $1`, [U])).rows.map((x) => x.nome)
  confere('lote de antes: troca tudo, inclusive o passo dela', n === 1 && p.join() === 'Sabonete', p.join())
  confere('sem versão nova (só bookkeeping)', (await db.query(`select count(*)::int as n from rotina_versoes where user_id = $1`, [U])).rows[0].n === 0)
  const e = (await db.query(`select alterada_por from rotina_estado where user_id = $1`, [U])).rows[0]
  confere('gravação do sistema fora da aplicar_rotina conta como "sistema"', e?.alterada_por === 'sistema', JSON.stringify(e))
}

await db.exec(`update rotina_config set gravador = 'todas' where id = 1`)

const um = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const todos = async (sql, p = []) => (await db.query(sql, p)).rows
const passos = (uid) => todos(`select id, periodo, ordem, nome, origem, colecao_item_id from minha_rotina_passos where user_id = $1 order by periodo, ordem`, [uid])
const eventos = (uid, tipo) => todos(`select detalhe from rotina_eventos where user_id = $1 and tipo = $2 order by criado_em`, [uid, tipo])
const versoes = (uid) => todos(`select id, status, origem, revisao from rotina_versoes where user_id = $1 order by criada_em, revisao nulls last`, [uid])
const estado = (uid) => um(`select * from rotina_estado where user_id = $1`, [uid])

const passoMotor = (periodo, nome, i, extra = {}) => ({ periodo, nome, ingrediente: nome, instrucao: 'Use.', passo_ideal: { periodo, indice: i, nome }, ...extra })
const MOTOR = [passoMotor('am', 'Gel de Limpeza', 0), passoMotor('am', 'Hidratante', 1), passoMotor('am', 'Protetor Solar', 2),
  passoMotor('pm', 'Gel de Limpeza', 0), passoMotor('pm', 'Hidratante', 1)]

// ── v0 ───────────────────────────────────────────────────────────────────────
console.log('v0')
{
  const v = await versoes(ANTIGA)
  confere('quem já tinha rotina ganha a v0', v.length === 1 && v[0].origem === 'v0' && v[0].status === 'aplicada', JSON.stringify(v))
  const e = await estado(ANTIGA)
  confere('estado na revisão 1, apontando para a v0', e && Number(e.revisao) === 1 && e.versao_id === v[0].id)
  confere('nenhum passo apagado', (await passos(ANTIGA)).length === 2)
}

// ── Geração dupla em menos de 1 minuto ─────────────────────────────────────────
console.log('geração dupla em menos de 1 minuto')
{
  const U = '00000000-0000-0000-0000-0000000000b1'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1, '[{"name":"Limpeza"},{"name":"Protetor Solar"}]', '[{"name":"Limpeza"}]')`, [U])
  await papel('service_role')
  const n1 = (await um(`select montar_minha_rotina_v2($1, $2::jsonb) as n`, [U, JSON.stringify(MOTOR)])).n
  // A segunda geração chega segundos depois, com outra rotina.
  const OUTRA = [passoMotor('am', 'Sérum Calmante', 0), passoMotor('pm', 'Óleo', 0)]
  const n2 = (await um(`select montar_minha_rotina_v2($1, $2::jsonb) as n`, [U, JSON.stringify(OUTRA)])).n
  await papel('authenticated', U)
  const n3 = (await um(`select criar_minha_rotina() as n`)).n
  await papel(null)
  const p = await passos(U)
  confere('a primeira cria a rotina inteira', n1 === 5 && p.length === 5, `n1=${n1} passos=${p.length}`)
  confere('a segunda não troca a rotina (só completaria produto)', n2 === 0 && !p.some((x) => x.nome === 'Sérum Calmante'))
  confere('criar_minha_rotina depois não cria por cima', n3 === 0)
  const v = await versoes(U)
  confere('uma só versão aplicada', v.filter((x) => x.status === 'aplicada').length === 1, JSON.stringify(v))
  confere('nenhuma rotina_substituida', (await eventos(U, 'rotina_substituida')).length === 0)
}

// ── Lote depois de edição manual ───────────────────────────────────────────────
console.log('lote depois de edição manual')
const DELA = '00000000-0000-0000-0000-0000000000c1'
let loteEditado
{
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [DELA])
  await papel('service_role')
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [DELA, JSON.stringify(MOTOR)])
  await db.query(`update rotina_estado set alterada_em = now() - interval '3 days', mudanca_em = now() - interval '3 days' where user_id = $1`, [DELA])
  // Ela envia o lote…
  loteEditado = (await um(`insert into rotina_lotes (user_id, criado_em, aceita_proposta) values ($1, now() - interval '1 minute', true) returning id`, [DELA])).id
  // …e, enquanto ele processa, cria um passo no app.
  await papel('authenticated', DELA)
  const revAntes = Number((await estado(DELA)).revisao)
  await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem) values ($1, 'pm', 3, 'Meu Óleo de Rosa Mosqueta', 'usuaria')`, [DELA])
  confere('a edição pelo app sobe a revisão', Number((await estado(DELA)).revisao) === revAntes + 1)
  const antes = await passos(DELA)

  await papel('service_role')
  const LOTE = [passoMotor('am', 'Sabonete Facial', 0), passoMotor('am', 'Protetor FPS 50', 1), passoMotor('pm', 'Sabonete Facial', 0)]
  const n = (await um(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [loteEditado, JSON.stringify(LOTE)])).n
  const l = await um(`select rotina_status, versao_id, aplicado_em from rotina_lotes where id = $1`, [loteEditado])
  confere('o lote vira PROPOSTA', l.rotina_status === 'proposta' && l.versao_id && !l.aplicado_em, JSON.stringify(l))
  confere('a rotina dela não muda', n === 0 && JSON.stringify(await passos(DELA)) === JSON.stringify(antes))
  confere('evento rotina_proposta', (await eventos(DELA, 'rotina_proposta')).length === 1)

  // Ela aplica a proposta pelo app.
  await papel('authenticated', DELA)
  const r = (await um(`select aplicar_proposta($1) as r`, [l.versao_id])).r
  await papel(null)
  const p = await passos(DELA)
  confere('aplicar a proposta troca a rotina', r.status === 'aplicada' && p.some((x) => x.nome === 'Sabonete Facial'), JSON.stringify(r))
  confere('o passo que ela criou continua (paliativo)', p.some((x) => x.nome === 'Meu Óleo de Rosa Mosqueta' && x.origem === 'usuaria'))
  const ev = await eventos(DELA, 'rotina_substituida')
  confere('rotina_substituida com origem e minutos', ev.length === 1 && ev[0].detalhe.origem === 'proposta'
    && ev[0].detalhe.origem_anterior === 'edicao' && typeof ev[0].detalhe.minutos_desde_anterior === 'number', JSON.stringify(ev))
  confere('o lote fica marcado como aplicado', (await um(`select rotina_status from rotina_lotes where id = $1`, [loteEditado])).rotina_status === 'aplicada')
}

// ── Lote sem edição: aplica direto e preserva os passos dela e do chat ─────────
console.log('lote sem edição')
{
  const U = '00000000-0000-0000-0000-0000000000c2'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await papel('service_role')
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [U, JSON.stringify(MOTOR)])
  await papel('authenticated', U)
  const meu = (await um(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem) values ($1, 'am', 4, 'Meu Sérum', 'usuaria') returning id`, [U])).id
  await papel('service_role')
  await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem) values ($1, 'pm', 3, 'Passo do Chat', 'chat')`, [U])
  await db.query(`update rotina_estado set mudanca_em = now() - interval '1 hour', alterada_em = now() - interval '1 hour' where user_id = $1`, [U])
  const lote = (await um(`insert into rotina_lotes (user_id) values ($1) returning id`, [U])).id
  const LOTE = [passoMotor('am', 'Sabonete Facial', 0), passoMotor('am', 'Protetor FPS 50', 1), passoMotor('pm', 'Sabonete Facial', 0)]
  const n = (await um(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [lote, JSON.stringify(LOTE)])).n
  await papel(null)
  const p = await passos(U)
  const am = p.filter((x) => x.periodo === 'am').map((x) => x.nome)
  confere('aplica direto', n === 5 && (await um(`select rotina_status from rotina_lotes where id = $1`, [lote])).rotina_status === 'aplicada', `n=${n}`)
  confere('o passo dela fica, com o mesmo id, antes do protetor', JSON.stringify(am) === JSON.stringify(['Sabonete Facial', 'Meu Sérum', 'Protetor FPS 50'])
    && p.some((x) => x.id === meu), JSON.stringify(am))
  confere('o passo do chat fica', p.some((x) => x.nome === 'Passo do Chat' && x.origem === 'chat'))
  confere('os passos do lote saem como ia_produtos', p.filter((x) => x.nome === 'Sabonete Facial').every((x) => x.origem === 'ia_produtos'))
  confere('os passos antigos da ideal saem', !p.some((x) => x.nome === 'Hidratante'))
  confere('cópia em minha_rotina_backup', !!(await um(`select 1 as x from minha_rotina_backup where user_id = $1`, [U])))
}

// ── Compra atrasada com scan antigo ────────────────────────────────────────────
console.log('compra atrasada com scan antigo')
{
  const U = '00000000-0000-0000-0000-0000000000d1'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await papel('service_role')
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [U, JSON.stringify(MOTOR)])
  // Ela mexeu na rotina ontem; as fotos da fila da compra são de 5 dias atrás.
  await db.query(`update rotina_estado set mudanca_em = now() - interval '1 day', alterada_em = now() - interval '1 day' where user_id = $1`, [U])
  const lote = (await um(`insert into rotina_lotes (user_id, base_em, aceita_proposta) values ($1, now() - interval '5 days', true) returning id`, [U])).id
  const n = (await um(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [lote, JSON.stringify([passoMotor('am', 'Sabonete Facial', 0)])])).n
  const l = await um(`select rotina_status, versao_id from rotina_lotes where id = $1`, [lote])
  const v = await um(`select origem, status from rotina_versoes where id = $1`, [l.versao_id])
  confere('vira proposta de origem compra', n === 0 && l.rotina_status === 'proposta' && v.origem === 'compra', JSON.stringify({ l, v }))
  confere('a rotina dela continua', (await passos(U)).length === 5)

  // Sem rotina ainda: a primeira rotina da compra é aplicada direto, mesmo com base antiga.
  const NOVA = '00000000-0000-0000-0000-0000000000d2'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [NOVA])
  const l2 = (await um(`insert into rotina_lotes (user_id, base_em, aceita_proposta) values ($1, now() - interval '5 days', true) returning id`, [NOVA])).id
  const n2 = (await um(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [l2, JSON.stringify([passoMotor('am', 'Sabonete Facial', 0)])])).n
  await papel(null)
  confere('sem rotina: aplica direto', n2 === 1 && (await um(`select rotina_status from rotina_lotes where id = $1`, [l2])).rotina_status === 'aplicada')
  confere('e marca minha_rotina_criada_em', !!(await um(`select minha_rotina_criada_em from users where id = $1`, [NOVA])).minha_rotina_criada_em)
}

// ── Chat com passo barrado ─────────────────────────────────────────────────────
console.log('chat com passo barrado')
{
  const U = '00000000-0000-0000-0000-0000000000e1'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'pregnant', '{acne}')`, [U])
  await papel('service_role')
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [U, JSON.stringify(MOTOR)])
  const e0 = await estado(U)
  const atuais = await passos(U)
  // O chat pede, à noite: manter tudo e acrescentar um sérum de retinol e um de niacinamida.
  const lista = [
    ...atuais.filter((x) => x.periodo === 'am').map((x) => ({ id: x.id })),
    ...atuais.filter((x) => x.periodo === 'pm').map((x) => ({ id: x.id })),
    { periodo: 'pm', nome: 'Sérum de Retinol', ingrediente: 'Retinol 0,3%', origem: 'chat' },
    { periodo: 'pm', nome: 'Sérum de Niacinamida', ingrediente: 'Niacinamida 5%', origem: 'chat' },
  ]
  const r = (await um(`select aplicar_rotina($1, $2::jsonb, 'chat', $3, null, 'recusar') as r`, [U, JSON.stringify(lista), e0.revisao])).r
  const p = await passos(U)
  confere('aplica o que pode', r.status === 'aplicada' && r.pedidos === 7 && r.gravados === 6, JSON.stringify(r))
  confere('devolve o passo barrado', r.barrados.length === 1 && r.barrados[0].nome === 'Sérum de Retinol', JSON.stringify(r.barrados))
  confere('retinol não entra; niacinamida entra', !p.some((x) => /retinol/i.test(x.nome)) && p.some((x) => x.nome === 'Sérum de Niacinamida'))
  confere('os passos que ficaram mantêm o id', atuais.every((a) => p.some((x) => x.id === a.id)))
  confere('ordem sem buraco', p.filter((x) => x.periodo === 'pm').map((x) => x.ordem).join() === '1,2,3')

  // Base velha (a rotina mudou entre a leitura e a gravação): recusa sem gravar.
  const r2 = (await um(`select aplicar_rotina($1, $2::jsonb, 'chat', $3, null, 'recusar') as r`, [U, JSON.stringify(lista.slice(0, 3)), e0.revisao])).r
  confere('base velha → conflito, nada muda', r2.status === 'conflito' && (await passos(U)).length === p.length, JSON.stringify(r2))

  // Mesma lista de novo → igual, sem versão nova.
  const nV = (await versoes(U)).length
  const e1 = await estado(U)
  const mesma = (await passos(U)).map((x) => ({ id: x.id }))
  const r3 = (await um(`select aplicar_rotina($1, $2::jsonb, 'chat', $3, null, 'recusar') as r`, [U, JSON.stringify(mesma), e1.revisao])).r
  confere('nada mudou → igual, sem versão', r3.status === 'igual' && (await versoes(U)).length === nV, JSON.stringify(r3))

  // Lista vazia nunca apaga a rotina.
  let erro = null
  try { await db.query(`select aplicar_rotina($1, '[]'::jsonb, 'chat', null, null, 'aplicar')`, [U]) } catch (e) { erro = e.message }
  confere('lista vazia é recusada', !!erro && (await passos(U)).length === p.length, erro)
  await papel(null)
}

// ── Lote antigo (build antiga, papel authenticated) ─────────────────────────────
console.log('lote antigo')
{
  const U = '00000000-0000-0000-0000-0000000000f1'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1, '[{"name":"Limpeza"}]', '[{"name":"Limpeza Noite"},{"name":"Hidratante Noite"}]')`, [U])
  const item = (await um(`insert into colecao_produtos (user_id, nome, marca) values ($1, 'Gel', 'Marca') returning id`, [U])).id
  const resultado = { rotina: { am: [{ produto_indice: 1, passo: 'Limpeza', instrucao: 'Use.' }], pm: [] }, produtos: [{ indice: 1, colecao_item_id: item }] }
  const lote = (await um(`insert into rotina_lotes (user_id, status, resultado) values ($1, 'pronto', $2) returning id`, [U, JSON.stringify(resultado)])).id
  await papel('authenticated', U)
  const n = (await um(`select aplicar_lote_rotina($1) as n`, [lote])).n
  await papel(null)
  const p = await passos(U)
  confere('aplica e completa a noite com a ideal', n === 3 && p.filter((x) => x.periodo === 'pm').length === 2, `n=${n} ${JSON.stringify(p)}`)
  confere('versão de origem lote_antigo', (await versoes(U)).some((v) => v.origem === 'lote_antigo' && v.status === 'aplicada'))

  // Outra usuária não aplica o lote dela.
  let erro = null
  await papel('authenticated', DELA)
  try { await db.query(`select aplicar_lote_rotina($1)`, [lote]) } catch (e) { erro = e.message }
  await papel(null)
  confere('lote de outra usuária é recusado', /outra usuária/.test(erro ?? ''), erro)
}

// ── Build antiga: o lote nunca vira proposta ───────────────────────────────────
console.log('build antiga')
{
  const U = '00000000-0000-0000-0000-0000000000f2'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await papel('service_role')
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [U, JSON.stringify(MOTOR)])
  const lote = (await um(`insert into rotina_lotes (user_id, criado_em) values ($1, now() - interval '1 minute') returning id`, [U])).id
  await papel('authenticated', U)
  await db.query(`insert into minha_rotina_passos (user_id, periodo, ordem, nome, origem) values ($1, 'pm', 3, 'Meu Tônico', 'usuaria')`, [U])
  await papel('service_role')
  const n = (await um(`select aplicar_lote_rotina_v2($1, $2::jsonb) as n`, [lote, JSON.stringify([passoMotor('am', 'Sabonete Facial', 0)])])).n
  await papel(null)
  const p = await passos(U)
  confere('mesmo com edição no meio, aplica direto', n === 2 && (await um(`select rotina_status from rotina_lotes where id = $1`, [lote])).rotina_status === 'aplicada', `n=${n}`)
  confere('e preserva o passo dela', p.some((x) => x.nome === 'Meu Tônico'))
}

// ── "Manter a atual" ──────────────────────────────────────────────────────────
console.log('manter a atual')
{
  const U = '00000000-0000-0000-0000-0000000000f3'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await papel('service_role')
  await db.query(`select montar_minha_rotina_v2($1, $2::jsonb)`, [U, JSON.stringify(MOTOR)])
  await db.query(`update rotina_estado set mudanca_em = now() - interval '1 day' where user_id = $1`, [U])
  const lote = (await um(`insert into rotina_lotes (user_id, base_em, aceita_proposta) values ($1, now() - interval '5 days', true) returning id`, [U])).id
  await db.query(`select aplicar_lote_rotina_v2($1, $2::jsonb)`, [lote, JSON.stringify([passoMotor('am', 'Sabonete Facial', 0)])])
  const v = (await um(`select versao_id from rotina_lotes where id = $1`, [lote])).versao_id
  const antes = await passos(U)
  await papel('authenticated', U)
  await db.query(`select recusar_proposta($1)`, [v])
  await db.query(`select recusar_proposta($1)`, [v]) // segunda vez: nada
  let erro = null
  try { await db.query(`select aplicar_proposta($1)`, [v]) } catch (e) { erro = e.message }
  await papel(null)
  const st = await um(`select status, resumo from rotina_versoes where id = $1`, [v])
  confere('proposta recusada fica descartada, com a marca', st.status === 'descartada' && st.resumo.recusada === true)
  confere('o lote fica "recusada"', (await um(`select rotina_status from rotina_lotes where id = $1`, [lote])).rotina_status === 'recusada')
  confere('evento rotina_proposta_recusada (uma vez)', (await eventos(U, 'rotina_proposta_recusada')).length === 1)
  confere('a rotina não muda e não dá para aplicar depois', JSON.stringify(await passos(U)) === JSON.stringify(antes) && /não encontrada/.test(erro ?? ''), erro)
}

// ── Conta apagada ─────────────────────────────────────────────────────────────
console.log('conta apagada')
{
  let erro = null
  try { await db.query(`delete from users where id = $1`, [DELA]) } catch (e) { erro = e.message }
  confere('apagar a conta não esbarra no gatilho de edição', !erro && !(await estado(DELA)), erro)
}

// ── Volta completa ────────────────────────────────────────────────────────────
console.log('volta')
{
  t0 = Date.now()
  await db.exec(VOLTA)
  const msVolta = Date.now() - t0
  confere('chave desligada', (await um(`select gravador from rotina_config`)).gravador === 'desligado')
  confere('gatilho de edição removido', !(await um(`select 1 as x from pg_trigger where tgname = 'minha_rotina_edicao'`)))
  const U = '00000000-0000-0000-0000-0000000000f4'
  await db.query(`insert into users (id, pregnancy_status, concerns) values ($1, 'not_pregnant', '{acne}')`, [U])
  await db.query(`insert into protocolos (user_id, rotina_am, rotina_pm) values ($1, '[{"name":"Limpeza"}]', '[]')`, [U])
  await papel('authenticated', U)
  const n = (await um(`select criar_minha_rotina() as n`)).n
  await papel(null)
  confere('criar_minha_rotina de antes funciona', n === 1 && (await passos(U)).length === 1)
  confere('nenhuma versão gravada depois da volta', !(await um(`select 1 as x from rotina_versoes where user_id = $1`, [U])))
  confere('versões de antes continuam lá', (await um(`select count(*)::int as n from rotina_versoes`)).n > 0)
  console.log(`  (tempo no PGlite: migration ${msMigration} ms, volta ${msVolta} ms)`)
}

console.log(`\n${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
