-- Régua da nota de compatibilidade (dez/2026): chave por percentual, começando em 0%.
-- Uma linha só. Quem cai no percentual (sorteio estável por conta) recebe a nota da régua
-- no scan de produto e na recomendação de produtos. Mudar o percentual não pede deploy
-- (as funções releem a tabela a cada 60 s). Desligar: update nota_regua_config set percentual = 0;
-- Aplicada com OK do Felipe em 09/dez/2026.
create table if not exists public.nota_regua_config (
  id int primary key default 1 check (id = 1),
  percentual int not null default 0 check (percentual between 0 and 100),
  atualizado_em timestamptz not null default now()
);
insert into public.nota_regua_config (id, percentual) values (1, 0) on conflict (id) do nothing;
alter table public.nota_regua_config enable row level security;
-- Sem política: só a service role (as Edge Functions) lê.
