-- Produto dela com prioridade e passo em dobro por categoria (aprovado em 09/dez/2026).
-- Só vale para as contas do gravador único (`usa_gravador_unico`): é onde a
-- `rotina_com_preservados` roda (lote novo, lote antigo e compra).
--
--   1. Passo dela (`usuaria`, `chat` ou `scan_avulso`: ela escaneou e pôs na rotina) com produto "tenho" + passo do motor equivalente →
--      fica o passo dela, no lugar do do motor. Sem produto dela → fica o do motor.
--   2. Equivalente = mesmo período e mesma categoria (`categoria_passo`: limpeza, demaquilante,
--      tônico, hidratante, protetor, olhos) ou o mesmo nome. Sérum/tratamento só pelo mesmo nome:
--      séruns diferentes convivem. Sem categoria (água termal, máscara, labial…), só pelo nome.
--   3. O lote manda em `rotina_lotes.resultado.fora_colecao` os produtos que o motor deixou de
--      fora por segurança. Passo dela com um deles fica, com o motivo no aviso do passo.
--      A trava (`trava_minha_rotina`) continua valendo como antes.
--   4. Evento `rotina_produto_dela_mantido` em `rotina_eventos` quando o passo dela fica no
--      lugar do do motor.
-- Volta: supabase/rollback/20261231250000_rotina_produto_dela_volta.sql

