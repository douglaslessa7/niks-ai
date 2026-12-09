-- ─────────────────────────────────────────────────────────────────────────────
-- Gravador único da Minha rotina (plano da rotina a partir da estante, etapa 1).
--
-- Por quê (análise de 09/12/2026): seis caminhos gravavam `minha_rotina_passos` cada um do
-- seu jeito (lote novo e antigo, compra, geração, chat, `criar_minha_rotina`), sem versão e
-- sem saber se ela tinha mudado a rotina no meio. O lote apagava a rotina inteira, inclusive
-- os passos que ela mesma criou.
--
-- O que esta migration faz (nada é apagado):
--   1. `rotina_estado`: por usuária, a revisão atual (sobe a cada mudança, inclusive edição
--      direta pelo app), a versão aplicada e quando e por quem a rotina mudou.
--   2. `rotina_versoes`: cada versão aplicada ou proposta, com origem, base e o retrato dos passos.
--   3. `aplicar_rotina`: a ÚNICA que troca a rotina de uma vez. Uma transação, trava por usuária
--      (linha de `users` + linhas dos passos + `rotina_estado`), confere a base (`p_base_revisao`
--      ou `p_base_em`) e, se a rotina mudou desde a base, grava PROPOSTA ou recusa, conforme o
--      chamador. Os gatilhos de trava (`trava_minha_rotina`) continuam valendo: passo que o
--      gatilho barra volta em `barrados`. Mantém o id dos passos que ficam (o check do dia usa o id).
--   4. `rotina_substituida` em `rotina_eventos`: toda troca aplicada sobre uma rotina que já
--      existia, com a origem, a origem anterior e os minutos desde a mudança anterior.
--   5. `criar_minha_rotina`, `montar_minha_rotina_v2`, `aplicar_lote_rotina` e
--      `aplicar_lote_rotina_v2` passam a montar a lista e chamar `aplicar_rotina` (mesma
--      assinatura: as builds antigas e as funções no ar seguem funcionando).
--   6. Lote (novo e antigo): preserva os passos com origem 'usuaria' e 'chat' (paliativo até a
--      etapa 4) e vira PROPOSTA quando a rotina mudou depois da base do lote (o envio, ou a
--      fila da compra em `rotina_lotes.base_em`). Sem rotina ainda: aplica direto.
--   7. `aplicar_proposta`: ela aplica uma proposta pelo app.
--   8. v0: retrato de todas as Minhas rotinas que existem hoje.
--   9. Chave `rotina_config.gravador` ('desligado' | 'contas' | 'todas'): a migration entra com
--      'contas' e a lista VAZIA — ninguém muda de comportamento até a chave ser virada. Quem não
--      está liberada segue pelas funções de antes, guardadas aqui como `*_antiga` (corpo idêntico
--      ao do banco em 09/12/2026). O retrato (v0), o estado e a revisão valem para todas.
--  10. Build antiga não sabe mostrar proposta: o lote só vira proposta quando o app avisa que
--      sabe (`rotina_lotes.aceita_proposta`, mandado pela build nova). Sem isso, aplica direto.
--  11. `recusar_proposta`: "Manter a atual" na tela do lote (registra a recusa).
--  12. `colecao_produtos.marcado_em`: quando ELA disse que tem (toque em "Tenho em casa"/"Já
--      comprei" na build nova, ou foto do lote/pós-compra). O paliativo do lote só usa esses.
--      As fotos de lote de hoje ganham a data de criação; o resto fica sem marca.
--
-- Edição manual pelo app (PassoSheet, adicionar do scan, adicionar da ideal, reordenar) continua
-- gravando direto, como na build no ar; o gatilho `minha_rotina_edicao` sobe a revisão, e é isso
-- que faz o lote e o chat perceberem que ela mexeu.
--
-- Volta: (1) instantânea — `update rotina_config set gravador = 'desligado' where id = 1`;
-- (2) completa — supabase/rollback/20261231170000_rotina_gravador_unico_volta.sql (as quatro
-- funções de antes, sem o gatilho de edição; tabelas e linhas novas ficam, sem uso).
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 0. Chave do gravador único ────────────────────────────────────────────────
create table if not exists public.rotina_config (
  id        int primary key check (id = 1),
  gravador  text not null default 'contas' check (gravador in ('desligado', 'contas', 'todas')),
  contas    uuid[] not null default '{}'
);
insert into public.rotina_config (id) values (1) on conflict (id) do nothing;
alter table public.rotina_config enable row level security;
revoke all on public.rotina_config from anon, authenticated;

create or replace function public.usa_gravador_unico(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select case c.gravador when 'todas' then true
                                          when 'contas' then p_uid = any(c.contas)
                                          else false end
                     from public.rotina_config c where c.id = 1), false)
     and p_uid is not null;
$$;

-- As funções de antes, intactas, para quem não está liberada.
CREATE OR REPLACE FUNCTION public.criar_minha_rotina_antiga()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  am jsonb;
  pm jsonb;
  sem_retinoide boolean;
  n integer := 0;
