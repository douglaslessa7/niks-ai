-- 09/dez/2026: protetor solar com salicilato de filtro (ethylhexyl salicylate, octisalate,
-- homosalate) era marcado como "salicílico" na gravidez e na isotretinoína. Só o ácido
-- salicílico (salicylic acid, BHA, betaine salicylate) conta. Mesma regra do motor
-- (_shared/motor/detectar.ts, semSalicilatoDeFiltro).
-- Igual à versão no ar, só muda o texto `t` (tira os salicilatos de filtro antes de comparar).
-- Volta: a definição anterior está em 20261231140000_rotina_trava_e_versao.sql.
create or replace function public.texto_contraindicado(p_texto text, p_gravida boolean, p_iso boolean, p_alergia text)
 returns text
 language sql
 immutable
as $function$
  with t as (select regexp_replace(
      translate(lower(coalesce(p_texto, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
      '\m(ethyl ?hexyl|octyl|homo|benzyl|methyl|butyl ?octyl|isoamyl|tridecyl|trolamine|isopropyl) ?salicylat\w*|\m(octisalat|homosalat|homossalat|octissalat)\w*|\msalicilato de (etil[- ]?hexila|etilhexila|octila|benzila|metila|isoamila|trolamina)\M',
      ' ', 'g') s)
  select case
    when (p_gravida or p_iso) and public.passo_tem_retinoide(p_texto, '') then 'retinoide'
    when p_gravida and (select s from t) ~ '(hidroquinon|hydroquinon)' then 'hidroquinona'
    when (p_gravida or p_iso) and (select s from t) ~ '(peroxido de benzo|benzoyl peroxide)' then 'peroxido_de_benzoila'
    when (p_gravida or p_iso) and (select s from t) ~ '(salicil|salicyl|\mbha\M|\mlha\M)' then 'salicilico'
    when p_iso and (select s from t) ~ '(glicol|glycol|mandel|acido latico|acido lactico|lactic acid|\maha\M)' then 'aha'
    when p_alergia <> '' and p_alergia ~ '(retino|tretinoin|retinal|adapal)' and public.passo_tem_retinoide(p_texto, '') then 'alergia'
    when p_alergia <> '' and p_alergia ~ '(salicil|salicyl|\mbha\M)' and (select s from t) ~ '(salicil|salicyl|\mbha\M)' then 'alergia'
    when p_alergia <> '' and p_alergia ~ '(glicol|glycol|mandel|\maha\M)' and (select s from t) ~ '(glicol|glycol|mandel|\maha\M)' then 'alergia'
    when p_alergia <> '' and p_alergia ~ '(peroxid|benzoil|benzoyl)' and (select s from t) ~ '(peroxido|peroxide)' then 'alergia'
    when p_alergia <> '' and p_alergia ~ '(vitamina c|vit c|ascorb)' and (select s from t) ~ '(vitamina c|vit c|ascorb)' then 'alergia'
    when p_alergia <> '' and p_alergia ~ '(niacin)' and (select s from t) ~ '(niacin)' then 'alergia'
    when p_alergia <> '' and p_alergia ~ '(azela)' and (select s from t) ~ '(azela)' then 'alergia'
    else null end
$function$;
