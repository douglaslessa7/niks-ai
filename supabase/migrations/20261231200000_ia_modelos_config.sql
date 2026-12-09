-- Troca gradual de modelo de IA (09/dez/2026): gpt-6-luna com gpt-5.4-mini de reserva.
-- Uma linha por Edge Function. As funções releem a tabela a cada 60 s: mudar o percentual
-- não pede deploy. Linha ausente, percentual 0 ou leitura com erro = modelo de antes.
-- Voltar tudo para o modelo de antes:  update ia_modelos_config set percentual = 0;

begin;

create table if not exists public.ia_modelos_config (
  funcao        text primary key,
  modelo        text not null,
  percentual    int  not null default 0 check (percentual between 0 and 100),
  timeout_ms    int  not null check (timeout_ms between 1000 and 120000),
  atualizado_em timestamptz not null default now()
);

alter table public.ia_modelos_config enable row level security;
-- Sem policy: só o service role (as Edge Functions) lê e escreve.
revoke all on public.ia_modelos_config from anon, authenticated;

create or replace function public.ia_modelos_config_tocar() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists ia_modelos_config_tocar on public.ia_modelos_config;
create trigger ia_modelos_config_tocar before update on public.ia_modelos_config
  for each row execute function public.ia_modelos_config_tocar();

-- Começa DESLIGADO (0%). Tempo-limite = p90 medido no teste de 09/dez + folga.
insert into public.ia_modelos_config (funcao, modelo, percentual, timeout_ms) values
  ('analisar-produto', 'gpt-6-luna', 0, 25000),
  ('analyze-skin',     'gpt-6-luna', 0, 40000),
  ('analyze-skin-app', 'gpt-6-luna', 0, 40000),
  ('analise-rapida',   'gpt-6-luna', 0, 10000)
on conflict (funcao) do nothing;

commit;
