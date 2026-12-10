-- Alerta de IA sem crédito (10/dez/2026).
-- Em 06–07/dez a Anthropic ficou sem crédito e depois a OpenAI caiu: o app ficou sem IA
-- e ninguém foi avisado. Agora, quando um provedor de IA diz "sem crédito"/"sem cota":
--   · grava uma linha em erros_app (plataforma 'servidor', tela 'ia', nome 'ia_sem_credito');
--   · manda push para as contas da equipe em alertas_ia_destinos.
-- No máximo um aviso por provedor/conta a cada 2 horas (alertas_ia_enviados). Quando o
-- provedor volta a responder, manda um "voltou" (só se tinha avisado da queda).
--
-- Quem chama:
--   · Anthropic: gatilho em anthropic_contas, quando uma função marca sem_credito_em
--     (_shared/anthropic-contas.ts → marcarProblema). Não precisa publicar função.
--   · OpenAI: a função vigia-ia, pelo pg_cron a cada 5 min, faz uma chamada mínima ao
--     gpt-5.4-mini; 429 insufficient_quota / 401 / 402 → public.alertar_ia('openai', …).
--
-- Destinos (contas internas da equipe):
--   insert into public.alertas_ia_destinos (user_id) values ('<uuid>');

create table if not exists public.alertas_ia_destinos (
  user_id uuid primary key references public.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.alertas_ia_destinos enable row level security;

create table if not exists public.alertas_ia_enviados (
  chave text primary key,              -- 'openai' ou 'anthropic:<id da conta>'
  enviado_em timestamptz not null,
  detalhe text,
  resolvido_em timestamptz             -- quando avisou que voltou
);
alter table public.alertas_ia_enviados enable row level security;

create or replace function public.alertar_ia_push(p_titulo text, p_corpo text)
returns integer language plpgsql security definer set search_path = public as $$
declare msgs jsonb; n integer;
begin
  select jsonb_agg(jsonb_build_object('to', u.push_token, 'title', p_titulo, 'body', p_corpo,
           'sound', 'default', 'priority', 'high', 'data', jsonb_build_object('type', 'alerta_ia'))),
         count(*)
    into msgs, n
    from public.alertas_ia_destinos d join public.users u on u.id = d.user_id
   where u.push_token is not null and u.push_token <> '' and u.push_token <> 'simulator-token';
  if msgs is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  end if;
  return coalesce(n, 0);
end $$;

-- Retorna true se avisou agora; false se já tinha avisado nas últimas 2 horas.
create or replace function public.alertar_ia(p_provedor text, p_detalhe text, p_conta text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_chave text := p_provedor || coalesce(':' || p_conta, '');
  v_nome text := case p_provedor when 'openai' then 'OpenAI' when 'anthropic' then 'Anthropic' else p_provedor end
                 || coalesce(' (conta ' || p_conta || ')', '');
  v_ok boolean;
begin
  insert into public.alertas_ia_enviados as a (chave, enviado_em, detalhe)
  values (v_chave, now(), left(p_detalhe, 500))
  on conflict (chave) do update set enviado_em = now(), detalhe = excluded.detalhe, resolvido_em = null
    where a.enviado_em < now() - interval '2 hours' or a.resolvido_em is not null
  returning true into v_ok;
  if v_ok is null then
    return false;
  end if;

  insert into public.erros_app (sessao, tela, nome, mensagem, plataforma)
  values (gen_random_uuid(), 'ia', 'ia_sem_credito', left(v_nome || ': ' || coalesce(p_detalhe, ''), 1000), 'servidor');

  perform public.alertar_ia_push('NIKS: IA sem crédito',
    v_nome || ' recusou por falta de crédito/cota. O app pode ficar sem IA. Recarregue o crédito.');
  return true;
end $$;

-- O provedor respondeu normalmente: se havia aviso de queda em aberto, avisa que voltou.
create or replace function public.alertar_ia_voltou(p_provedor text, p_conta text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_chave text := p_provedor || coalesce(':' || p_conta, ''); v_ok boolean;
begin
  update public.alertas_ia_enviados set resolvido_em = now()
   where chave = v_chave and resolvido_em is null
  returning true into v_ok;
  if v_ok is null then
    return false;
  end if;
  perform public.alertar_ia_push('NIKS: IA voltou',
    (case p_provedor when 'openai' then 'OpenAI' when 'anthropic' then 'Anthropic' else p_provedor end)
    || coalesce(' (conta ' || p_conta || ')', '') || ' voltou a responder.');
  return true;
end $$;

revoke all on function public.alertar_ia_push(text, text) from public, anon, authenticated;
revoke all on function public.alertar_ia(text, text, text) from public, anon, authenticated;
revoke all on function public.alertar_ia_voltou(text, text) from public, anon, authenticated;
grant execute on function public.alertar_ia(text, text, text) to service_role;
grant execute on function public.alertar_ia_voltou(text, text) to service_role;

-- Anthropic: a conta foi marcada "sem crédito" por uma função.
create or replace function public.anthropic_conta_sem_credito_alerta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.sem_credito_em is not null and new.sem_credito_em is distinct from old.sem_credito_em then
    begin
      perform public.alertar_ia('anthropic', coalesce(new.ultimo_erro, 'sem crédito'), new.id::text);
    exception when others then
      raise warning 'alertar_ia falhou: %', sqlerrm; -- o alerta nunca impede marcar a conta
    end;
  end if;
  return new;
end $$;

drop trigger if exists anthropic_conta_sem_credito_alerta on public.anthropic_contas;
create trigger anthropic_conta_sem_credito_alerta
  after update of sem_credito_em on public.anthropic_contas
  for each row execute function public.anthropic_conta_sem_credito_alerta();

-- OpenAI: cron a cada 5 min chama a função vigia-ia (segredo no Vault: 'vigia_ia_secret',
-- mesmo valor do secret VIGIA_IA_SECRET da função). O job é criado à parte, depois de a
-- função estar no ar e o segredo no Vault:
--   select cron.schedule('vigia-ia', '*/5 * * * *', $c$
--     select net.http_post(
--       url := 'https://utpljvwmeyeqwrfulbfr.supabase.co/functions/v1/vigia-ia',
--       headers := jsonb_build_object('Content-Type', 'application/json', 'x-admin-secret', s.decrypted_secret),
--       body := '{}'::jsonb, timeout_milliseconds := 30000)
--     from vault.decrypted_secrets s where s.name = 'vigia_ia_secret' $c$);
