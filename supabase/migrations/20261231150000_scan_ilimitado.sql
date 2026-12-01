-- RENUMERADA em 01/dez/2026: era 20261231120000, o mesmo número da `produtos_casa`. No banco ela já
-- está aplicada (aplicada à parte em 29/nov; o histórico registra 20261231120000 = produtos_casa).
-- É idempotente (if not exists / on conflict do nothing / create or replace com o mesmo corpo do ar);
-- para o `db push` não tentá-la de novo: supabase migration repair --status applied 20261231150000
-- ─────────────────────────────────────────────────────────────────────────────
-- SCAN DE PELE ILIMITADO (20261231, sem build nova): contas da lista `contas_scan_ilimitado`
-- fazem scan de rosto quantas vezes quiserem, sem a espera de 7 dias. PERMANENTE.
--  • Hoje só a conta da UGC larisantana.ugc@gmail.com (a mesma dos resultados fixos de
--    produto, `scan_resultados_fixos`). Nenhuma outra conta muda.
--  • Como funciona: a trava dos 7 dias existe só no app (home e Progresso); o servidor nunca
--    bloqueou scan. O app já libera o scan quando `estado_cartas_v2` devolve
--    `poderes.scan_antecipado = true`. Aqui ele passa a devolver isso para as contas da lista.
--  • Diferente de `contas_teste`: só tira a trava do scan. Skincare, check-ins, dica do dia
--    e pontos continuam normais (o scan segue dando pontos 1 vez a cada 7 dias).
--  • A rotina NÃO muda com o scan dela: só o 1º scan dentro do app refaz a rotina ideal
--    (`users.inapp_protocol_regenerated_at`, lib/regenerateProtocolInApp) e o dela já foi
--    (9/nov/2026). Nada aqui mexe nisso.
--  ⚠️ QUEM FOR REDEFINIR `estado_cartas_v2` DEPOIS: manter a linha 'scan_antecipado' dentro
--    de 'poderes', senão a trava dos 7 dias volta para essas contas.
--  • `estado_cartas_v2` abaixo = cópia da versão em produção em 29/nov/2026 (idêntica à de
--    20261207120000_contas_teste.sql) + só a linha 'scan_antecipado'.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.contas_scan_ilimitado (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nota text,
  criada_em timestamptz not null default now()
);
alter table public.contas_scan_ilimitado enable row level security;
revoke all on public.contas_scan_ilimitado from anon, authenticated;

