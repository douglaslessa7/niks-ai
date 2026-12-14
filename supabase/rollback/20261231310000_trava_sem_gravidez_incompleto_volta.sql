-- Volta da 20261231310000: a definição de `perfil_seguranca` que estava no ar em 14/dez/2026
-- (md5 do pg_get_functiondef: 0951267e8b47646dd521f46bd756d561; igual à 20261231140000).
create or replace function public.perfil_seguranca(p_uid uuid)
returns table (gravida boolean, isotretinoina boolean, alergia text, incompleto boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(u.pregnancy_status in ('pregnant', 'breastfeeding', 'trying'), false)
      or (u.pregnancy_status is null and coalesce(cardinality(u.concerns), 0) = 0) as gravida,
    coalesce(u.isotretinoina, false) as isotretinoina,
    translate(lower(coalesce(u.allergy_description, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') as alergia,
    (u.pregnancy_status is null and coalesce(cardinality(u.concerns), 0) = 0) as incompleto
  from public.users u where u.id = p_uid
$$;
revoke all on function public.perfil_seguranca(uuid) from public, anon, authenticated;
