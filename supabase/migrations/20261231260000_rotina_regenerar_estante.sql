-- Etapa 4 do plano da estante (09/dez/2026, aprovada): a geração depois da compra e a
-- regeneração montam a Minha rotina a partir da estante (`recomendar-produtos`,
-- `_shared/motor/estante.ts`) e gravam por aqui.
--
-- `regenerar_minha_rotina(p_uid, p_passos, p_fora)`:
--   · conta fora da chave do gravador único → exatamente como antes (`montar_minha_rotina_v2`,
--     sem substituir: só preenche o produto de passos vazios);
--   · sem Minha rotina → cria com os passos do motor (como a `montar_minha_rotina_v2`);
--   · com Minha rotina → cópia (minha_rotina_backup), troca SÓ os passos do motor e preserva os
--     dela (`rotina_com_preservados`, com o motivo do que o motor deixou de fora por segurança),
--     gravando pela `aplicar_rotina` (origem 'geracao'). A build da loja não mostra proposta:
--     aplica direto, como o lote dela.
-- A trava (passo contraindicado não entra) continua no gatilho de `minha_rotina_passos`.
-- Nada muda para quem não está na chave. Volta: supabase/rollback/20261231260000_rotina_regenerar_estante_volta.sql.

create or replace function public.regenerar_minha_rotina(p_uid uuid, p_passos jsonb, p_fora jsonb default '[]'::jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  ja boolean;
  b_passos jsonb;
  b_proto jsonb;
  b_rec jsonb;
  b_criada timestamptz;
  lista jsonb;
  res jsonb;
begin
  if p_uid is null or p_passos is null or jsonb_typeof(p_passos) <> 'array' then
    raise exception 'entrada inválida';
  end if;
  if not public.usa_gravador_unico(p_uid) then
    return public.montar_minha_rotina_v2(p_uid, p_passos, false);
  end if;
  -- Rotina montada vazia: não apaga a rotina atual.
  if jsonb_array_length(p_passos) = 0 then
    return 0;
  end if;

  perform 1 from public.users where id = p_uid for update;
  if not found then return -1; end if;
  select u.minha_rotina_criada_em into b_criada from public.users u where u.id = p_uid;
  ja := b_criada is not null or exists (select 1 from public.minha_rotina_passos m where m.user_id = p_uid);

  if not ja then
    res := public.aplicar_rotina(p_uid, public.passos_do_motor(p_uid, p_passos, 'ideal'), 'geracao', null, null, 'aplicar',
                                 jsonb_build_object('estante', true));
    update public.users set minha_rotina_criada_em = coalesce(minha_rotina_criada_em, now()) where id = p_uid;
    return coalesce((res->>'gravados')::int, 0);
  end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.periodo, m.ordem), '[]'::jsonb)
    into b_passos from public.minha_rotina_passos m where m.user_id = p_uid;
  select to_jsonb(p) into b_proto from public.protocolos p where p.user_id = p_uid order by p.updated_at desc limit 1;
  select to_jsonb(r) into b_rec from public.recomendacoes_produtos r where r.user_id = p_uid;
  insert into public.minha_rotina_backup (user_id, motivo, passos, protocolo, recomendacao, minha_rotina_criada_em)
  values (p_uid, 'regeneracao', b_passos, b_proto, b_rec, b_criada);

  lista := public.rotina_com_preservados(p_uid, public.passos_do_motor(p_uid, p_passos, 'ideal'),
                                        jsonb_build_object('fora', case when jsonb_typeof(p_fora) = 'array' then p_fora else '[]'::jsonb end));
  res := public.aplicar_rotina(p_uid, lista, 'geracao', null, null, 'aplicar',
                               jsonb_build_object('estante', true, 'regeneracao', true));
  if res->>'status' = 'aplicada' then
    -- Como no lote: a rotina regenerada é uma rotina nova (aviso "a ideal mudou" conta daqui).
    update public.users set minha_rotina_criada_em = now() where id = p_uid;
  end if;
  return coalesce((res->>'gravados')::int, 0);
end;
$$;
revoke all on function public.regenerar_minha_rotina(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.regenerar_minha_rotina(uuid, jsonb, jsonb) to service_role;
