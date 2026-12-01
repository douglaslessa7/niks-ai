-- 01/dez/2026 — Trava de segurança final + "rotina mais antiga nunca sobrescreve a mais nova".
--
-- Caso real (caso de suporte de 30/nov/2026): a conclusão da compra ficou para depois, ela entrou no
-- app com a linha `users` ainda SEM as respostas do onboarding, o 1º scan no app gerou a rotina
-- com perfil vazio (retinol para quem estava "tentando engravidar") e, 30 min depois, a conclusão
-- atrasada gravou por cima a rotina pré-gerada na compra (outros ativos, outros produtos).
--
-- O que esta migration faz (vale para TODOS os caminhos que gravam, inclusive o app, porque mora
-- no banco — app antigo, Edge Function, RPC, SQL à mão):
--   1. `perfil_seguranca(uid)`: lê o perfil MAIS ATUAL na hora de gravar. Perfil incompleto
--      (sem status de gravidez E sem nenhuma queixa) conta como gestante: a opção mais segura.
--   2. Gatilhos BEFORE em `protocolos`, `recomendacoes_produtos` e `minha_rotina_passos`: tiram ou
--      trocam o que é contraindicado (gravidez/tentando/amamentando, isotretinoína, alergia
--      declarada) ANTES de gravar, e registram em `rotina_eventos`.
--   3. `protocolos.gerado_em`: quando a geração COMEÇOU. Uma rotina gerada antes da mais recente
--      da conta entra no histórico, mas nunca vira a atual (o `updated_at` dela fica no passado).
--   4. Monitoramento: `rotina_eventos` com 'rotina_sobrescrita_2h', 'rotina_antiga_preservada' e
--      'trava_contraindicacao'.
--   5. `recomendacoes_produtos.troca`: o que mudou nos produtos e por quê (o app mostra).
--
-- Minha rotina: o produto que ELA escolheu pelo app (papel `authenticated`) não é removido —
-- decisão de produto de out/2026 ("quem decide é ela") — mas ganha o aviso forte e entra no log.
-- O que o sistema grava (Edge Functions, RPCs com service role) é removido/trocado.
--
-- Idempotente. Desfazer: ver o fim do arquivo.

-- ── 1. Tabelas e colunas ──────────────────────────────────────────────────────
create table if not exists public.rotina_eventos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  tipo text not null,
  detalhe jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists rotina_eventos_tipo_idx on public.rotina_eventos (tipo, criado_em desc);
create index if not exists rotina_eventos_user_idx on public.rotina_eventos (user_id, criado_em desc);
alter table public.rotina_eventos enable row level security;
revoke all on public.rotina_eventos from anon, authenticated;

alter table public.protocolos add column if not exists gerado_em timestamptz;
alter table public.recomendacoes_produtos add column if not exists troca jsonb;

-- ── 2. Perfil de segurança (sempre o mais atual) ──────────────────────────────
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

-- Códigos de `produtos.ativos_principais` por motivo (mesmas listas do motor, ativos.ts).
create or replace function public.codigos_contraindicados(p_gravida boolean, p_iso boolean, p_alergia text)
returns text[]
language sql
immutable
as $$
  select array(select distinct c from unnest(
    case when p_gravida then array['retinol','retinal','retinaldeido','adapalenato','adapaleno','granactive_retinoide',
      'hidroxipinacolona_retinoato','tretinoina','peroxido_de_benzoila','hidroquinona',
      'acido_salicilico','lha','betaine_salicylate','bha'] else '{}'::text[] end
    || case when p_iso then array['retinol','retinal','retinaldeido','adapalenato','adapaleno','granactive_retinoide',
      'hidroxipinacolona_retinoato','tretinoina','peroxido_de_benzoila','acido_salicilico','lha','betaine_salicylate','bha',
      'acido_glicolico','acido_mandelico','acido_latico','aha','vitamina_c_pura'] else '{}'::text[] end
    || case when p_alergia ~ '(retino|tretinoin|retinal|adapal|vitamina a|vitamin a)' then array['retinol','retinal','retinaldeido',
      'adapalenato','adapaleno','granactive_retinoide','hidroxipinacolona_retinoato','tretinoina'] else '{}'::text[] end
    || case when p_alergia ~ '(salicil|salicyl|\mbha\M)' then array['acido_salicilico','lha','betaine_salicylate','bha'] else '{}'::text[] end
    || case when p_alergia ~ '(glicol|glycol|mandel|lactic|latico|lactico|\maha\M)' then array['acido_glicolico','acido_mandelico','acido_latico','aha'] else '{}'::text[] end
    || case when p_alergia ~ '(peroxid|benzoil|benzoyl)' then array['peroxido_de_benzoila'] else '{}'::text[] end
    || case when p_alergia ~ '(vitamina c|vit c|ascorb|vitamin c)' then array['vitamina_c_pura','vitamina_c','vitamina_c_derivado'] else '{}'::text[] end
    || case when p_alergia ~ '(niacin)' then array['niacinamida'] else '{}'::text[] end
    || case when p_alergia ~ '(azela)' then array['acido_azelaico'] else '{}'::text[] end
  ) c)