begin
  if uid is null then
    raise exception 'sem sessão';
  end if;

  perform 1 from public.users where id = uid for update;
  if exists (select 1 from public.users where id = uid and minha_rotina_criada_em is not null) then
    return 0;
  end if;

  select coalesce(u.pregnancy_status, '') in ('pregnant', 'breastfeeding', 'trying')
    into sem_retinoide
    from public.users u where u.id = uid;

  select coalesce(p.rotina_am, '[]'::jsonb), coalesce(p.rotina_pm, '[]'::jsonb)
    into am, pm
    from public.protocolos p
   where p.user_id = uid
   order by p.updated_at desc
   limit 1;

  if not found or (jsonb_array_length(am) = 0 and jsonb_array_length(pm) = 0) then
    return -1;
  end if;

  insert into public.minha_rotina_passos
    (user_id, periodo, ordem, nome, ingrediente, instrucao, como_usar, tempo_espera, cor, dias, origem, passo_ideal)
  select uid, f.per,
         row_number() over (partition by f.per order by f.o)::int,
         coalesce(nullif(trim(f.e->>'name'), ''), 'Passo'),
         f.e->>'ingredient',
         f.e->>'instruction',
         case when jsonb_typeof(f.e->'steps') = 'array' then f.e->'steps' else null end,
         f.e->>'waitTime',
         f.e->>'color',
         public.dias_do_ingrediente(f.e->>'ingredient'),
         'ideal',
         jsonb_build_object('periodo', f.per, 'indice', f.o - 1, 'id', f.e->'id', 'nome', f.e->>'name')
    from (
      select s.*
        from (
          select 'am'::text as per, t.e, t.o from jsonb_array_elements(am) with ordinality as t(e, o)
          union all
          select 'pm'::text as per, t.e, t.o from jsonb_array_elements(pm) with ordinality as t(e, o)
        ) s
       where jsonb_typeof(s.e) = 'object'
         and not (coalesce(sem_retinoide, false)
                  and public.passo_tem_retinoide(s.e->>'name', s.e->>'ingredient'))
    ) f;
  get diagnostics n = row_count;

  update public.users set minha_rotina_criada_em = now() where id = uid;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.montar_minha_rotina_v2_antiga(p_uid uuid, p_passos jsonb, p_substituir boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ja boolean;
  n integer := 0;
  e jsonb;
  col uuid;
  alvo uuid;
  ids uuid[];
  ordem_am integer := 0;
  ordem_pm integer := 0;
  ord integer;
  dias text[];
begin
  if p_uid is null or p_passos is null or jsonb_typeof(p_passos) <> 'array' then
    raise exception 'entrada inválida';
  end if;

  perform 1 from public.users where id = p_uid for update;
  if not found then return -1; end if;
  select minha_rotina_criada_em is not null into ja from public.users where id = p_uid;

  if ja and p_substituir then
    if not exists (select 1 from public.motor_config c where c.id = 1 and p_uid = any(c.contas)) then
      raise exception 'substituir só vale para contas de motor_config.contas';
    end if;
    if not exists (select 1 from public.minha_rotina_backup b
                    where b.user_id = p_uid and b.criado_em > now() - interval '24 hours') then
      raise exception 'sem backup recente da Minha rotina';
    end if;
    select array_agg(m.id) into ids from public.minha_rotina_passos m where m.user_id = p_uid;
    if ids is not null then
      delete from public.minha_rotina_passos where id = any(ids);
    end if;
    ja := false;
  end if;

  for e in select x from jsonb_array_elements(p_passos) as t(x) loop
    if jsonb_typeof(e) <> 'object' or (e->>'periodo') not in ('am', 'pm') then continue; end if;
    dias := case when jsonb_typeof(e->'dias') = 'array' and jsonb_array_length(e->'dias') between 1 and 6
                 then array(select jsonb_array_elements_text(e->'dias')) else null end;

    if not ja then
      if e->>'periodo' = 'am' then ordem_am := ordem_am + 1; ord := ordem_am;
      else ordem_pm := ordem_pm + 1; ord := ordem_pm; end if;
      col := public.motor_item_estante(p_uid, e->'produto');
      insert into public.minha_rotina_passos
        (user_id, periodo, ordem, nome, ingrediente, instrucao, como_usar, tempo_espera, cor, dias,
         origem, passo_ideal, colecao_item_id)
      values
        (p_uid, e->>'periodo', ord, coalesce(nullif(trim(e->>'nome'), ''), 'Passo'),
         e->>'ingrediente', e->>'instrucao',
         case when jsonb_typeof(e->'como_usar') = 'array' then e->'como_usar' else null end,
         e->>'tempo_espera', e->>'cor', dias, 'ideal',
         case when jsonb_typeof(e->'passo_ideal') = 'object' then e->'passo_ideal' else null end,
         col);
      n := n + 1;
    else
      alvo := null;
      select m.id into alvo
        from public.minha_rotina_passos m
       where m.user_id = p_uid
         and m.periodo = e->>'periodo'
         and m.colecao_item_id is null and m.product_scan_id is null and m.produto_catalogo_id is null
         and ((m.passo_ideal->>'indice') = (e->'passo_ideal'->>'indice')
              or lower(trim(coalesce(m.nome, ''))) = lower(trim(coalesce(e->>'nome', ''))))
       order by ((m.passo_ideal->>'indice') = (e->'passo_ideal'->>'indice')) desc nulls last, m.ordem
       limit 1;
      if alvo is not null then
        col := public.motor_item_estante(p_uid, e->'produto');
        if col is not null then
          update public.minha_rotina_passos set colecao_item_id = col, updated_at = now() where id = alvo;
          n := n + 1;
        end if;
      end if;
    end if;
  end loop;

  if not ja then
    update public.users set minha_rotina_criada_em = now() where id = p_uid;
  end if;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.aplicar_lote_rotina_v2_antiga(p_lote uuid, p_passos jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  dona uuid;
  ids uuid[];
  b_passos jsonb;
  b_proto jsonb;
  b_rec jsonb;
  b_criada timestamptz;
  n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'só o service role';
  end if;
  if p_passos is null or jsonb_typeof(p_passos) <> 'array' then
    raise exception 'entrada inválida';
  end if;

  select l.user_id into dona
    from public.rotina_lotes l
   where l.id = p_lote and l.status = 'processando'
   for update;
  if dona is null then
    raise exception 'lote não encontrado ou não está processando';
  end if;

  -- Rotina montada vazia: não apaga a rotina atual.
  if jsonb_array_length(p_passos) = 0 then
    return 0;
  end if;

  perform 1 from public.users where id = dona for update;

  -- Cópia da rotina atual (passos inteiros, rotina ideal, recomendação) antes de apagar.
  select coalesce(jsonb_agg(to_jsonb(m) order by m.periodo, m.ordem), '[]'::jsonb), array_agg(m.id)
    into b_passos, ids
    from public.minha_rotina_passos m
   where m.user_id = dona;
  select to_jsonb(p) into b_proto from public.protocolos p where p.user_id = dona order by p.updated_at desc limit 1;
  select to_jsonb(r) into b_rec from public.recomendacoes_produtos r where r.user_id = dona;
  select u.minha_rotina_criada_em into b_criada from public.users u where u.id = dona;
  insert into public.minha_rotina_backup (user_id, motivo, passos, protocolo, recomendacao, minha_rotina_criada_em)
  values (dona, 'lote:' || p_lote::text, b_passos, b_proto, b_rec, b_criada);

  if ids is not null then
    delete from public.minha_rotina_passos where id = any(ids);
  end if;

  -- Sem Minha rotina → montar_minha_rotina_v2 cria a rotina inteira, já com produto,
  -- e marca minha_rotina_criada_em = now().
  update public.users set minha_rotina_criada_em = null where id = dona;
  n := public.montar_minha_rotina_v2(dona, p_passos, false);
  if n is null or n < 0 then
    raise exception 'montar_minha_rotina_v2 falhou (%)', n;
  end if;

  -- Os passos vieram do lote (mesma origem do lote antigo).
  update public.minha_rotina_passos set origem = 'ia_produtos' where user_id = dona;
  update public.rotina_lotes set aplicado_em = now() where id = p_lote;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.aplicar_lote_rotina_antiga(p_lote uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  dona uuid;
  r jsonb;
  n integer := 0;
  extra integer := 0;
  sem_retinoide boolean;
  ideal_am jsonb;
  ideal_pm jsonb;
begin
  select l.user_id, l.resultado into dona, r
    from public.rotina_lotes l
   where l.id = p_lote and l.status in ('processando', 'pronto')
   for update;
  if dona is null or r is null then
    raise exception 'lote não encontrado ou sem resultado';
  end if;
  if uid is null then
    if coalesce(auth.role(), '') <> 'service_role' then
      raise exception 'sem sessão';
    end if;
    uid := dona;
  elsif uid <> dona then
    raise exception 'lote de outra usuária';
  end if;

  -- Rotina montada vazia (nenhum produto serviu): não apaga a rotina atual.
  if coalesce(jsonb_array_length(r->'rotina'->'am'), 0) + coalesce(jsonb_array_length(r->'rotina'->'pm'), 0) = 0 then
    return 0;
  end if;

  delete from public.minha_rotina_passos where user_id = uid;

  insert into public.minha_rotina_passos
    (user_id, periodo, ordem, nome, instrucao, dias, origem, colecao_item_id, aviso_nivel, aviso_texto)
  select uid, s.per, s.o::int,
         nullif(trim(s.e->>'passo'), ''),
         s.e->>'instrucao',
         case when jsonb_typeof(s.e->'dias') = 'array' and jsonb_array_length(s.e->'dias') > 0
              then array(select jsonb_array_elements_text(s.e->'dias')) else null end,
         'ia_produtos',
         (prod->>'colecao_item_id')::uuid,
         case when prod->>'nivel_aviso' in ('leve', 'forte') then prod->>'nivel_aviso' else 'nenhum' end,
         case when prod->>'nivel_aviso' in ('leve', 'forte') then prod->>'motivo' else null end
    from (
      select 'am'::text as per, t.e, t.o from jsonb_array_elements(coalesce(r->'rotina'->'am', '[]'::jsonb)) with ordinality as t(e, o)
      union all
      select 'pm'::text as per, t.e, t.o from jsonb_array_elements(coalesce(r->'rotina'->'pm', '[]'::jsonb)) with ordinality as t(e, o)
    ) s
    left join lateral (
      select p from jsonb_array_elements(coalesce(r->'produtos', '[]'::jsonb)) p
       where (p->>'indice')::int = (s.e->>'produto_indice')::int
       limit 1
    ) pp(prod) on true;
  get diagnostics n = row_count;

  -- Período que o lote deixou vazio: completa com a rotina ideal mais recente
  -- (mesma regra do criar_minha_rotina, inclusive sem retinoide para gestante/tentante/amamentando).
  select coalesce(u.pregnancy_status, '') in ('pregnant', 'breastfeeding', 'trying')
    into sem_retinoide
    from public.users u where u.id = uid;

  select coalesce(p.rotina_am, '[]'::jsonb), coalesce(p.rotina_pm, '[]'::jsonb)
    into ideal_am, ideal_pm
    from public.protocolos p
   where p.user_id = uid
   order by p.updated_at desc
   limit 1;

  if found then
    insert into public.minha_rotina_passos
      (user_id, periodo, ordem, nome, ingrediente, instrucao, como_usar, tempo_espera, cor, dias, origem, passo_ideal)
    select uid, f.per,
           row_number() over (partition by f.per order by f.o)::int,
           coalesce(nullif(trim(f.e->>'name'), ''), 'Passo'),
           f.e->>'ingredient',
           f.e->>'instruction',
           case when jsonb_typeof(f.e->'steps') = 'array' then f.e->'steps' else null end,
           f.e->>'waitTime',
           f.e->>'color',
           public.dias_do_ingrediente(f.e->>'ingredient'),
           'ideal',
           jsonb_build_object('periodo', f.per, 'indice', f.o - 1, 'id', f.e->'id', 'nome', f.e->>'name')
      from (
        select s.*
          from (
            select 'am'::text as per, t.e, t.o from jsonb_array_elements(ideal_am) with ordinality as t(e, o)
             where not exists (select 1 from public.minha_rotina_passos m where m.user_id = uid and m.periodo = 'am')
            union all
            select 'pm'::text as per, t.e, t.o from jsonb_array_elements(ideal_pm) with ordinality as t(e, o)
             where not exists (select 1 from public.minha_rotina_passos m where m.user_id = uid and m.periodo = 'pm')
          ) s
         where jsonb_typeof(s.e) = 'object'
           and not (coalesce(sem_retinoide, false)
                    and public.passo_tem_retinoide(s.e->>'name', s.e->>'ingredient'))
      ) f;
    get diagnostics extra = row_count;
    n := n + extra;
  end if;

  -- A cópia da ideal (criar_minha_rotina) não pode recriar por cima depois.
  update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = uid;
  update public.rotina_lotes set aplicado_em = now() where id = p_lote;
  return n;
end;
$function$;

-- ── 1. Estado e versões ───────────────────────────────────────────────────────
create table if not exists public.rotina_estado (
  user_id       uuid primary key references public.users(id) on delete cascade,
  revisao       bigint not null default 0,
  versao_id     uuid,
  alterada_em   timestamptz,          -- última mudança (qualquer origem)
  alterada_por  text,                 -- origem dessa mudança ('edicao' = app direto)
  mudanca_em    timestamptz,          -- última mudança que conta para a base do lote (não conta 'geracao')
  editada_em    timestamptz           -- última edição direta pelo app
);
alter table public.rotina_estado enable row level security;
drop policy if exists rotina_estado_select_own on public.rotina_estado;
create policy rotina_estado_select_own on public.rotina_estado for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.rotina_estado from anon, authenticated;

create table if not exists public.rotina_versoes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users(id) on delete cascade,
  status        text not null check (status in ('aplicada', 'proposta', 'descartada')),
  origem        text not null check (origem in ('v0', 'criar', 'geracao', 'lote', 'lote_antigo', 'compra', 'chat', 'proposta')),
  revisao       bigint,               -- revisão que a versão aplicada criou
  base_revisao  bigint,
  base_em       timestamptz,
  passos        jsonb not null,       -- aplicada: retrato da tabela; proposta: a lista pedida
  resumo        jsonb not null default '{}'::jsonb,
  criada_em     timestamptz not null default now(),
  decidida_em   timestamptz
);
create index if not exists rotina_versoes_user_idx on public.rotina_versoes (user_id, criada_em desc);
create index if not exists rotina_versoes_proposta_idx on public.rotina_versoes (user_id) where status = 'proposta';
alter table public.rotina_versoes enable row level security;
drop policy if exists rotina_versoes_select_own on public.rotina_versoes;
create policy rotina_versoes_select_own on public.rotina_versoes for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.rotina_versoes from anon, authenticated;

-- Lote: base para "a rotina mudou depois?" e o que aconteceu com a rotina.
alter table public.rotina_lotes add column if not exists base_em timestamptz;      -- fila da compra: quando ela fotografou
alter table public.rotina_lotes add column if not exists rotina_status text;       -- aplicada | proposta | recusada | igual | vazia
alter table public.rotina_lotes add column if not exists versao_id uuid;
alter table public.rotina_lotes add column if not exists aceita_proposta boolean not null default false; -- build nova

-- Estante: quando ELA disse que tem. Fotos de lote e do pós-compra contam desde a criação.
alter table public.colecao_produtos add column if not exists marcado_em timestamptz;
update public.colecao_produtos c set marcado_em = c.created_at
  from public.product_scans ps
 where ps.id = c.product_scan_id and ps.client_scan_id like 'lote:%' and c.marcado_em is null;

-- ── 2. Retrato da rotina ──────────────────────────────────────────────────────
create or replace function public.rotina_retrato(p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'periodo', m.periodo, 'ordem', m.ordem, 'nome', m.nome, 'ingrediente', m.ingrediente,
           'instrucao', m.instrucao, 'como_usar', m.como_usar, 'tempo_espera', m.tempo_espera, 'cor', m.cor,
           'dias', to_jsonb(m.dias), 'origem', m.origem, 'passo_ideal', m.passo_ideal,
           'colecao_item_id', m.colecao_item_id, 'produto_catalogo_id', m.produto_catalogo_id,
           'product_scan_id', m.product_scan_id, 'aviso_nivel', m.aviso_nivel, 'aviso_texto', m.aviso_texto)
         order by m.periodo, m.ordem, m.created_at), '[]'::jsonb)
    from public.minha_rotina_passos m
   where m.user_id = p_uid;
