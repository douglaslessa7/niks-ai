-- Effort de raciocínio do modelo novo, por função (09/dez/2026). Vazio (null) = padrão do modelo,
-- exatamente como antes. Hoje só o `analisar-produto` lê a coluna. Mudar não pede deploy (cache de 60 s).
-- Ex.: update ia_modelos_config set esforco = 'low' where funcao = 'analisar-produto';
begin;

alter table public.ia_modelos_config
  add column if not exists esforco text;

alter table public.ia_modelos_config
  drop constraint if exists ia_modelos_config_esforco_check;
alter table public.ia_modelos_config
  add constraint ia_modelos_config_esforco_check check (esforco is null or esforco in ('none', 'low', 'medium', 'high'));

commit;
