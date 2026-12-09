-- ─────────────────────────────────────────────────────────────────────────────
-- VOLTA da migration 20261231170000_rotina_gravador_unico (NÃO é migration: rodar à mão,
-- só com OK, pelo SQL editor ou `supabase db query --linked -f <este arquivo>`).
--
-- Primeiro degrau (instantâneo, sem este arquivo): desligar a chave.
--   update public.rotina_config set gravador = 'desligado' where id = 1;
-- Todo mundo volta às funções de antes (`*_antiga`), e as funções novas das Edge Functions
-- voltam ao caminho antigo (elas consultam `usa_gravador_unico`).
--
-- Este arquivo (volta completa):
--   1. desliga a chave;
--   2. devolve as quatro funções com o corpo que estava no banco em 09/12/2026
--      (pg_get_functiondef; a do lote antigo é a da migration 20261231160000);
--   3. devolve as permissões de antes (sem o EXECUTE de `anon` em aplicar_lote_rotina, que
--      já estava fora do padrão);
--   4. tira o gatilho `minha_rotina_edicao` (a única coisa nova que roda em toda edição).
-- Fica, sem uso: rotina_config, rotina_estado, rotina_versoes (com a v0 e o que tiver sido
-- gravado), as colunas novas de rotina_lotes e colecao_produtos e as funções novas
-- (aplicar_rotina, *_antiga, etc.). Nada é apagado.
--
-- Tempo: só troca definição de função e tira um gatilho, sem tocar em linha. No PGlite, com
-- 22 mil passos, menos de 0,1 s. Em produção, o que pode demorar é esperar o lock do
-- `drop trigger` (bloqueio curto em minha_rotina_passos): lock_timeout de 5 s; se estourar,
-- rodar de novo.
-- ─────────────────────────────────────────────────────────────────────────────
set lock_timeout = '5s';
begin;

update public.rotina_config set gravador = 'desligado' where id = 1;

CREATE OR REPLACE FUNCTION public.criar_minha_rotina()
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

CREATE OR REPLACE FUNCTION public.montar_minha_rotina_v2(p_uid uuid, p_passos jsonb, p_substituir boolean DEFAULT false)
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

CREATE OR REPLACE FUNCTION public.aplicar_lote_rotina_v2(p_lote uuid, p_passos jsonb)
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

CREATE OR REPLACE FUNCTION public.aplicar_lote_rotina(p_lote uuid)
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

revoke all on function public.criar_minha_rotina() from public;
grant execute on function public.criar_minha_rotina() to authenticated;
revoke all on function public.montar_minha_rotina_v2(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.montar_minha_rotina_v2(uuid, jsonb, boolean) to service_role;
revoke all on function public.aplicar_lote_rotina_v2(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.aplicar_lote_rotina_v2(uuid, jsonb) to service_role;
revoke all on function public.aplicar_lote_rotina(uuid) from public, anon;
grant execute on function public.aplicar_lote_rotina(uuid) to authenticated, service_role;

drop trigger if exists minha_rotina_edicao on public.minha_rotina_passos;

commit;
