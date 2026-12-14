-- Trava: "sem resposta de gravidez" conta como perfil incompleto, mesmo com queixas (14/dez/2026,
-- decisão do Felipe). Aplicada e registrada em 14/dez/2026 19:40 UTC, com OK.
--
-- Antes (20261231140000): incompleto = pregnancy_status null E sem queixas. 551 contas têm queixas e
-- nenhuma resposta de gravidez (criadas de março a outubro de 2026, antes da pergunta existir) e a
-- trava as tratava como NÃO grávidas. Regra 9 do CLAUDE.md: perfil incompleto conta como gestante.
-- Agora: incompleto (e, portanto, gestante para a trava) = pregnancy_status null ou vazio.
-- O app pergunta a gravidez a essas contas no "Completar perfil" (lib/perfilSeguranca.ts).
--
-- Efeito ao aplicar: os gatilhos da trava só agem na próxima gravação de cada linha (protocolo,
-- recomendação, Minha rotina); nada é reescrito agora. Para limpar o que essas contas já têm,
-- uma varredura à parte (com backup e lista), como a de 14/dez.
-- Volta: supabase/rollback/20261231310000_trava_sem_gravidez_incompleto_volta.sql
-- Teste: supabase/tests/trava_sem_gravidez_test.mjs (PGlite).

create or replace function public.perfil_seguranca(p_uid uuid)
returns table (gravida boolean, isotretinoina boolean, alergia text, incompleto boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(u.pregnancy_status in ('pregnant', 'breastfeeding', 'trying'), false)
      or nullif(btrim(u.pregnancy_status), '') is null as gravida,
    coalesce(u.isotretinoina, false) as isotretinoina,
    translate(lower(coalesce(u.allergy_description, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') as alergia,
    nullif(btrim(u.pregnancy_status), '') is null as incompleto
  from public.users u where u.id = p_uid
$$;
revoke all on function public.perfil_seguranca(uuid) from public, anon, authenticated;
