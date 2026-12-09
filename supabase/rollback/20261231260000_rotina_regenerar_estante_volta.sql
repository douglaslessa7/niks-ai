-- Volta da 20261231260000_rotina_regenerar_estante.sql. Antes, publicar de volta o
-- `recomendar-produtos` anterior (v47), que não chama esta função; a volta instantânea, sem
-- tirar a função, é a chave `rotina_config.gravador = 'desligado'` (aí ela só repassa para a
-- `montar_minha_rotina_v2`, como antes).
begin;
set local lock_timeout = '3s';
drop function if exists public.regenerar_minha_rotina(uuid, jsonb, jsonb);
commit;