-- ── Categoria do passo, pelo nome ─────────────────────────────────────────────
create or replace function public.categoria_passo(p_nome text)
returns text
language sql
immutable
as $$
  select case
    -- Fora da comparação por categoria (só pelo nome): não são o passo do rosto.
    when t ~ '(labial|labio|\mlip|mascara|\mmask|essencia|essence|bruma|\mmist\M|agua termal|spray)' then null
    when t ~ '(olhos|\molho\M|\meye|palpebra|olheira)' then 'olhos'
    -- Protetor em pó / retoque é a reaplicação do dia: convive com o protetor.
    when t ~ '(protetor|fps|spf|filtro solar|sunscreen|bloqueador)' and t ~ '(\mpo\M|retoque|reaplica)' then null
    when t ~ '(protetor|fps|spf|filtro solar|sunscreen|bloqueador)' then 'protetor'
    -- Dupla limpeza da noite (demaquilante + limpeza) é do motor: são duas categorias.
    when t ~ '(demaquil|micelar|oleo de limpeza|balm de limpeza|balsamo de limpeza|clea?n?sing oil|cleansing balm|makeup remover)' then 'demaquilante'
    when t ~ '(limpeza|limpador|cleanser|sabonete|espuma|face wash)' then 'limpeza'
    when t ~ '(tonico|toner|tonifica)' then 'tonico'
    when t ~ '(serum|tratamento|ampola|booster|concentrado)' then 'serum'
    when t ~ '(hidratante|hidratacao|moistur|creme hidrat|gel hidrat|emulsao|gel-creme|gel creme)' then 'hidratante'
    else null end
  from (select translate(lower(coalesce(p_nome, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') t) s
$$;

-- Dois passos do mesmo período fazem o mesmo papel?
create or replace function public.passos_equivalentes(p_a text, p_b text)
returns boolean
language sql
immutable
as $$
  select lower(trim(coalesce(p_a, ''))) = lower(trim(coalesce(p_b, '')))
      or (public.categoria_passo(p_a) is not null
          and public.categoria_passo(p_a) <> 'serum'
          and public.categoria_passo(p_a) = public.categoria_passo(p_b))
$$;

-- ── Passos dela na lista nova (versão com o contexto do lote) ─────────────────
create or replace function public.rotina_com_preservados(p_uid uuid, p_lista jsonb, p_contexto jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx jsonb := coalesce(p_contexto, '{}'::jsonb);
  saida jsonb := '[]'::jsonb;
  per text;
  doper jsonb;
  pres jsonb;
  passo jsonb;
  f jsonb;
  h record;
  k integer;
  i integer;
  alvo integer;
  tem_igual boolean;
  usados integer[];
  norm_nome text;
begin
  foreach per in array array['am', 'pm'] loop
    select coalesce(jsonb_agg(x order by o), '[]'::jsonb) into doper
      from jsonb_array_elements(p_lista) with ordinality as t(x, o) where x->>'periodo' = per;
    pres := '[]'::jsonb;
    usados := '{}';

    for h in
      select to_jsonb(m) - 'user_id' - 'ordem' - 'created_at' - 'updated_at' as passo, m.nome, m.colecao_item_id,
             exists (select 1 from public.colecao_produtos c
                      where c.id = m.colecao_item_id and c.user_id = p_uid and c.status = 'tenho') as produto_dela
        from public.minha_rotina_passos m
       where m.user_id = p_uid and m.periodo = per and m.origem in ('usuaria', 'chat', 'scan_avulso')
       order by m.ordem
    loop
      -- O produto dela já está na lista nova: o passo do motor leva o produto.
      if h.colecao_item_id is not null and exists (
           select 1 from jsonb_array_elements(doper) d where d->>'colecao_item_id' = h.colecao_item_id::text) then
        continue;
      end if;

      -- O passo inteiro (com o id): se a lista virar proposta e o passo sumir até ela aplicar,
      -- ele volta igual. O motor deixou o produto dela de fora por segurança → o motivo fica visível.
      passo := h.passo;
      f := null;
      if h.colecao_item_id is not null then
        select x into f from jsonb_array_elements(coalesce(ctx->'fora', '[]'::jsonb)) x
         where x->>'colecao_item_id' = h.colecao_item_id::text and x->>'nivel' in ('leve', 'forte') limit 1;
      end if;
      if f is not null and (case f->>'nivel' when 'forte' then 2 else 1 end)
                         > (case coalesce(passo->>'aviso_nivel', 'nenhum') when 'forte' then 2 when 'leve' then 1 else 0 end) then
        passo := passo || jsonb_build_object('aviso_nivel', f->>'nivel', 'aviso_texto', f->>'texto');
      end if;

      -- Passo do motor que faz o mesmo papel (o primeiro ainda não trocado por outro passo dela).
      alvo := null;
      tem_igual := false;
      for i in 0 .. jsonb_array_length(doper) - 1 loop
        if public.passos_equivalentes(h.nome, doper->i->>'nome') then
          tem_igual := true;
          if not (i = any(usados)) then alvo := i; exit; end if;
        end if;
      end loop;

      if not tem_igual then
        -- Nenhum passo da lista faz o mesmo papel: o dela fica (antes do protetor).
        pres := pres || passo;
      elsif alvo is null then
        -- Outro passo dela já ocupou o lugar: com produto dela fica também (escolha dela); sem, sai.
        if h.produto_dela then pres := pres || passo; end if;
      elsif h.produto_dela then
        -- Mesmo papel e ela tem o produto: fica o dela, no lugar do do motor.
        perform public.registrar_evento_rotina(p_uid, 'rotina_produto_dela_mantido', jsonb_build_object(
          'periodo', per, 'passo', h.nome, 'no_lugar_de', doper->alvo->>'nome',
          'motor_tinha_produto', (doper->alvo->>'colecao_item_id') is not null,
          'motivo_fora', f->>'tipo', 'lote', ctx->>'lote'));
        doper := jsonb_set(doper, array[alvo::text], passo);
        usados := usados || alvo;
      end if;
      -- Mesmo papel sem produto dela: fica só o do motor.
    end loop;

    -- Posição dos que ficam: antes do primeiro protetor solar do período; sem protetor, no fim.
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

-- A de 2 argumentos (compra e lote antigo) usa a regra nova, sem o contexto do lote.
create or replace function public.rotina_com_preservados(p_uid uuid, p_lista jsonb)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.rotina_com_preservados(p_uid, p_lista, null::jsonb)
$$;

-- ── Lote novo: passa ao preservador o que o motor deixou de fora ──────────────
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
  l_fora jsonb;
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

  select l.user_id, l.criado_em, l.base_em, l.aceita_proposta,
         case when jsonb_typeof(l.resultado->'fora_colecao') = 'array' then l.resultado->'fora_colecao' end
    into dona, l_criado, l_base, l_aceita, l_fora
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

  lista := public.rotina_com_preservados(dona, public.passos_do_motor(dona, p_passos, 'ia_produtos'),
                                        jsonb_build_object('lote', p_lote, 'fora', coalesce(l_fora, '[]'::jsonb)));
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

revoke all on function public.categoria_passo(text) from public, anon, authenticated;
revoke all on function public.passos_equivalentes(text, text) from public, anon, authenticated;
revoke all on function public.rotina_com_preservados(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.rotina_com_preservados(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.aplicar_lote_rotina_v2(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.aplicar_lote_rotina_v2(uuid, jsonb) to service_role;
