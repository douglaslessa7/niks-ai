-- 09/dez/2026: correção de segurança da rotina (produto ou passo contraindicado na gravidez,
-- tentante, amamentação ou isotretinoína) grava versão com origem própria em rotina_versoes.
-- Volta: recriar a constraint sem 'seguranca' (só se nenhuma versão usar essa origem).
alter table public.rotina_versoes drop constraint rotina_versoes_origem_check;
alter table public.rotina_versoes add constraint rotina_versoes_origem_check
  check (origem = any (array['v0', 'criar', 'geracao', 'lote', 'lote_antigo', 'compra', 'chat', 'proposta', 'seguranca']));
