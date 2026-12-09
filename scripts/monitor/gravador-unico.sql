-- Monitor do gravador único (09/dez/2026): o grupo da chave (`rotina_config.contas`, ou todas
-- com `gravador = 'todas'`) contra o resto, nas últimas 24 h. Rodar uma vez por dia:
--   supabase db query --linked -f scripts/monitor/gravador-unico.sql
-- Só leitura. Colunas: métrica, grupo (chave/resto), valor, contas do grupo e valor por mil contas
-- (vazio nas métricas que já são taxa ou tempo).
-- O que esperar com a build da loja:
--   * 2c (proposta) = 0: a build da loja não pede proposta;
--   * 1a/1b do grupo perto do 1c do resto, por mil contas (o resto só gera rotina_sobrescrita_2h);
--   * 2b (% de erro do lote) e 3 (erros_app) do grupo não acima do resto;
--   * 4b (chat aprovado e não gravado) do grupo não acima do resto;
--   * 5 (passo em dobro) é o risco novo: o grupo preserva os passos dela.
with
cfg as (select gravador, contas from public.rotina_config where id = 1),
chave as (select unnest(contas) as id from cfg),
g as (
  select u.id,
         case when (select gravador from cfg) = 'todas' or u.id in (select id from chave) then 'chave' else 'resto' end as grupo
    from public.users u
),
tam as (select grupo, count(*) as contas from g group by grupo),
ini as (select now() - interval '24 hours' as t),
ev as (
  select g.grupo, e.tipo, e.detalhe
    from public.rotina_eventos e join g on g.id = e.user_id
   where e.criado_em >= (select t from ini)
),
lt as (
  select g.grupo, l.status, l.rotina_status, extract(epoch from l.concluido_em - l.criado_em) as seg
    from public.rotina_lotes l join g on g.id = l.user_id
   where l.criado_em >= (select t from ini)
),
er as (
  select g.grupo, e.tela
    from public.erros_app e join g on g.id = e.user_id
   where e.criado_em >= (select t from ini)
),
sg as (
  select g.grupo, s.status, s.applied_at
    from public.coach_protocol_suggestions s join g on g.id = s.user_id
   where s.created_at >= (select t from ini)
),
-- Passo em dobro: contas com lote pronto nas 24 h cuja Minha rotina tem dois passos da mesma
-- categoria no mesmo período (categoria pelo nome e ingrediente; aproximação). Sérum fica de fora:
-- a rotina do motor já põe dois séruns no mesmo período de propósito.
cat as (
  select m.user_id, m.periodo,
         case
           when n ~ '(protetor|fps|spf|filtro solar|bloqueador)' then 'protetor'
           when n ~ '(limp|cleanser|sabonete|espuma|micelar)' then 'limpeza'
           when n ~ '(t[oô]nico|toner)' then 'tonico'
           when n ~ '(olhos|olheira|eye)' then 'olhos'
           when n ~ '(s[ée]rum|ampola)' then 'serum'
           when n ~ '(hidrat|moistur|creme|loção|locao|gel-creme)' then 'hidratante'
         end as categoria
    from (select user_id, periodo, lower(coalesce(nome, '') || ' ' || coalesce(ingrediente, '')) as n
            from public.minha_rotina_passos
           where user_id in (select l.user_id from public.rotina_lotes l
                              where l.criado_em >= (select t from ini) and l.status = 'pronto')) m
),
dobro as (
  select c.user_id, bool_or(c.n > 1) as tem_dobro
    from (select user_id, periodo, categoria, count(*) as n from cat where categoria is not null and categoria <> 'serum'
           group by user_id, periodo, categoria) c
   group by c.user_id
),
m as (
  select '1a trocas: rotina_substituida em menos de 1 min' as metrica, t.grupo,
         count(ev.tipo) filter (where ev.tipo = 'rotina_substituida' and (ev.detalhe->>'minutos_desde_anterior')::numeric < 1)::numeric as valor, true as por_mil
    from tam t left join ev using (grupo) group by t.grupo
  union all
  select '1b trocas: rotina_substituida em menos de 2 h', t.grupo,
         count(ev.tipo) filter (where ev.tipo = 'rotina_substituida' and (ev.detalhe->>'minutos_desde_anterior')::numeric < 120), true
    from tam t left join ev using (grupo) group by t.grupo
  union all
  select '1c trocas: rotina_sobrescrita_2h (caminho antigo)', t.grupo,
         count(ev.tipo) filter (where ev.tipo = 'rotina_sobrescrita_2h'), true
    from tam t left join ev using (grupo) group by t.grupo
  union all
  select '1d propostas criadas (rotina_proposta)', t.grupo,
         count(ev.tipo) filter (where ev.tipo = 'rotina_proposta'), true
    from tam t left join ev using (grupo) group by t.grupo
  union all
  select '2a lotes enviados', t.grupo, count(lt.status), true
    from tam t left join lt using (grupo) group by t.grupo
  union all
  select '2b lotes: % com erro', t.grupo,
         round(100.0 * count(lt.status) filter (where lt.status = 'erro') / nullif(count(lt.status), 0), 1), false
    from tam t left join lt using (grupo) group by t.grupo
  union all
  select '2c lotes: rotina virou proposta (tem de ser 0)', t.grupo,
         count(lt.status) filter (where lt.rotina_status = 'proposta'), false
    from tam t left join lt using (grupo) group by t.grupo
  union all
  select '2d lotes: segundos até pronto (mediana)', t.grupo,
         round((percentile_cont(0.5) within group (order by lt.seg) filter (where lt.status = 'pronto'))::numeric, 1), false
    from tam t left join lt using (grupo) group by t.grupo
  union all
  select '2e lotes: segundos até pronto (p90)', t.grupo,
         round((percentile_cont(0.9) within group (order by lt.seg) filter (where lt.status = 'pronto'))::numeric, 1), false
    from tam t left join lt using (grupo) group by t.grupo
  union all
  select '3 erros_app (todas as telas)', t.grupo, count(er.grupo), true
    from tam t left join er using (grupo) group by t.grupo
  union all
  select '4a chat: sugestões aplicadas', t.grupo, count(sg.status) filter (where sg.status = 'applied'), true
    from tam t left join sg using (grupo) group by t.grupo
  union all
  select '4b chat: aprovadas e não gravadas (status approved)', t.grupo, count(sg.status) filter (where sg.status = 'approved'), true
    from tam t left join sg using (grupo) group by t.grupo
  union all
  select '5 passo em dobro: % das contas com lote pronto', g2.grupo,
         round(100.0 * count(*) filter (where d.tem_dobro) / nullif(count(*), 0), 1), false
    from dobro d join g g2 on g2.id = d.user_id group by g2.grupo
  union all
  select '6 trava_contraindicacao', t.grupo, count(ev.tipo) filter (where ev.tipo = 'trava_contraindicacao'), true
    from tam t left join ev using (grupo) group by t.grupo
)
select m.metrica, m.grupo, m.valor, tam.contas,
       case when m.por_mil then round(1000.0 * m.valor / nullif(tam.contas, 0), 2) end as por_mil_contas
  from m join tam using (grupo)
 order by m.metrica, m.grupo;
