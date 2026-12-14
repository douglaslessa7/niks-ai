-- Trava da Minha rotina, perfil só incompleto (14/dez/2026, decisão do Felipe).
-- Gravação do sistema (não do app) num passo que já existe, cujo nome/ingrediente é contraindicado
-- para o perfil: o produto sai e o passo fica vazio. Antes o aviso era sempre o forte ("Converse com
-- o seu médico"); para perfil só incompleto passa a ser o texto neutro, nível leve. Gravidez declarada,
-- isotretinoína e alergia continuam com o aviso forte. Só muda a função; o gatilho é o mesmo.
-- Base: a definição NO AR lida em 14/dez/2026 (pg_get_functiondef). Volta:
-- supabase/rollback/20261231300000_trava_incompleto_texto_neutro_volta.sql
CREATE OR REPLACE FUNCTION public.trava_minha_rotina()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- Perfil só incompleto (sem gravidez declarada, sem isotretinoína, sem alergia): texto neutro,
    -- sem "converse com o seu médico" (decisão de 14/dez/2026; mesma razão da exceção de 01/dez).
    if pf.incompleto and not pf.isotretinoina and pf.alergia = '' then
      new.aviso_nivel := 'leve';
      new.aviso_texto := 'Por segurança para o seu momento, este passo ficou sem produto recomendado.';
      return new;
    end if;
    new.aviso_nivel := 'forte';
    new.aviso_texto := 'Este passo não é indicado para o seu momento. Converse com o seu médico antes de usar.';
    return new;
  end if;
  perform public.registrar_evento_rotina(new.user_id, 'trava_contraindicacao', jsonb_build_object(
    'tabela', 'minha_rotina_passos', 'acao', 'produto_removido', 'passo', new.nome, 'produto', v_produto,
    'motivo', motivo, 'perfil_incompleto', pf.incompleto));
  return new;
end $function$
;
