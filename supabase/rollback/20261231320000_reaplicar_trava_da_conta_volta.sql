-- Volta da 20261231320000: a função não existia antes. O app (lib/completarPerfil.ts) trata a
-- falta dela como falha não bloqueante (o perfil já foi gravado; a trava age na próxima gravação).
drop function if exists public.reaplicar_trava_da_conta();