$$;

-- ── 3. Edição direta (app) sobe a revisão ─────────────────────────────────────
create or replace function public.minha_rotina_edicao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := coalesce(new.user_id, old.user_id);
  quem text;
begin
  if coalesce(current_setting('niks.gravador', true), '') = 'on' then
    return null;
  end if;
  -- Pelo app ('edicao') ou por uma gravação do sistema fora da aplicar_rotina ('sistema':
  -- funções de antes, para quem ainda não está liberada). Conta sendo apagada (cascata): não
  -- recria o estado.
  quem := case when coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'authenticated'
               then 'edicao' else 'sistema' end;
  insert into public.rotina_estado as e (user_id, revisao, alterada_em, alterada_por, mudanca_em, editada_em)
  select uid, 1, now(), quem, now(), case when quem = 'edicao' then now() end
   where exists (select 1 from public.users u where u.id = uid)
  on conflict (user_id) do update
     set revisao = e.revisao + 1, alterada_em = now(), alterada_por = quem, mudanca_em = now(),
         editada_em = case when quem = 'edicao' then now() else e.editada_em end;
  return null;
end;
$$;
drop trigger if exists minha_rotina_edicao on public.minha_rotina_passos;
create trigger minha_rotina_edicao
  after insert or update or delete on public.minha_rotina_passos
  for each row execute function public.minha_rotina_edicao();