create or replace function public.eh_scan_ilimitado(p_uid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select p_uid is not null and exists (select 1 from public.contas_scan_ilimitado t where t.user_id = p_uid);
$function$;
revoke all on function public.eh_scan_ilimitado(uuid) from public, anon, authenticated;

insert into public.contas_scan_ilimitado (user_id, email, nota)
select id, email, 'UGC: scan de pele ilimitado, permanente (29/nov/2026)'
  from auth.users where email = 'larisantana.ugc@gmail.com'
on conflict (user_id) do nothing;

CREATE OR REPLACE FUNCTION public.estado_cartas_v2(p_uid uuid, p_agora timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  hoje date := public.dia_sessao(p_agora);
  cfg public.cartas_config%rowtype;
  r jsonb;
  s public.sequencias%rowtype;
  pu public.pontos_usuario%rowtype;
  nv jsonb;
  volta uuid;
  cartaq record;
  v_rotina_hoje boolean;
  v_estado text;
  anterior date;
  dia_volta date;
  volta_ok boolean;
  dobro_dias jsonb;
begin
  perform public.avaliar_sequencia(p_uid, hoje);
  volta := public.v2_carta_volta(p_uid, hoje);

  select * into cfg from public.cartas_config where id = 1;
  r := cfg.regras_v2;
  select * into s from public.sequencias where user_id = p_uid;
  insert into public.pontos_usuario (user_id) values (p_uid) on conflict do nothing;
  select * into pu from public.pontos_usuario where user_id = p_uid;
  nv := public.nivel_de(pu.total);
  v_rotina_hoje := exists (select 1 from public.rotinas_concluidas where user_id = p_uid and dia = hoje);

  -- A carta de hoje: a não raspada primeiro (na troca de regras no meio do dia pode haver mais).
  select cu.id, cu.origem, cu.raspada_em, cu.motivo, c.familia, c.subtipo, c.raridade into cartaq
    from public.cartas_usuario cu join public.cartas_catalogo c on c.id = cu.carta_id
   where cu.user_id = p_uid and cu.dia = hoje and cu.acao is distinct from 'legado' and cu.acao is distinct from 'missoes'
   order by (cu.raspada_em is null) desc, cu.ganha_em
   limit 1;
  v_estado := case when cartaq.id is not null and cartaq.raspada_em is null then 'pronta'
                   when cartaq.id is not null or v_rotina_hoje then 'feita'
                   else 'bloqueada' end;

  select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into dobro_dias
    from public.poderes_usuario pu2, jsonb_array_elements_text(pu2.dados -> 'dias') x
   where pu2.user_id = p_uid and pu2.tipo in ('pontos_dobro', 'xp_grupo_dobro') and x::date >= hoje;

  -- Próxima Carta de volta (o app agenda o aviso "carta misteriosa" com isso).
  select max(dia) into anterior from public.rotinas_concluidas where user_id = p_uid;
  if anterior is not null then
    dia_volta := anterior + coalesce((r #>> '{volta,dias_sem_rotina}')::int, 2) + 1;
    volta_ok := coalesce((r #>> '{volta,ativa}')::boolean, true)
      and public.v2_ativo(p_uid)
      and exists (select 1 from public.cartas_catalogo c where c.ativa and (not c.apenas_teste or p_uid = any(cfg.testers))
                   and c.familia = 'poder' and c.subtipo = 'pontos_dobro')
      and not exists (select 1 from public.cartas_usuario
                       where user_id = p_uid and raspada_em is not null
                         and (acao = 'volta:' || anterior or (origem = 'volta' and decisao ->> 'anterior' = anterior::text)));
  end if;

  return jsonb_build_object(
    'regras', 2,
    'hoje', hoje,
    'sequencia', jsonb_build_object('atual', coalesce(s.atual, 0), 'recorde', coalesce(s.recorde, 0), 'ultimo_dia', s.ultimo_dia),
    'rotina_hoje', v_rotina_hoje,
    'carta_hoje', jsonb_build_object(
      'estado', v_estado,
      'id', cartaq.id,
      'origem', cartaq.origem,
      'tipo', case when cartaq.id is null then null
                   when cartaq.familia = 'poder' then 'poder:' || cartaq.subtipo
                   when cartaq.raridade = 'rara' then 'rara' else 'comum' end),
    'a_raspar', case when v_estado = 'pronta'
                     then jsonb_build_array(jsonb_build_object('id', cartaq.id, 'origem', cartaq.origem, 'motivo', cartaq.motivo,
                            'tipo', case when cartaq.familia = 'poder' then 'poder:' || cartaq.subtipo
                                         when cartaq.raridade = 'rara' then 'rara' else 'comum' end))
                     else '[]'::jsonb end,
    'poderes', jsonb_build_object(
      'protecao', public.v2_protecoes_guardadas(p_uid),
      'pontos_dobro_dias', dobro_dias,
      'pontos_dobro_ate', (select max(x::date) from jsonb_array_elements_text(dobro_dias) x),
      -- Scan de rosto sem os 7 dias (contas da lista `contas_scan_ilimitado`, 20261231).
      'scan_antecipado', public.eh_scan_ilimitado(p_uid)),
    'pontos', jsonb_build_object(
      'total', pu.total,
      'nivel', (nv ->> 'nivel')::int,
      'titulo', nv ->> 'titulo',
      'piso', (nv ->> 'piso')::int,
      'teto', (nv ->> 'teto')::int,
      'titulo_proximo', nv ->> 'titulo_proximo',
      'nivel_visto', pu.nivel_visto,
      'celebrar', (nv ->> 'nivel')::int > pu.nivel_visto,
      'retro', pu.retro_em is not null and not pu.retro_visto,
      'retro_pontos', pu.retro_pontos),
    'niveis', (
      select jsonb_agg(jsonb_build_object('n', o, 'titulo', t.titulo, 'pontos', (cfg.pontos -> 'niveis' ->> (o - 1)::int)::int) order by o)
        from jsonb_array_elements_text(cfg.pontos -> 'titulos') with ordinality t(titulo, o)),
    'icone', jsonb_build_object('passo', coalesce((cfg.pontos ->> 'icone_passo')::int, 945),
                                'incremento', coalesce((cfg.pontos ->> 'icone_incremento')::int, 45)),
    -- Faixas para "Como ganhar NIKS Points": a carta e os pontos sem carta.
    'faixas', jsonb_build_object('carta', jsonb_build_object('min', (r #>> '{comum,min}')::int, 'max', (r #>> '{comum,max}')::int),
                                 'skincare_dia', jsonb_build_object('min', (r #>> '{comum,min}')::int, 'max', (r #>> '{comum,max}')::int))
              || coalesce((select jsonb_object_agg(a.key, jsonb_build_object('min', (a.value ->> 'min')::int, 'max', (a.value ->> 'max')::int))
                             from jsonb_each(r -> 'sem_carta') a where coalesce((a.value ->> 'ativa')::boolean, true)), '{}'::jsonb),
    'ativo', public.v2_ativo(p_uid),
    -- Pontos diretos (20261204): o modo e os pontos de hoje (card "NIKS Points do dia").
    'modo_pontos', public.v2_modo_pontos(p_uid),
    'pontos_hoje', (select coalesce(sum(pe.pontos), 0) from public.pontos_eventos pe where pe.user_id = p_uid and pe.dia = hoje),
    'skincare_hoje', (select pe.pontos from public.pontos_eventos pe where pe.user_id = p_uid and pe.dia = hoje and pe.acao = 'skincare_dia'),
    -- Conta de teste (20261207): o app libera as travas dele.
    'conta_teste', public.eh_conta_teste(p_uid),
    'carta_volta', volta,
    'proxima_volta', case when anterior is null then null
                          else jsonb_build_object('dia', dia_volta, 'ultimo_dia', anterior, 'ok', volta_ok) end
  );
end;
$function$;
revoke all on function public.estado_cartas_v2(uuid, timestamptz) from public, anon, authenticated;
