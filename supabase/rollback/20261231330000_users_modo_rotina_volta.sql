-- Volta da 20261231330000: a coluna não existia antes. As funções no ar leem com select('*') e
-- tratam a falta da coluna como null (comportamento de hoje). Apaga as escolhas gravadas nela.
alter table public.users drop constraint if exists users_modo_rotina_check;
alter table public.users drop column if exists modo_rotina;