-- ── 4. aplicar_rotina ─────────────────────────────────────────────────────────
-- p_passos: a rotina INTEIRA, na ordem de cada período. Cada item:
--   {id}                    → o passo que já existe fica como está (só período/ordem pela posição);
--   {id, campo: valor, …}   → fica, com esses campos trocados;
--   {periodo, nome, …}      → passo novo (sem id, ou id que não existe mais).
--   Campos: periodo, nome, ingrediente, instrucao, como_usar, tempo_espera, cor, dias, origem,
--   passo_ideal, colecao_item_id, produto_catalogo_id, product_scan_id, aviso_nivel, aviso_texto.
-- Passo que já existe e não está na lista sai.
-- p_se_mudou (a rotina mudou desde a base): 'propor' grava proposta; 'recusar' devolve
-- 'conflito'; 'aplicar' aplica mesmo assim. Sem rotina ainda, aplica sempre.
-- Devolve {status: aplicada|igual|proposta|conflito, versao_id, revisao, pedidos, gravados,
--          barrados[{periodo, nome}], sem_produto[{periodo, nome}]}.
create or replace function public.aplicar_rotina(
  p_uid uuid,
  p_passos jsonb,
  p_origem text,
  p_base_revisao bigint default null,
  p_base_em timestamptz default null,
  p_se_mudou text default 'propor',
  p_resumo jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  papel text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  quem uuid := nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub', '')::uuid;
  est public.rotina_estado;
  tinha integer;
  mudou boolean;
  antes jsonb;
  depois jsonb;
  e jsonb;
  per text;
  ord_am integer := 0;
  ord_pm integer := 0;
  ord integer;
  rid uuid;
  novo uuid;
  ficam uuid[] := '{}';
  pedidos integer := 0;
  gravados integer := 0;
  barrados jsonb := '[]'::jsonb;
  sem_produto jsonb := '[]'::jsonb;
  quer_produto boolean;
  tem_produto boolean;
  v_id uuid;
  v_rev bigint;
  minutos numeric;
begin
  if p_uid is null or p_passos is null or jsonb_typeof(p_passos) <> 'array' then
    raise exception 'entrada inválida';
  end if;
  if p_se_mudou not in ('propor', 'recusar', 'aplicar') then
    raise exception 'p_se_mudou inválido';
  end if;
  if papel not in ('', 'service_role') and quem is distinct from p_uid then
    raise exception 'rotina de outra usuária';
  end if;

  -- Trava por usuária, sempre na mesma ordem: users → passos → estado.
  perform 1 from public.users where id = p_uid for update;
  if not found then raise exception 'usuária não encontrada'; end if;
  perform 1 from public.minha_rotina_passos where user_id = p_uid for update;
  insert into public.rotina_estado (user_id) values (p_uid) on conflict (user_id) do nothing;
  select * into est from public.rotina_estado where user_id = p_uid for update;

  select count(*) into tinha from public.minha_rotina_passos where user_id = p_uid;
  mudou := tinha > 0 and (
       (p_base_revisao is not null and p_base_revisao <> est.revisao)
    or (p_base_em is not null and est.mudanca_em is not null and est.mudanca_em > p_base_em));

  if mudou and p_se_mudou = 'recusar' then
    return jsonb_build_object('status', 'conflito', 'revisao', est.revisao);
  end if;
  if mudou and p_se_mudou = 'propor' then
    update public.rotina_versoes set status = 'descartada', decidida_em = now()
     where user_id = p_uid and status = 'proposta';
    insert into public.rotina_versoes (user_id, status, origem, base_revisao, base_em, passos, resumo)
    values (p_uid, 'proposta', p_origem, p_base_revisao, p_base_em, p_passos,
            p_resumo || jsonb_build_object('revisao_atual', est.revisao, 'mudou_em', est.mudanca_em, 'mudou_por', est.alterada_por))
    returning id into v_id;
    perform public.registrar_evento_rotina(p_uid, 'rotina_proposta', jsonb_build_object(
      'origem', p_origem, 'versao_id', v_id, 'mudou_por', est.alterada_por,
      'minutos_desde_anterior', round(extract(epoch from now() - est.alterada_em)::numeric / 60, 1)));
    return jsonb_build_object('status', 'proposta', 'versao_id', v_id, 'revisao', est.revisao);
  end if;

  antes := public.rotina_retrato(p_uid);
  perform set_config('niks.gravador', 'on', true);

  for e in select x from jsonb_array_elements(p_passos) as t(x) loop
    if jsonb_typeof(e) <> 'object' then continue; end if;
    rid := null;
    if e ? 'id' then
      select m.id, m.periodo into rid, per from public.minha_rotina_passos m
       where m.id = (e->>'id')::uuid and m.user_id = p_uid and not (m.id = any(ficam));
    end if;
    per := coalesce(e->>'periodo', case when rid is not null then per end);
    if per is null or per not in ('am', 'pm') then continue; end if;
    pedidos := pedidos + 1;
    if per = 'am' then ord_am := ord_am + 1; ord := ord_am; else ord_pm := ord_pm + 1; ord := ord_pm; end if;
    quer_produto := coalesce(e->>'colecao_item_id', e->>'produto_catalogo_id', e->>'product_scan_id') is not null;

    if rid is not null then
      -- Passo que fica: só escreve o que mudou (o gatilho de trava só roda se o produto,
      -- o nome ou o ingrediente mudar — a escolha dela com aviso forte não é tocada à toa).
      update public.minha_rotina_passos m set
        periodo = per,
        ordem = ord,
        nome = case when e ? 'nome' then coalesce(nullif(trim(e->>'nome'), ''), 'Passo') else m.nome end,
        ingrediente = case when e ? 'ingrediente' then e->>'ingrediente' else m.ingrediente end,
        instrucao = case when e ? 'instrucao' then e->>'instrucao' else m.instrucao end,
        como_usar = case when e ? 'como_usar' then (case when jsonb_typeof(e->'como_usar') = 'array' then e->'como_usar' end) else m.como_usar end,
        tempo_espera = case when e ? 'tempo_espera' then e->>'tempo_espera' else m.tempo_espera end,
        cor = case when e ? 'cor' then e->>'cor' else m.cor end,
        dias = case when e ? 'dias' then (case when jsonb_typeof(e->'dias') = 'array' and jsonb_array_length(e->'dias') > 0
                                                then array(select jsonb_array_elements_text(e->'dias')) end) else m.dias end,
        origem = case when e ? 'origem' then e->>'origem' else m.origem end,
        passo_ideal = case when e ? 'passo_ideal' then (case when jsonb_typeof(e->'passo_ideal') = 'object' then e->'passo_ideal' end) else m.passo_ideal end,
        colecao_item_id = case when e ? 'colecao_item_id' then (e->>'colecao_item_id')::uuid else m.colecao_item_id end,
        produto_catalogo_id = case when e ? 'produto_catalogo_id' then (e->>'produto_catalogo_id')::uuid else m.produto_catalogo_id end,
        product_scan_id = case when e ? 'product_scan_id' then (e->>'product_scan_id')::uuid else m.product_scan_id end,
        aviso_nivel = case when e ? 'aviso_nivel' then coalesce(e->>'aviso_nivel', 'nenhum') else m.aviso_nivel end,
        aviso_texto = case when e ? 'aviso_texto' then e->>'aviso_texto' else m.aviso_texto end,
        updated_at = now()
      where m.id = rid
        and (m.periodo, m.ordem, m.nome, m.ingrediente, m.instrucao, m.como_usar, m.tempo_espera, m.cor, m.dias,
             m.origem, m.passo_ideal, m.colecao_item_id, m.produto_catalogo_id, m.product_scan_id, m.aviso_nivel, m.aviso_texto)
        is distinct from
            (per, ord,
             case when e ? 'nome' then coalesce(nullif(trim(e->>'nome'), ''), 'Passo') else m.nome end,
             case when e ? 'ingrediente' then e->>'ingrediente' else m.ingrediente end,
             case when e ? 'instrucao' then e->>'instrucao' else m.instrucao end,
             case when e ? 'como_usar' then (case when jsonb_typeof(e->'como_usar') = 'array' then e->'como_usar' end) else m.como_usar end,
             case when e ? 'tempo_espera' then e->>'tempo_espera' else m.tempo_espera end,
             case when e ? 'cor' then e->>'cor' else m.cor end,
             case when e ? 'dias' then (case when jsonb_typeof(e->'dias') = 'array' and jsonb_array_length(e->'dias') > 0
                                             then array(select jsonb_array_elements_text(e->'dias')) end) else m.dias end,
             case when e ? 'origem' then e->>'origem' else m.origem end,
             case when e ? 'passo_ideal' then (case when jsonb_typeof(e->'passo_ideal') = 'object' then e->'passo_ideal' end) else m.passo_ideal end,
             case when e ? 'colecao_item_id' then (e->>'colecao_item_id')::uuid else m.colecao_item_id end,
             case when e ? 'produto_catalogo_id' then (e->>'produto_catalogo_id')::uuid else m.produto_catalogo_id end,
             case when e ? 'product_scan_id' then (e->>'product_scan_id')::uuid else m.product_scan_id end,
             case when e ? 'aviso_nivel' then coalesce(e->>'aviso_nivel', 'nenhum') else m.aviso_nivel end,
             case when e ? 'aviso_texto' then e->>'aviso_texto' else m.aviso_texto end);
      ficam := ficam || rid;
      gravados := gravados + 1;
      select (m.colecao_item_id is not null or m.produto_catalogo_id is not null or m.product_scan_id is not null)
        into tem_produto from public.minha_rotina_passos m where m.id = rid;
    else
      novo := null;
      insert into public.minha_rotina_passos
        (user_id, periodo, ordem, nome, ingrediente, instrucao, como_usar, tempo_espera, cor, dias, origem,
         passo_ideal, colecao_item_id, produto_catalogo_id, product_scan_id, aviso_nivel, aviso_texto)
      values
        (p_uid, per, ord, coalesce(nullif(trim(e->>'nome'), ''), 'Passo'), e->>'ingrediente', e->>'instrucao',
         case when jsonb_typeof(e->'como_usar') = 'array' then e->'como_usar' end,
         e->>'tempo_espera', e->>'cor',
         case when jsonb_typeof(e->'dias') = 'array' and jsonb_array_length(e->'dias') > 0
              then array(select jsonb_array_elements_text(e->'dias')) end,
         coalesce(e->>'origem', 'ideal'),
         case when jsonb_typeof(e->'passo_ideal') = 'object' then e->'passo_ideal' end,
         (e->>'colecao_item_id')::uuid, (e->>'produto_catalogo_id')::uuid, (e->>'product_scan_id')::uuid,
         coalesce(e->>'aviso_nivel', 'nenhum'), e->>'aviso_texto')
      returning id into novo;
      if novo is null then
        -- O gatilho de trava não deixou o passo entrar (contraindicado e não é básico).
        barrados := barrados || jsonb_build_object('periodo', per, 'nome', e->>'nome');
        if per = 'am' then ord_am := ord_am - 1; else ord_pm := ord_pm - 1; end if;
        continue;
      end if;
      ficam := ficam || novo;
      gravados := gravados + 1;
      select (m.colecao_item_id is not null or m.produto_catalogo_id is not null or m.product_scan_id is not null)
        into tem_produto from public.minha_rotina_passos m where m.id = novo;
    end if;
    if quer_produto and not tem_produto then
      sem_produto := sem_produto || jsonb_build_object('periodo', per, 'nome', e->>'nome');
    end if;
  end loop;

  -- Lista sem nenhum passo válido nunca apaga a rotina.
  if pedidos = 0 and tinha > 0 then
    raise exception 'lista sem passos: a rotina atual não é apagada';
  end if;
  delete from public.minha_rotina_passos where user_id = p_uid and not (id = any(ficam));

  perform set_config('niks.gravador', '', true);
  depois := public.rotina_retrato(p_uid);

  if depois = antes then
    return jsonb_build_object('status', 'igual', 'versao_id', est.versao_id, 'revisao', est.revisao,
      'pedidos', pedidos, 'gravados', gravados, 'barrados', barrados, 'sem_produto', sem_produto);
  end if;

  v_rev := est.revisao + 1;
  insert into public.rotina_versoes (user_id, status, origem, revisao, base_revisao, base_em, passos, resumo, decidida_em)
  values (p_uid, 'aplicada', p_origem, v_rev, p_base_revisao, p_base_em, depois,
          p_resumo || jsonb_build_object('pedidos', pedidos, 'gravados', gravados, 'barrados', barrados,
                                         'sem_produto', sem_produto, 'passos_antes', tinha, 'forcada', mudou),
          now())
  returning id into v_id;

  update public.rotina_estado
     set revisao = v_rev, versao_id = v_id, alterada_em = now(), alterada_por = p_origem,
         mudanca_em = case when p_origem = 'geracao' then mudanca_em else now() end
   where user_id = p_uid;

  if tinha > 0 then
    minutos := case when est.alterada_em is null then null
                    else round(extract(epoch from now() - est.alterada_em)::numeric / 60, 1) end;
    perform public.registrar_evento_rotina(p_uid, 'rotina_substituida', jsonb_build_object(
      'origem', p_origem, 'origem_anterior', est.alterada_por, 'minutos_desde_anterior', minutos,
      'versao_id', v_id, 'passos_antes', tinha, 'passos_depois', jsonb_array_length(depois),
      'barrados', jsonb_array_length(barrados)));
  end if;

  if jsonb_array_length(depois) > 0 then
    update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = p_uid;
  end if;

  return jsonb_build_object('status', 'aplicada', 'versao_id', v_id, 'revisao', v_rev,
    'pedidos', pedidos, 'gravados', gravados, 'barrados', barrados, 'sem_produto', sem_produto);
end;
$$;

-- ── 5. Conversores ────────────────────────────────────────────────────────────
-- Passos do motor ({periodo, nome, ingrediente, instrucao, como_usar, tempo_espera, cor, dias,
-- passo_ideal, produto}) → itens da aplicar_rotina, com o produto já como item da estante.
create or replace function public.passos_do_motor(p_uid uuid, p_passos jsonb, p_origem text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'periodo', t.x->>'periodo',
           'nome', coalesce(nullif(trim(t.x->>'nome'), ''), 'Passo'),
           'ingrediente', t.x->>'ingrediente',
           'instrucao', t.x->>'instrucao',
           'como_usar', case when jsonb_typeof(t.x->'como_usar') = 'array' then t.x->'como_usar' end,
           'tempo_espera', t.x->>'tempo_espera',
           'cor', t.x->>'cor',
           'dias', case when jsonb_typeof(t.x->'dias') = 'array' and jsonb_array_length(t.x->'dias') between 1 and 6
                        then t.x->'dias' end,
           'origem', p_origem,
           'passo_ideal', case when jsonb_typeof(t.x->'passo_ideal') = 'object' then t.x->'passo_ideal' end,
           'colecao_item_id', public.motor_item_estante(p_uid, t.x->'produto'))
         order by t.o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_passos, '[]'::jsonb)) with ordinality as t(x, o)
   where jsonb_typeof(t.x) = 'object' and t.x->>'periodo' in ('am', 'pm');
