-- ─────────────────────────────────────────────────────────────────────────────
-- Boas-vindas para a EX-CONVIDADA (30/nov/2026).
--
-- Quem era convidada de um grupo e assina pelo app passa pelas boas-vindas (pós-compra v2) sem
-- cadastro — a conta já existe. Até aqui ninguém creditava (o app só creditava depois do
-- cadastro) e, mesmo que creditasse, `boas_vindas` a recusaria como "conta antiga": ela tem
-- pontos de check-in/scan, às vezes skincare registrado, e conta com mais de 7 dias.
--
-- Regra nova: a regra de "conta antiga" continua igual para todo mundo, MENOS para quem passa
-- em `ex_convidada_recem_assinante`:
--   1. entrou em algum grupo como convidada (`grupo_membros.tipo = 'convidada'`);
--   2. é assinante agora (`assinante()`, a regra única do servidor);
--   3. a assinatura dela COMEÇOU (ou voltou) nos últimos 7 dias: evento de compra/renovação/
--      reativação/troca de plano da transação dela em `loja_eventos`, OU compra transferida para
--      ela (`assinatura_transferencias`, "Restaurar"), OU conta de teste (`contas_teste`);
--   4. nunca recebeu a cortesia de boas-vindas (`boas_vindas_cortesia`, 26/nov/2026).
-- Continua valendo para ela: uma vez por conta (`ja_recebeu`), pacto + produtos (teto 7),
-- nível visto e sequência de 1 dia. `decisao.ex_convidada = true` marca o crédito.
-- O que NÃO passa: conta antiga que nunca foi convidada; ex-convidada que não assinou;
-- ex-convidada que assinou há mais de 7 dias.
--
-- Parte da `boas_vindas` de produção (= 20261228120000_boas_vindas_cortesia, conferida no ar em
-- 30/nov/2026). Só muda o miolo (mesma assinatura); o teto de produtos padrão (sem config)
-- passa de 10 para 7, como na config (migration 20261231120000).
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.ex_convidada_recem_assinante(p_uid uuid, p_agora timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.grupo_membros g where g.user_id = p_uid and g.tipo = 'convidada')
     and public.assinante(p_uid)
     and not exists (select 1 from public.pontos_eventos e where e.user_id = p_uid and e.acao = 'boas_vindas_cortesia')
     and (
       exists (select 1 from public.contas_teste t where t.user_id = p_uid)
       or exists (
         select 1 from public.assinatura_transferencias t
          where t.para_user_id = p_uid and t.criado_em >= p_agora - interval '7 days')
       or exists (
         select 1
           from public.assinaturas_loja a
           join public.loja_eventos e on e.original_transaction_id = a.original_transaction_id
          where a.user_id = p_uid
            and a.status in ('ativa', 'cancelada', 'problema_cobranca')
            and a.expira_em > p_agora
            -- `loja_eventos.tipo` fica em minúsculas em produção (`initial_purchase`); lower() por segurança.
            and lower(e.tipo) in ('initial_purchase', 'renewal', 'uncancellation', 'product_change')
            and e.ocorrido_em >= p_agora - interval '7 days')
     );
$$;

revoke all on function public.ex_convidada_recem_assinante(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.ex_convidada_recem_assinante(uuid, timestamptz) to service_role;

create or replace function public.boas_vindas(p_uid uuid, p_produtos integer default 0, p_agora timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  hoje date := public.dia_sessao(p_agora);
  pts integer;
  pts_pacto integer;
  n_prod integer;
  novo uuid;
  soma jsonb;
  s public.sequencias%rowtype;
  ex_conv boolean := false;
begin
  select boas_vindas into cfg from public.cartas_config where id = 1;
  if cfg is null or not coalesce((cfg ->> 'ativa')::boolean, true) then
    raise log 'boas_vindas recusada: desligada uid=%', p_uid;
    return jsonb_build_object('ok', false, 'motivo', 'desligada');
  end if;
  -- Quem já ganhou a cortesia de boas-vindas (26/nov) também já recebeu (como na 20261228120000).
  if exists (select 1 from public.pontos_eventos where user_id = p_uid and acao in ('boas_vindas', 'boas_vindas_cortesia')) then
    raise log 'boas_vindas recusada: ja_recebeu uid=%', p_uid;
    return jsonb_build_object('ok', false, 'motivo', 'ja_recebeu');
  end if;
  -- "Conta antiga" (26/nov/2026): skincare registrado, OU algum evento de pontos que não seja o
  -- scan do rosto, OU conta com mais de 7 dias. Exceção (30/nov/2026): ex-convidada que acabou
  -- de assinar (ver o topo do arquivo).
  if exists (select 1 from public.rotinas_concluidas where user_id = p_uid)
     or exists (select 1 from public.pontos_eventos where user_id = p_uid and acao <> 'scan_rosto')
     or coalesce((select created_at from auth.users where id = p_uid) < p_agora - interval '7 days', false) then
    ex_conv := public.ex_convidada_recem_assinante(p_uid, p_agora);
    if not ex_conv then
      raise log 'boas_vindas recusada: conta_antiga uid=%', p_uid;
      return jsonb_build_object('ok', false, 'motivo', 'conta_antiga');
    end if;
  end if;

  pts_pacto := greatest(coalesce((cfg ->> 'pontos')::int, 100), 0);
  n_prod := least(greatest(coalesce(p_produtos, 0), 0), greatest(coalesce((cfg ->> 'produtos_max')::int, 7), 0));
  pts := pts_pacto + n_prod * greatest(coalesce((cfg ->> 'pontos_produto')::int, 20), 0);
  insert into public.pontos_eventos (user_id, dia, acao, pontos, base, decisao)
  values (p_uid, hoje, 'boas_vindas', pts, pts,
          jsonb_build_object('origem', 'boas_vindas', 'pacto', pts_pacto, 'produtos', n_prod, 'ex_convidada', ex_conv))
  on conflict (user_id, dia, acao) do nothing
  returning id into novo;
  if novo is null then
    raise log 'boas_vindas recusada: ja_recebeu (mesmo dia) uid=%', p_uid;
    return jsonb_build_object('ok', false, 'motivo', 'ja_recebeu');
  end if;

  soma := public.v2_somar(p_uid, pts);
  update public.pontos_usuario
     set nivel_visto = greatest(nivel_visto, nivel), atualizado_em = now()
   where user_id = p_uid;

  -- Sequência de 1 dia só para quem ainda não tem (a ex-convidada pode ter uma sequência real:
  -- `where atual = 0` não mexe nela).
  if coalesce((cfg ->> 'sequencia')::int, 1) > 0 then
    insert into public.sequencias (user_id) values (p_uid) on conflict do nothing;
    update public.sequencias
       set atual = 1, recorde = greatest(recorde, 1), ultimo_dia = hoje, atualizada_em = now()
     where user_id = p_uid and atual = 0
    returning * into s;
  end if;

  return jsonb_build_object('ok', true, 'pontos', pts, 'pacto', pts_pacto, 'produtos', n_prod,
                            'sequencia', coalesce(s.atual, 1),
                            'ex_convidada', ex_conv) || soma;
end;
$$;

revoke all on function public.boas_vindas(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.boas_vindas(uuid, integer, timestamptz) to service_role;
