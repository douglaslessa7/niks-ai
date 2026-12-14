-- Reaplica a trava na conta de quem chama (14/dez/2026, aprovada pelo Felipe; aplicada e registrada
-- em 14/dez/2026 19:54 UTC).
--
-- Por quê: os gatilhos da trava só agem quando uma linha é gravada. Quando ela completa o perfil
-- ("Completar perfil", lib/completarPerfil.ts) e responde, por exemplo, isotretinoína "sim" ou uma
-- alergia, o que já estava gravado (Minha rotina, rotina ideal, recomendações) não é conferido de
-- novo. Com "Manter a atual", um produto contraindicado ficaria. O app chama esta função logo
-- depois de gravar o perfil, antes de mostrar a proposta da rotina nova.
--
-- O que faz, só na conta da sessão (`auth.uid()`; não recebe id):
--   · Minha rotina, passos que NÃO são dela (origem `ideal`, `ia_produtos`): tocados como
--     gravação do sistema → o produto contraindicado sai (aviso leve neutro para perfil só
--     incompleto, forte nos outros casos), como na limpeza de 14/dez;
--   · passos DELA (origem `usuaria`, `chat`, `scan_avulso`, a mesma lista da estante): tocados como
--     escolha dela → o produto fica, com o aviso forte (decisão de produto: quem decide é ela);
--   · rotina ideal mais recente (`protocolos`) e recomendações (`recomendacoes_produtos`): os
--     gatilhos refazem a trava.
--   · Revisão da Minha rotina (`rotina_estado`): +1 uma vez só, e só se algum passo mudou (os
--     toques rodam com `niks.gravador = on`, que pula a contagem por linha).
-- Cada remoção fica em `rotina_eventos` (`trava_contraindicacao`), pelo próprio gatilho.
-- Volta: supabase/rollback/20261231320000_reaplicar_trava_da_conta_volta.sql
-- Teste: supabase/tests/reaplicar_trava_test.mjs (PGlite).

create or replace function public.reaplicar_trava_da_conta()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  claims_antes text := coalesce(current_setting('request.jwt.claims', true), '');
  antes jsonb;
  depois jsonb;
  mudou boolean;
begin
  if uid is null then
    raise exception 'sem sessão';
  end if;

  select coalesce(jsonb_agg(jsonb_build_array(m.id, m.colecao_item_id, m.produto_catalogo_id, m.product_scan_id, m.aviso_nivel, m.aviso_texto) order by m.id), '[]'::jsonb)
    into antes from public.minha_rotina_passos m where m.user_id = uid;

  perform set_config('niks.gravador', 'on', true);
  -- Passos do sistema: gravação do sistema (o produto contraindicado sai).
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  update public.minha_rotina_passos set nome = nome
   where user_id = uid and coalesce(origem, '') not in ('usuaria', 'chat', 'scan_avulso');
  -- Passos dela: escolha dela (fica, com o aviso forte).
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', uid)::text, true);
  update public.minha_rotina_passos set nome = nome
   where user_id = uid and origem in ('usuaria', 'chat', 'scan_avulso');
  perform set_config('request.jwt.claims', claims_antes, true);
  perform set_config('niks.gravador', '', true);

  select coalesce(jsonb_agg(jsonb_build_array(m.id, m.colecao_item_id, m.produto_catalogo_id, m.product_scan_id, m.aviso_nivel, m.aviso_texto) order by m.id), '[]'::jsonb)
    into depois from public.minha_rotina_passos m where m.user_id = uid;
  mudou := antes is distinct from depois;

  if mudou then
    insert into public.rotina_estado as e (user_id, revisao, alterada_em, alterada_por, mudanca_em)
    values (uid, 1, now(), 'sistema', now())
    on conflict (user_id) do update
       set revisao = e.revisao + 1, alterada_em = now(), alterada_por = 'sistema', mudanca_em = now();
  end if;

  update public.protocolos set rotina_am = rotina_am, rotina_pm = rotina_pm
   where id = (select p.id from public.protocolos p where p.user_id = uid order by p.updated_at desc nulls last limit 1);
  update public.recomendacoes_produtos set recomendacao = recomendacao where user_id = uid;

  return jsonb_build_object('minha_rotina_mudou', mudou);
end $$;

revoke all on function public.reaplicar_trava_da_conta() from public, anon;
grant execute on function public.reaplicar_trava_da_conta() to authenticated;