$$;

-- Passos da rotina ideal mais recente (`protocolos`) — a regra do criar_minha_rotina, sem
-- retinoide para gestante, tentante ou amamentando. p_periodos limita os períodos.
create or replace function public.passos_da_ideal(p_uid uuid, p_periodos text[] default array['am', 'pm'])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  am jsonb;
  pm jsonb;
  sem_retinoide boolean;
begin
  select coalesce(u.pregnancy_status, '') in ('pregnant', 'breastfeeding', 'trying')
    into sem_retinoide from public.users u where u.id = p_uid;
  select coalesce(p.rotina_am, '[]'::jsonb), coalesce(p.rotina_pm, '[]'::jsonb) into am, pm
    from public.protocolos p where p.user_id = p_uid order by p.updated_at desc limit 1;
  if not found then return null; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'periodo', f.per,
             'nome', coalesce(nullif(trim(f.e->>'name'), ''), 'Passo'),
             'ingrediente', f.e->>'ingredient',
             'instrucao', f.e->>'instruction',
             'como_usar', case when jsonb_typeof(f.e->'steps') = 'array' then f.e->'steps' end,
             'tempo_espera', f.e->>'waitTime',
             'cor', f.e->>'color',
             'dias', to_jsonb(public.dias_do_ingrediente(f.e->>'ingredient')),
             'origem', 'ideal',
             'passo_ideal', jsonb_build_object('periodo', f.per, 'indice', f.o - 1, 'id', f.e->'id', 'nome', f.e->>'name'))
           order by f.per, f.o), '[]'::jsonb)
      from (
        select 'am'::text as per, t.e, t.o from jsonb_array_elements(am) with ordinality as t(e, o) where 'am' = any(p_periodos)
        union all
        select 'pm'::text as per, t.e, t.o from jsonb_array_elements(pm) with ordinality as t(e, o) where 'pm' = any(p_periodos)
      ) f
     where jsonb_typeof(f.e) = 'object'
       and not (coalesce(sem_retinoide, false) and public.passo_tem_retinoide(f.e->>'name', f.e->>'ingredient'))
  );
