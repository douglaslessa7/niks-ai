-- Gatilho do cadastro grava em public.users (21/dez/2026).
--
-- O gatilho `on_auth_user_created` (AFTER INSERT em auth.users) chama `handle_new_user`, que
-- fazia `INSERT INTO users` sem esquema e sem search_path próprio. Ele roda com o search_path de
-- quem insere em auth.users (o papel do Auth, `search_path=auth`), então `users` era auth.users:
-- o insert batia no próprio id recém-criado e o `ON CONFLICT DO NOTHING` não fazia nada. A linha
-- em public.users só nascia pelo upsert do app ou pela tarefa `reparar-users` (a cada 15 min).
-- Nesse intervalo, o "Completar perfil" falhava com "conta sem linha em users".
--
-- Conserto: tabela com esquema e search_path vazio. O resto fica como estava (id e e-mail; o
-- nome continua com a tarefa `reparar-users`). O upsert do app (`onConflict: id`) só atualiza.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.users (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$function$;
