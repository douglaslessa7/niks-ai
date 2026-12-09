-- ─────────────────────────────────────────────────────────────────────────────
-- Montador antigo ("Montar minha rotina"): período vazio passa a ser completado
-- com a rotina ideal.
--
-- Por quê (08/12/2026): `aplicar_lote_rotina` gravava só os períodos em que algum
-- produto de casa serviu. Se a noite (ou a manhã) ficava vazia, ela marcava
-- `minha_rotina_criada_em` e o `criar_minha_rotina` nunca mais criava aquele
-- período. 18 usuárias ficaram sem rotina da noite.
--
-- Correção: depois do insert dos passos do lote e antes do update de
-- `minha_rotina_criada_em`, cada período (am/pm) que ficou sem nenhum passo é
-- completado com a rotina ideal mais recente (`protocolos`), com a mesma lógica do
-- `criar_minha_rotina` (20261009150000): origem 'ideal', `passo_ideal`,
-- `dias_do_ingrediente`, pulando retinoide para pregnant/breastfeeding/trying.
-- O retorno (n) passa a somar os passos extras.
--
-- JÁ APLICADA EM PRODUÇÃO MANUALMENTE (08/12/2026). Esta migration só registra no
-- repositório a versão que está no banco. Parte da 20261009190000.
-- ─────────────────────────────────────────────────────────────────────────────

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

  -- Período (am/pm) sem nenhum passo do lote: completa com a rotina ideal mais
  -- recente, como o criar_minha_rotina faria (senão ele nunca mais cria, porque
  -- minha_rotina_criada_em fica marcado logo abaixo).
  if not exists (select 1 from public.minha_rotina_passos where user_id = uid and periodo = 'am')
     or not exists (select 1 from public.minha_rotina_passos where user_id = uid and periodo = 'pm') then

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
              union all
              select 'pm'::text as per, t.e, t.o from jsonb_array_elements(ideal_pm) with ordinality as t(e, o)
            ) s
           where jsonb_typeof(s.e) = 'object'
             and not exists (select 1 from public.minha_rotina_passos mp
                              where mp.user_id = uid and mp.periodo = s.per)
             and not (coalesce(sem_retinoide, false)
                      and public.passo_tem_retinoide(s.e->>'name', s.e->>'ingredient'))
        ) f;
      get diagnostics extra = row_count;
      n := n + extra;
    end if;
  end if;

  -- A cópia da ideal (criar_minha_rotina) não pode recriar por cima depois.
  update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = uid;
  update public.rotina_lotes set aplicado_em = now() where id = p_lote;
  return n;
end;
$$;

revoke all on function public.aplicar_lote_rotina(uuid) from public;
grant execute on function public.aplicar_lote_rotina(uuid) to authenticated, service_role;