end;
$$;

-- Paliativo do lote (até a etapa 4): os passos que ELA criou ('usuaria') ou pediu no chat
-- ('chat') continuam, no mesmo período, na ordem em que estavam — antes do protetor solar da
-- manhã. Não repete produto que o lote já pôs (mesmo item da estante) nem passo de mesmo nome.
create or replace function public.rotina_com_preservados(p_uid uuid, p_lista jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  saida jsonb := '[]'::jsonb;
  per text;
  doper jsonb;
  pres jsonb;
  k integer;
  i integer;
  norm_nome text;
begin
  foreach per in array array['am', 'pm'] loop
    select coalesce(jsonb_agg(x order by o), '[]'::jsonb) into doper
      from jsonb_array_elements(p_lista) with ordinality as t(x, o) where x->>'periodo' = per;

    -- O passo inteiro (com o id): se a lista virar proposta e o passo sumir até ela aplicar,
    -- ele volta igual.
    select coalesce(jsonb_agg(to_jsonb(m) - 'user_id' - 'ordem' - 'created_at' - 'updated_at' order by m.ordem), '[]'::jsonb)
      into pres
      from public.minha_rotina_passos m
     where m.user_id = p_uid and m.periodo = per and m.origem in ('usuaria', 'chat')
       and not exists (
         select 1 from jsonb_array_elements(doper) d
          where (m.colecao_item_id is not null and d->>'colecao_item_id' = m.colecao_item_id::text)
             or lower(trim(coalesce(d->>'nome', ''))) = lower(trim(coalesce(m.nome, ''))));

    -- Posição: antes do primeiro protetor solar do período; sem protetor, no fim.
    k := null;
    for i in 0 .. jsonb_array_length(doper) - 1 loop
      norm_nome := lower(coalesce(doper->i->>'nome', '') || ' ' || coalesce(doper->i->>'ingrediente', ''));
      if norm_nome ~ '(protetor|fps|spf|sunscreen|filtro solar|bloqueador)' then k := i; exit; end if;
    end loop;
    if k is null then
      doper := doper || pres;
    else
      doper := (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from jsonb_array_elements(doper) with ordinality t(x, o) where o <= k)
               || pres
               || (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from jsonb_array_elements(doper) with ordinality t(x, o) where o > k);
    end if;
    saida := saida || doper;
  end loop;
  return saida;
end;
$$;

-- ── 6. criar_minha_rotina (app, ao abrir a aba Rotina) ─────────────────────────
create or replace function public.criar_minha_rotina()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  lista jsonb;
  r jsonb;
begin
  if uid is null then
    raise exception 'sem sessão';
  end if;
  if not public.usa_gravador_unico(uid) then
    return public.criar_minha_rotina_antiga();
  end if;

  perform 1 from public.users where id = uid for update;
  if exists (select 1 from public.users where id = uid and minha_rotina_criada_em is not null) then
    return 0;
  end if;
  -- Já tem passos (não deveria, sem a data): não cria por cima, só marca.
  if exists (select 1 from public.minha_rotina_passos where user_id = uid) then
    update public.users set minha_rotina_criada_em = now() where id = uid;
    return 0;
  end if;

  lista := public.passos_da_ideal(uid);
  if lista is null or jsonb_array_length(lista) = 0 then
    return -1;
  end if;

  r := public.aplicar_rotina(uid, lista, 'criar', null, null, 'aplicar');
  update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = uid;
  return coalesce((r->>'gravados')::int, 0);
end;
$$;

-- ── 7. montar_minha_rotina_v2 (motor novo: geração, primeiro scan, compra) ─────
-- Sem Minha rotina: cria a rotina inteira, já com produto. Com Minha rotina: só põe produto
-- nos passos sem produto (mesmo índice da ideal ou mesmo nome). p_substituir: só contas de
-- motor_config.contas, com cópia recente.
create or replace function public.montar_minha_rotina_v2(p_uid uuid, p_passos jsonb, p_substituir boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  ja boolean;
  e jsonb;
  col uuid;
  alvo uuid;
  escolhidos uuid[] := '{}';
  produtos jsonb := '{}'::jsonb;
  lista jsonb;
  r jsonb;
begin
  if p_uid is null or p_passos is null or jsonb_typeof(p_passos) <> 'array' then
    raise exception 'entrada inválida';
  end if;
  if not public.usa_gravador_unico(p_uid) then
    return public.montar_minha_rotina_v2_antiga(p_uid, p_passos, p_substituir);
  end if;

  perform 1 from public.users where id = p_uid for update;
  if not found then return -1; end if;
  select minha_rotina_criada_em is not null or exists (select 1 from public.minha_rotina_passos m where m.user_id = p_uid)
    into ja from public.users where id = p_uid;

  if ja and p_substituir then
    if not exists (select 1 from public.motor_config c where c.id = 1 and p_uid = any(c.contas)) then
      raise exception 'substituir só vale para contas de motor_config.contas';
    end if;
    if not exists (select 1 from public.minha_rotina_backup b
                    where b.user_id = p_uid and b.criado_em > now() - interval '24 hours') then
      raise exception 'sem backup recente da Minha rotina';
    end if;
    ja := false;
  end if;

  if not ja then
    lista := public.passos_do_motor(p_uid, p_passos, 'ideal');
    r := public.aplicar_rotina(p_uid, lista, 'geracao', null, null, 'aplicar');
    update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = p_uid;
    return coalesce((r->>'gravados')::int, 0);
  end if;

  for e in select x from jsonb_array_elements(p_passos) as t(x) loop
    if jsonb_typeof(e) <> 'object' or (e->>'periodo') not in ('am', 'pm') then continue; end if;
    alvo := null;
    select m.id into alvo
      from public.minha_rotina_passos m
     where m.user_id = p_uid
       and m.periodo = e->>'periodo'
       and m.colecao_item_id is null and m.product_scan_id is null and m.produto_catalogo_id is null
       and not (m.id = any(escolhidos))
       and ((m.passo_ideal->>'indice') = (e->'passo_ideal'->>'indice')
            or lower(trim(coalesce(m.nome, ''))) = lower(trim(coalesce(e->>'nome', ''))))
     order by ((m.passo_ideal->>'indice') = (e->'passo_ideal'->>'indice')) desc nulls last, m.ordem
     limit 1;
    if alvo is null then continue; end if;
    col := public.motor_item_estante(p_uid, e->'produto');
    if col is null then continue; end if;
    escolhidos := escolhidos || alvo;
    produtos := produtos || jsonb_build_object(alvo::text, col);
  end loop;

  if cardinality(escolhidos) = 0 then
    return 0;
  end if;

  select jsonb_agg(case when produtos ? m.id::text
                        then jsonb_build_object('id', m.id, 'colecao_item_id', produtos->>(m.id::text))
                        else jsonb_build_object('id', m.id) end
                   order by m.periodo, m.ordem, m.created_at)
    into lista
    from public.minha_rotina_passos m where m.user_id = p_uid;
  r := public.aplicar_rotina(p_uid, lista, 'geracao', null, null, 'aplicar');
  return cardinality(escolhidos);
end;
$$;

-- ── 8. Lote antigo (builds antigas e o caminho de reserva da função) ──────────
create or replace function public.aplicar_lote_rotina(p_lote uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  dona uuid;
  r jsonb;
  l_criado timestamptz;
  l_base timestamptz;
  l_aceita boolean;
  lista jsonb;
  faltam text[] := '{}';
  ideal jsonb;
  res jsonb;
begin
  if not public.usa_gravador_unico((select l.user_id from public.rotina_lotes l where l.id = p_lote)) then
    return public.aplicar_lote_rotina_antiga(p_lote);
  end if;
  select l.user_id, l.resultado, l.criado_em, l.base_em, l.aceita_proposta into dona, r, l_criado, l_base, l_aceita
    from public.rotina_lotes l
   where l.id = p_lote and l.status in ('processando', 'pronto')
   for update;
  if dona is null or r is null then
    raise exception 'lote não encontrado ou sem resultado';
  end if;
  if uid is null then
    if coalesce(auth.role(), '') <> 'service_role' then
      raise exception 'sem sessão';
    end if;
    uid := dona;
  elsif uid <> dona then
    raise exception 'lote de outra usuária';
  end if;

  -- Rotina montada vazia (nenhum produto serviu): não apaga a rotina atual.
  if coalesce(jsonb_array_length(r->'rotina'->'am'), 0) + coalesce(jsonb_array_length(r->'rotina'->'pm'), 0) = 0 then
    update public.rotina_lotes set rotina_status = 'vazia' where id = p_lote;
    return 0;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'periodo', s.per,
           'nome', nullif(trim(s.e->>'passo'), ''),
           'instrucao', s.e->>'instrucao',
           'dias', case when jsonb_typeof(s.e->'dias') = 'array' and jsonb_array_length(s.e->'dias') > 0 then s.e->'dias' end,
           'origem', 'ia_produtos',
           'colecao_item_id', prod->>'colecao_item_id',
           'aviso_nivel', case when prod->>'nivel_aviso' in ('leve', 'forte') then prod->>'nivel_aviso' else 'nenhum' end,
           'aviso_texto', case when prod->>'nivel_aviso' in ('leve', 'forte') then prod->>'motivo' end)
         order by s.per, s.o), '[]'::jsonb)
    into lista
    from (
      select 'am'::text as per, t.e, t.o from jsonb_array_elements(coalesce(r->'rotina'->'am', '[]'::jsonb)) with ordinality as t(e, o)
      union all
      select 'pm'::text as per, t.e, t.o from jsonb_array_elements(coalesce(r->'rotina'->'pm', '[]'::jsonb)) with ordinality as t(e, o)
    ) s
    left join lateral (
      select p from jsonb_array_elements(coalesce(r->'produtos', '[]'::jsonb)) p
       where (p->>'indice')::int = (s.e->>'produto_indice')::int
       limit 1
    ) pp(prod) on true;

  -- Período que o lote deixou vazio: completa com a rotina ideal (correção de 08/12/2026).
  if not exists (select 1 from jsonb_array_elements(lista) x where x->>'periodo' = 'am') then faltam := faltam || 'am'::text; end if;
  if not exists (select 1 from jsonb_array_elements(lista) x where x->>'periodo' = 'pm') then faltam := faltam || 'pm'::text; end if;
  if cardinality(faltam) > 0 then
    ideal := public.passos_da_ideal(uid, faltam);
    if ideal is not null then lista := lista || ideal; end if;
  end if;

  lista := public.rotina_com_preservados(uid, lista);
  -- Build antiga não mostra proposta: aplica direto, como antes (com os passos dela preservados).
  res := public.aplicar_rotina(uid, lista, case when l_base is not null then 'compra' else 'lote_antigo' end,
                               null, coalesce(l_base, l_criado), case when l_aceita then 'propor' else 'aplicar' end,
                               jsonb_build_object('lote', p_lote));

  update public.rotina_lotes
     set rotina_status = res->>'status',
         versao_id = (res->>'versao_id')::uuid,
         aplicado_em = case when res->>'status' in ('aplicada', 'igual') then now() else aplicado_em end
   where id = p_lote;
  if res->>'status' in ('aplicada', 'igual') then
    update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = uid;
  end if;
  return coalesce((res->>'gravados')::int, 0);
