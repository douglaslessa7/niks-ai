-- Volta da 20261231250000_rotina_produto_dela.sql: as funções como estavam na
-- 20261231170000_rotina_gravador_unico.sql (no ar até esta migration). Uma transação.
begin;
set local lock_timeout = '3s';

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

drop function if exists public.rotina_com_preservados(uuid, jsonb, jsonb);
drop function if exists public.passos_equivalentes(text, text);
drop function if exists public.categoria_passo(text);

revoke all on function public.rotina_com_preservados(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.aplicar_lote_rotina_v2(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.aplicar_lote_rotina_v2(uuid, jsonb) to service_role;
commit;
