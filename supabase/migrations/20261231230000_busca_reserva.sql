-- 09/dez/2026: fila da busca de ingredientes e reserva da OpenAI (analisar-produto/busca_reserva.ts).
-- 1) Linha "buscando" parada há mais de 1 h (ou devolvida) pode ser reservada de novo. Antes,
--    busca que falhava deixava a linha em "buscando" para sempre (279 linhas de 07 a 09/dez,
--    quando nenhuma conta da Anthropic atendia).
-- 2) Busca que não chamou IA nenhuma devolve a reserva (`liberar_busca`): não conta no teto do dia.
-- 3) Reserva da busca (gpt-6-luna → gpt-5.4-mini) com teto em dólar por dia, só para ela
--    (`teto_reserva_usd_dia`, `reserva_busca_liberada`), e a linha `ingredientes-busca` em
--    `ia_modelos_config`, desligada (0%).
-- 4) As linhas presas de 07 a 09/dez não chamaram IA nenhuma: voltam para a fila (buscado_em = null).
-- Volta: ver 20261231230000_busca_reserva_volta.sql no backup.

alter table public.ingredientes_config
  add column if not exists teto_reserva_usd_dia numeric not null default 3;

create or replace function public.reservar_busca(p_chave text, p_marca text, p_nome text, p_marca_norm text, p_nome_norm text)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  cfg record;
  hoje int;
  atual record;
begin
  select * into cfg from ingredientes_config where id = 1;
  if cfg is null or not cfg.busca_ligada then return false; end if;
  perform pg_advisory_xact_lock(hashtext('reservar_busca'));
  select count(*) into hoje from produtos_ingredientes
    where buscado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  if hoje >= cfg.teto_buscas_dia then return false; end if;
  select * into atual from produtos_ingredientes where chave = p_chave for update;
  if atual is null then
    insert into produtos_ingredientes (chave, marca, nome, marca_norm, nome_norm, status, tentativas, buscado_em)
      values (p_chave, p_marca, p_nome, p_marca_norm, p_nome_norm, 'buscando', 1, now());
    return true;
  end if;
  if (atual.status = 'nao_encontrado' and atual.buscado_em < now() - make_interval(days => cfg.dias_para_tentar_de_novo))
     or (atual.status = 'buscando' and (atual.buscado_em is null or atual.buscado_em < now() - interval '1 hour')) then
    update produtos_ingredientes set status = 'buscando', tentativas = tentativas + 1, buscado_em = now(), atualizado_em = now() where id = atual.id;
    return true;
  end if;
  return false;
end $function$;

-- Busca que não chamou IA (fora do percentual, teto em dólar, sem chave): a linha volta para a fila
-- e deixa de contar no teto do dia.
create or replace function public.liberar_busca(p_chave text)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  update produtos_ingredientes set buscado_em = null, atualizado_em = now()
   where chave = p_chave and status = 'buscando';
$function$;

-- A reserva da OpenAI ainda cabe no teto em dólar de hoje (dia de São Paulo)?
create or replace function public.reserva_busca_liberada()
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select coalesce(sum(c.custo_usd), 0) < coalesce((select teto_reserva_usd_dia from ingredientes_config where id = 1), 0)
    from ia_custos c
   where c.funcao = 'ingredientes-busca' and c.provedor = 'openai'
     and c.created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
$function$;

revoke all on function public.liberar_busca(text) from public, anon, authenticated;
revoke all on function public.reserva_busca_liberada() from public, anon, authenticated;
grant execute on function public.liberar_busca(text) to service_role;
grant execute on function public.reserva_busca_liberada() to service_role;

insert into public.ia_modelos_config (funcao, modelo, percentual, timeout_ms) values
  ('ingredientes-busca', 'gpt-6-luna', 0, 30000)
on conflict (funcao) do nothing;

update public.produtos_ingredientes set buscado_em = null
 where status = 'buscando' and inci is null and fonte is null
   and buscado_em >= '2026-12-07 00:00:00+00' and buscado_em < now() - interval '10 minutes';
