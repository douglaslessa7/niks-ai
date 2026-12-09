-- 09/dez/2026: nota estável no scan (analisar-produto/cache.ts). O mesmo produto escaneado de novo
-- pela mesma usuária, com o mesmo perfil, nos últimos 90 dias, devolve a análise guardada.
--   produto_chave: marca + nome normalizados (identificação antes da análise).
--   perfil_hash:   SHA-256 do perfil, flags de segurança, reações e último scan de pele.
--   cache_de:      o scan de onde a análise foi reaproveitada (null = análise nova).
-- Volta: drop index e drop das 3 colunas (a função antiga ignora as colunas).
alter table public.product_scans
  add column if not exists produto_chave text,
  add column if not exists perfil_hash text,
  add column if not exists cache_de uuid references public.product_scans(id) on delete set null;

create index if not exists product_scans_cache_idx
  on public.product_scans (user_id, produto_chave, perfil_hash, created_at desc)
  where produto_chave is not null and perfil_hash is not null;
