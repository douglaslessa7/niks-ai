-- Exclusão de conta: os registros técnicos sem FK deixam de apontar para a conta apagada.
-- Vale para todo caminho que apaga a conta (delete-account, a RPC antiga delete_user e o painel),
-- porque roda quando a linha de public.users sai (cascata de auth.users).
-- ia_custos, ia_ferramentas e apple_pedidos_reembolso ficam (custo e trilha de reembolso), sem o id.
-- termos_retroativo_log é só da conta: sai junto.
-- assinatura_transferencias e loja_eventos ficam como estão (trilha de compra).

set lock_timeout = '3s';

create index if not exists ia_custos_user_id_idx on public.ia_custos (user_id);

create or replace function public.conta_apagada_limpa_logs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ia_custos set user_id = null where user_id = old.id;
  update public.ia_ferramentas set user_id = null where user_id = old.id;
  update public.apple_pedidos_reembolso set user_id = null where user_id = old.id;
  delete from public.termos_retroativo_log where user_id = old.id;
  return old;
end;
$$;

revoke all on function public.conta_apagada_limpa_logs() from public, anon, authenticated;

drop trigger if exists users_apagada_limpa_logs on public.users;
create trigger users_apagada_limpa_logs
  after delete on public.users
  for each row execute function public.conta_apagada_limpa_logs();