end;
$$;

-- ── 9. Lote novo (motor v2) ───────────────────────────────────────────────────
create or replace function public.aplicar_lote_rotina_v2(p_lote uuid, p_passos jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  dona uuid;
  l_criado timestamptz;
  l_base timestamptz;
  l_aceita boolean;
  b_passos jsonb;
  b_proto jsonb;
  b_rec jsonb;
  b_criada timestamptz;
  lista jsonb;
  res jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'só o service role';
  end if;
  if p_passos is null or jsonb_typeof(p_passos) <> 'array' then
    raise exception 'entrada inválida';
  end if;
  if not public.usa_gravador_unico((select l.user_id from public.rotina_lotes l where l.id = p_lote)) then
    return public.aplicar_lote_rotina_v2_antiga(p_lote, p_passos);
  end if;

  select l.user_id, l.criado_em, l.base_em, l.aceita_proposta into dona, l_criado, l_base, l_aceita
    from public.rotina_lotes l
   where l.id = p_lote and l.status = 'processando'
   for update;
  if dona is null then
    raise exception 'lote não encontrado ou não está processando';
  end if;

  -- Rotina montada vazia: não apaga a rotina atual.
  if jsonb_array_length(p_passos) = 0 then
    update public.rotina_lotes set rotina_status = 'vazia' where id = p_lote;
    return 0;
  end if;

  perform 1 from public.users where id = dona for update;

  -- Cópia da rotina atual (como antes; a versão também fica em rotina_versoes).
  select coalesce(jsonb_agg(to_jsonb(m) order by m.periodo, m.ordem), '[]'::jsonb)
    into b_passos from public.minha_rotina_passos m where m.user_id = dona;
  select to_jsonb(p) into b_proto from public.protocolos p where p.user_id = dona order by p.updated_at desc limit 1;
  select to_jsonb(r) into b_rec from public.recomendacoes_produtos r where r.user_id = dona;
  select u.minha_rotina_criada_em into b_criada from public.users u where u.id = dona;
  insert into public.minha_rotina_backup (user_id, motivo, passos, protocolo, recomendacao, minha_rotina_criada_em)
  values (dona, 'lote:' || p_lote::text, b_passos, b_proto, b_rec, b_criada);

  lista := public.rotina_com_preservados(dona, public.passos_do_motor(dona, p_passos, 'ia_produtos'));
  -- Build antiga não mostra proposta: aplica direto, como antes (com os passos dela preservados).
  res := public.aplicar_rotina(dona, lista, case when l_base is not null then 'compra' else 'lote' end,
                               null, coalesce(l_base, l_criado), case when l_aceita then 'propor' else 'aplicar' end,
                               jsonb_build_object('lote', p_lote));

  update public.rotina_lotes
     set rotina_status = res->>'status',
         versao_id = (res->>'versao_id')::uuid,
         aplicado_em = case when res->>'status' in ('aplicada', 'igual') then now() else aplicado_em end
   where id = p_lote;
  if res->>'status' = 'aplicada' then
    -- Como antes: a rotina do lote é uma rotina nova (aviso "a ideal mudou" conta a partir daqui).
    update public.users set minha_rotina_criada_em = now() where id = dona;
  end if;
  return coalesce((res->>'gravados')::int, 0);
end;
$$;

-- ── 10. Ela aplica uma proposta (app; tela da etapa 5) ─────────────────────────
create or replace function public.aplicar_proposta(p_versao uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v public.rotina_versoes;
  res jsonb;
begin
  if uid is null then raise exception 'sem sessão'; end if;
  select * into v from public.rotina_versoes where id = p_versao and user_id = uid for update;
  if v.id is null or v.status <> 'proposta' then
    raise exception 'proposta não encontrada';
  end if;
  res := public.aplicar_rotina(uid, v.passos, 'proposta', null, null, 'aplicar',
                               jsonb_build_object('proposta', v.id, 'origem_proposta', v.origem));
  update public.rotina_versoes set status = 'descartada', decidida_em = now()
   where id = v.id;
  update public.rotina_versoes set resumo = resumo || jsonb_build_object('aplicou_proposta', v.id)
   where id = (res->>'versao_id')::uuid and res->>'status' = 'aplicada';
  update public.rotina_lotes set rotina_status = 'aplicada', aplicado_em = now()
   where versao_id = v.id and user_id = uid;
  return res;
end;
$$;

-- "Manter a atual": ela recusa a proposta (a rotina não muda; a recusa fica registrada).
create or replace function public.recusar_proposta(p_versao uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v public.rotina_versoes;
begin
  if uid is null then raise exception 'sem sessão'; end if;
  select * into v from public.rotina_versoes where id = p_versao and user_id = uid for update;
  if v.id is null then raise exception 'proposta não encontrada'; end if;
  if v.status <> 'proposta' then return; end if;  -- já decidida: nada a fazer
  update public.rotina_versoes
     set status = 'descartada', decidida_em = now(), resumo = resumo || jsonb_build_object('recusada', true)
   where id = v.id;
  update public.rotina_lotes set rotina_status = 'recusada' where versao_id = v.id and user_id = uid;
  perform public.registrar_evento_rotina(uid, 'rotina_proposta_recusada', jsonb_build_object(
    'origem', v.origem, 'versao_id', v.id,
    'minutos_desde_proposta', round(extract(epoch from now() - v.criada_em)::numeric / 60, 1)));
end;
$$;

-- ── 11. Permissões ────────────────────────────────────────────────────────────
revoke all on function public.rotina_retrato(uuid) from public, anon, authenticated;
revoke all on function public.minha_rotina_edicao() from public, anon, authenticated;
revoke all on function public.aplicar_rotina(uuid, jsonb, text, bigint, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.aplicar_rotina(uuid, jsonb, text, bigint, timestamptz, text, jsonb) to service_role;
revoke all on function public.passos_do_motor(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.passos_da_ideal(uuid, text[]) from public, anon, authenticated;
revoke all on function public.rotina_com_preservados(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.criar_minha_rotina() from public, anon;
grant execute on function public.criar_minha_rotina() to authenticated;
revoke all on function public.montar_minha_rotina_v2(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.montar_minha_rotina_v2(uuid, jsonb, boolean) to service_role;
revoke all on function public.aplicar_lote_rotina(uuid) from public, anon;
grant execute on function public.aplicar_lote_rotina(uuid) to authenticated, service_role;
revoke all on function public.aplicar_lote_rotina_v2(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.aplicar_lote_rotina_v2(uuid, jsonb) to service_role;
revoke all on function public.aplicar_proposta(uuid) from public, anon;
grant execute on function public.aplicar_proposta(uuid) to authenticated;
revoke all on function public.recusar_proposta(uuid) from public, anon;
grant execute on function public.recusar_proposta(uuid) to authenticated;
revoke all on function public.usa_gravador_unico(uuid) from public, anon, authenticated;
grant execute on function public.usa_gravador_unico(uuid) to service_role;
revoke all on function public.criar_minha_rotina_antiga() from public, anon, authenticated;
revoke all on function public.montar_minha_rotina_v2_antiga(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.aplicar_lote_rotina_antiga(uuid) from public, anon, authenticated;
revoke all on function public.aplicar_lote_rotina_v2_antiga(uuid, jsonb) from public, anon, authenticated;

-- ── 12. v0: retrato de todas as Minhas rotinas de hoje (nada é apagado) ─────────
insert into public.rotina_versoes (user_id, status, origem, revisao, passos, resumo, criada_em, decidida_em)
select u.user_id, 'aplicada', 'v0', 1, public.rotina_retrato(u.user_id),
       jsonb_build_object('passos', u.n), u.ultima, now()
  from (select m.user_id, count(*) as n, max(coalesce(m.updated_at, m.created_at)) as ultima
          from public.minha_rotina_passos m group by m.user_id) u
 where not exists (select 1 from public.rotina_versoes v where v.user_id = u.user_id);

insert into public.rotina_estado (user_id, revisao, versao_id, alterada_em, alterada_por, mudanca_em)
select v.user_id, 1, v.id, v.criada_em, 'v0', v.criada_em
  from public.rotina_versoes v
 where v.origem = 'v0'
on conflict (user_id) do nothing;