$$;

-- Texto (nome + ingrediente de um passo, ou ativos lidos de um produto escaneado) é contraindicado?
-- Devolve o motivo ou null. Retinoide usa o detector que já existe (passo_tem_retinoide), que
-- não confunde "bakuchiol (alternativa ao retinol)".
create or replace function public.texto_contraindicado(p_texto text, p_gravida boolean, p_iso boolean, p_alergia text)
returns text
language sql
immutable
as $$
  with t as (select translate(lower(coalesce(p_texto, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') s)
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
$$;

-- Tipo básico do passo pelo nome (limpeza/hidratante/protetor): esses nunca somem da rotina;
-- se tiverem ativo contraindicado, viram a versão suave.
create or replace function public.passo_basico(p_nome text)
returns text
language sql
immutable
as $$
  select case
    when t ~ '(protetor|fps|spf|filtro solar)' then 'protetor'
    when t ~ '(limpeza|limpador|cleanser|sabonete|espuma|demaquil)' then 'limpeza'
    when t ~ '(hidratante|moistur|creme hidrat|gel hidrat)' then 'hidratante'
    else null end
  from (select translate(lower(coalesce(p_nome, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') t) s
$$;

create or replace function public.registrar_evento_rotina(p_uid uuid, p_tipo text, p_detalhe jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.rotina_eventos (user_id, tipo, detalhe) values (p_uid, p_tipo, coalesce(p_detalhe, '{}'::jsonb));
  -- Também no log do Postgres (Logs da Supabase), para alerta sem consultar a tabela.
  raise log 'ROTINA_EVENTO % % %', p_tipo, p_uid, p_detalhe;
exception when others then
  raise warning 'rotina_eventos não gravado: %', sqlerrm; -- o log nunca derruba a gravação
end $$;

-- Filtra uma lista de passos (rotina_am/rotina_pm). Devolve a lista limpa e o que saiu.
create or replace function public.filtrar_passos_seguros(p_passos jsonb, p_gravida boolean, p_iso boolean, p_alergia text,
  out passos jsonb, out removidos jsonb)
language plpgsql
immutable
as $$
declare
  s jsonb; motivo text; basico text; generico jsonb;
begin
  passos := '[]'::jsonb; removidos := '[]'::jsonb;
  if p_passos is null or jsonb_typeof(p_passos) <> 'array' then passos := p_passos; return; end if;
  for s in select x from jsonb_array_elements(p_passos) x loop
    motivo := null;
    if jsonb_typeof(s) = 'object' then
      motivo := public.texto_contraindicado(coalesce(s->>'name', '') || ' ' || coalesce(s->>'ingredient', ''), p_gravida, p_iso, p_alergia);
      -- Isotretinoína: só limpeza, hidratante e protetor (regra do motor, plano.soBasicos).
      if motivo is null and p_iso and public.passo_basico(s->>'name') is null
         and coalesce(s->>'ativo', '') not in ('', 'ceramidas', 'hialuronico') then
        motivo := 'isotretinoina';
      end if;
    end if;
    if motivo is null then
      passos := passos || jsonb_build_array(s);
      continue;
    end if;
    basico := public.passo_basico(s->>'name');
    if basico is not null then
      generico := s || jsonb_build_object(
        'name', case basico when 'limpeza' then 'Gel de Limpeza Suave' when 'hidratante' then 'Hidratante Leve' else 'Protetor Solar' end,
        'ingredient', case basico when 'limpeza' then 'Gel de limpeza suave, sem ácidos' when 'hidratante' then 'Hidratante leve, sem ácidos' else 'Protetor solar FPS 50' end);
      if s ? 'ativo' then generico := generico || jsonb_build_object('ativo', null); end if;
      generico := generico - 'dias';
      passos := passos || jsonb_build_array(generico);
      removidos := removidos || jsonb_build_array(jsonb_build_object('passo', s->>'name', 'motivo', motivo, 'acao', 'trocado'));
    else
      removidos := removidos || jsonb_build_array(jsonb_build_object('passo', s->>'name', 'motivo', motivo, 'acao', 'removido'));
    end if;
  end loop;
end $$;

-- ── 3. Gatilho: protocolos (rotina ideal) ─────────────────────────────────────
create or replace function public.trava_protocolos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pf record; am record; pm record; mais_nova timestamptz;
begin
  -- 3a. Segurança, com o perfil de AGORA.
  select * into pf from public.perfil_seguranca(new.user_id);
  if found and (pf.gravida or pf.isotretinoina or pf.alergia <> '') then
    select * into am from public.filtrar_passos_seguros(new.rotina_am, pf.gravida, pf.isotretinoina, pf.alergia);
    select * into pm from public.filtrar_passos_seguros(new.rotina_pm, pf.gravida, pf.isotretinoina, pf.alergia);
    if jsonb_array_length(coalesce(am.removidos, '[]')) + jsonb_array_length(coalesce(pm.removidos, '[]')) > 0 then
      new.rotina_am := am.passos;
      new.rotina_pm := pm.passos;
      perform public.registrar_evento_rotina(new.user_id, 'trava_contraindicacao', jsonb_build_object(
        'tabela', 'protocolos', 'protocolo', new.id, 'perfil_incompleto', pf.incompleto,
        'gravida', pf.gravida, 'isotretinoina', pf.isotretinoina,
        'removidos', coalesce(am.removidos, '[]') || coalesce(pm.removidos, '[]')));
    end if;
  end if;

  -- 3b. Uma rotina gerada ANTES da mais recente da conta nunca vira a atual.
  if tg_op = 'INSERT' and new.gerado_em is not null then
    select max(coalesce(p.gerado_em, p.updated_at)) into mais_nova
      from public.protocolos p where p.user_id = new.user_id;
    if mais_nova is not null and mais_nova > new.gerado_em then
      new.updated_at := new.gerado_em;
      perform public.registrar_evento_rotina(new.user_id, 'rotina_antiga_preservada', jsonb_build_object(
        'protocolo', new.id, 'gerado_em', new.gerado_em, 'mais_nova_em', mais_nova));
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protocolos_trava on public.protocolos;
create trigger protocolos_trava
  before insert or update of rotina_am, rotina_pm on public.protocolos
  for each row execute function public.trava_protocolos();

-- Monitoramento: a rotina atual mudou menos de 2 h depois da anterior.
create or replace function public.monitor_protocolos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare ant record;
begin
  select p.id, p.updated_at into ant from public.protocolos p
   where p.user_id = new.user_id and p.id <> new.id and p.updated_at <= new.updated_at
   order by p.updated_at desc limit 1;
  if found and new.updated_at - ant.updated_at < interval '2 hours' then
    perform public.registrar_evento_rotina(new.user_id, 'rotina_sobrescrita_2h', jsonb_build_object(
      'anterior', ant.id, 'anterior_em', ant.updated_at, 'nova', new.id, 'nova_em', new.updated_at,
      'minutos', round(extract(epoch from new.updated_at - ant.updated_at) / 60)));
  end if;
  return null;
end $$;

drop trigger if exists protocolos_monitor on public.protocolos;
create trigger protocolos_monitor
  after insert on public.protocolos
  for each row execute function public.monitor_protocolos();

-- ── 4. Gatilho: recomendacoes_produtos ────────────────────────────────────────
create or replace function public.trava_recomendacoes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pf record; codigos text[]; passo jsonb; prod jsonb; nova jsonb := '[]'; lista jsonb;
  removidos jsonb := '[]'; tinha_principal boolean; ruim text;
begin
  if new.recomendacao is null or jsonb_typeof(new.recomendacao) <> 'array' then return new; end if;
  select * into pf from public.perfil_seguranca(new.user_id);
  if not found or not (pf.gravida or pf.isotretinoina or pf.alergia <> '') then return new; end if;
  codigos := public.codigos_contraindicados(pf.gravida, pf.isotretinoina, pf.alergia);

  for passo in select x from jsonb_array_elements(new.recomendacao) x loop
    if jsonb_typeof(passo) <> 'object' or jsonb_typeof(passo->'produtos') <> 'array' then
      nova := nova || jsonb_build_array(passo); continue;
    end if;
    lista := '[]'; tinha_principal := false;
    for prod in select y from jsonb_array_elements(passo->'produtos') y loop
      ruim := null;
      select case
          when pf.gravida and p.seguro_gestante = false then 'seguro_gestante'
          when p.ativos_principais && codigos then 'ativo'
          else null end
        into ruim
        from public.produtos p where p.id = (prod->>'produto_id')::uuid;
      if ruim is null then
        lista := lista || jsonb_build_array(prod);
        tinha_principal := tinha_principal or coalesce((prod->>'principal')::boolean, false);
      else
        removidos := removidos || jsonb_build_array(jsonb_build_object('passo', passo->>'passo', 'produto', prod->>'produto_id', 'motivo', ruim));
      end if;
    end loop;
    -- O principal saiu: o 1º que sobrou vira o principal.
    if jsonb_array_length(lista) > 0 and not tinha_principal then
      lista := jsonb_set(lista, '{0,principal}', 'true'::jsonb);
    end if;
    if jsonb_array_length(lista) = 0 and jsonb_array_length(passo->'produtos') > 0 then
      passo := passo || jsonb_build_object('produtos', '[]'::jsonb, 'sem_produto', true,
        'motivo', 'Por segurança para o seu momento, este passo ficou sem produto recomendado.');
    else
      passo := passo || jsonb_build_object('produtos', lista);
    end if;
    nova := nova || jsonb_build_array(passo);
  end loop;

  if jsonb_array_length(removidos) > 0 then
    new.recomendacao := nova;
    perform public.registrar_evento_rotina(new.user_id, 'trava_contraindicacao', jsonb_build_object(
      'tabela', 'recomendacoes_produtos', 'perfil_incompleto', pf.incompleto, 'removidos', removidos));
  end if;
  return new;
end $$;

drop trigger if exists recomendacoes_trava on public.recomendacoes_produtos;
create trigger recomendacoes_trava
  before insert or update of recomendacao on public.recomendacoes_produtos
  for each row execute function public.trava_recomendacoes();

-- ── 5. Gatilho: minha_rotina_passos ───────────────────────────────────────────
create or replace function public.trava_minha_rotina()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pf record; codigos text[]; motivo text; motivo_passo text; papel text;
  v_catalogo uuid; v_scan uuid; v_produto text; v_ativos text[]; v_seguro boolean; v_lidos text;
begin
  select * into pf from public.perfil_seguranca(new.user_id);
  if not found or not (pf.gravida or pf.isotretinoina or pf.alergia <> '') then return new; end if;
  codigos := public.codigos_contraindicados(pf.gravida, pf.isotretinoina, pf.alergia);

  -- O produto do passo: catálogo direto, item da estante (do catálogo ou de um scan) ou scan.
  v_catalogo := new.produto_catalogo_id; v_scan := new.product_scan_id; v_produto := null;
  if new.colecao_item_id is not null then
    select cp.produto_id, cp.product_scan_id, trim(coalesce(cp.marca, '') || ' ' || coalesce(cp.nome, ''))
      into v_catalogo, v_scan, v_produto
      from public.colecao_produtos cp where cp.id = new.colecao_item_id;
  end if;
  if v_catalogo is not null then
    select p.ativos_principais, p.seguro_gestante, coalesce(v_produto, trim(p.marca || ' ' || p.nome))
      into v_ativos, v_seguro, v_produto from public.produtos p where p.id = v_catalogo;
    if pf.gravida and v_seguro = false then motivo := 'seguro_gestante';
    elsif v_ativos && codigos then motivo := 'ativo'; end if;
  end if;
  if motivo is null and v_scan is not null then
    select coalesce(ps.resultado->'produto'->>'ativos_detectados', ''), coalesce(v_produto, trim(coalesce(ps.produto_marca, '') || ' ' || coalesce(ps.produto_nome, '')))
      into v_lidos, v_produto from public.product_scans ps where ps.id = v_scan;
    motivo := public.texto_contraindicado(v_lidos, pf.gravida, pf.isotretinoina, pf.alergia);
  end if;
  if motivo is null and v_produto is not null then
    motivo := public.texto_contraindicado(v_produto, pf.gravida, pf.isotretinoina, pf.alergia);
  end if;
  -- O passo em si (nome/ingrediente da IA).
  motivo_passo := public.texto_contraindicado(coalesce(new.nome, '') || ' ' || coalesce(new.ingrediente, ''), pf.gravida, pf.isotretinoina, pf.alergia);
  if motivo is null and motivo_passo is null then return new; end if;

  papel := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');

  -- Escolha DELA pelo app: fica, com o aviso forte (decisão de produto: quem decide é ela).
  -- Perfil só incompleto (sem gravidez declarada, sem isotretinoína, sem alergia): não avisa —
  -- "não é indicado para o seu momento" seria falso para ela (1.878 contas assim em 01/dez/2026).
  if papel = 'authenticated' and pf.incompleto and not pf.isotretinoina and pf.alergia = '' then
    return new;
  end if;
  if papel = 'authenticated' then
    new.aviso_nivel := 'forte';
    new.aviso_texto := 'Este produto não é indicado para o seu momento. Converse com o seu médico antes de usar.';
    perform public.registrar_evento_rotina(new.user_id, 'trava_contraindicacao', jsonb_build_object(
      'tabela', 'minha_rotina_passos', 'acao', 'aviso_forte', 'passo', new.nome, 'produto', v_produto,
      'motivo', coalesce(motivo, motivo_passo), 'perfil_incompleto', pf.incompleto));
    return new;
  end if;

  -- Gravação do sistema: o produto sai; passo de tratamento contraindicado não entra.
  if motivo is not null then
    new.colecao_item_id := null; new.produto_catalogo_id := null; new.product_scan_id := null;
  end if;
  if motivo_passo is not null and public.passo_basico(new.nome) is null then
    perform public.registrar_evento_rotina(new.user_id, 'trava_contraindicacao', jsonb_build_object(
      'tabela', 'minha_rotina_passos', 'acao', 'passo_removido', 'passo', new.nome, 'motivo', motivo_passo,
      'perfil_incompleto', pf.incompleto));
    if tg_op = 'INSERT' then return null; end if;
    -- UPDATE de um passo que já existe: não some sozinho; fica vazio e com o aviso.
    new.aviso_nivel := 'forte';
    new.aviso_texto := 'Este passo não é indicado para o seu momento. Converse com o seu médico antes de usar.';
    return new;
  end if;
  perform public.registrar_evento_rotina(new.user_id, 'trava_contraindicacao', jsonb_build_object(
    'tabela', 'minha_rotina_passos', 'acao', 'produto_removido', 'passo', new.nome, 'produto', v_produto,
    'motivo', motivo, 'perfil_incompleto', pf.incompleto));
  return new;
end $$;

drop trigger if exists minha_rotina_trava on public.minha_rotina_passos;
create trigger minha_rotina_trava
  before insert or update of colecao_item_id, produto_catalogo_id, product_scan_id, nome, ingrediente
  on public.minha_rotina_passos
  for each row execute function public.trava_minha_rotina();

-- Funções internas: só o banco chama (os gatilhos rodam como o dono).
revoke all on function public.registrar_evento_rotina(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.trava_protocolos() from public, anon, authenticated;
revoke all on function public.monitor_protocolos() from public, anon, authenticated;
revoke all on function public.trava_recomendacoes() from public, anon, authenticated;
revoke all on function public.trava_minha_rotina() from public, anon, authenticated;

-- ── Desfazer ──────────────────────────────────────────────────────────────────
-- drop trigger if exists protocolos_trava on public.protocolos;
-- drop trigger if exists protocolos_monitor on public.protocolos;
-- drop trigger if exists recomendacoes_trava on public.recomendacoes_produtos;
-- drop trigger if exists minha_rotina_trava on public.minha_rotina_passos;
-- (as funções, a tabela rotina_eventos e as colunas gerado_em/troca podem ficar: não fazem nada sozinhas)
