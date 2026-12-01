-- ─────────────────────────────────────────────────────────────────────────────
-- Produtos de casa do pós-compra v2: ponto só por produto de skincare RECONHECIDO e ÚNICO
-- (30/nov/2026, decisão do produto).
--
-- Antes: o app mandava "quantos produtos" (= fotos tiradas) e o servidor confiava no número
-- (10 fotos do mesmo protetor = +200). Agora:
--   1. Na hora da foto (antes da conta), a Edge Function `identificar-produto-casa` identifica o
--      produto (Haiku) e, se for skincare e ainda não aceito neste aparelho, grava uma linha
--      aqui e devolve o id.
--   2. No cadastro, o app manda os ids (`produtos_ids`) na ação `boas_vindas` da `cartas`, que
--      fica com um id por produto (regra fuzzy de marca + nome, _shared/produtosCasa.ts) e chama
--      `boas_vindas_com_produtos`: o banco confere de novo, credita pelo `boas_vindas` de sempre
--      e marca os ids como desta conta — um id nunca vale duas vezes, nem em outra conta.
--   3. Teto: 7 produtos (+140), o limite de fotos do lote. `cartas_config.boas_vindas.produtos_max`
--      passa de 10 para 7 (vale também para as builds antigas, que mandam o número).
-- `boas_vindas(uuid, integer, timestamptz)` NÃO muda nesta migration.
-- Só o service role mexe em tudo daqui.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.pos_compra_produtos (
  id uuid primary key default gen_random_uuid(),
  marca text not null check (char_length(marca) between 1 and 200),
  nome text not null check (char_length(nome) between 1 and 300),
  marca_norm text not null default '',
  nome_norm text not null default '',
  categoria text not null check (char_length(categoria) between 1 and 40),
  corpo boolean not null default false,
  criado_em timestamptz not null default now(),
  -- A conta que recebeu os pontos deste produto (null = ainda sem dona).
  resgatado_por uuid references public.users (id) on delete set null,
  resgatado_em timestamptz
);
create index if not exists pos_compra_produtos_criado_idx on public.pos_compra_produtos (criado_em);

alter table public.pos_compra_produtos enable row level security;
revoke all on public.pos_compra_produtos from public, anon, authenticated;

update public.cartas_config
   set boas_vindas = boas_vindas || '{"produtos_max": 7}'::jsonb
 where id = 1
   and coalesce((boas_vindas ->> 'produtos_max')::int, 10) <> 7;

alter table public.cartas_config alter column boas_vindas set default
  '{"ativa": true, "pontos": 100, "sequencia": 1, "pontos_produto": 20, "produtos_max": 7}'::jsonb;

-- Credita as boas-vindas com os produtos de casa (ids). Os ids inválidos são ignorados sem erro.
create or replace function public.boas_vindas_com_produtos(p_uid uuid, p_ids uuid[], p_agora timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  maxp integer;
  validos uuid[];
  n integer;
  r jsonb;
begin
  select greatest(coalesce((boas_vindas ->> 'produtos_max')::int, 7), 0) into maxp
    from public.cartas_config where id = 1;
  maxp := coalesce(maxp, 7);

  -- Trava as linhas: duas contas não resgatam o mesmo id ao mesmo tempo.
  perform 1 from public.pos_compra_produtos where id = any(coalesce(p_ids, '{}')) for update;

  -- Válidos: desta conta ou sem dona, até 7 dias, skincare; um por produto (chave normalizada —
  -- a Edge Function já tirou as leituras parecidas; isto é a rede de segurança).
  select coalesce(array_agg(id order by criado_em), '{}') into validos from (
    select distinct on (marca_norm, nome_norm) id, criado_em
      from public.pos_compra_produtos
     where id = any(coalesce(p_ids, '{}'))
       and (resgatado_por is null or resgatado_por = p_uid)
       and criado_em >= p_agora - interval '7 days'
       and categoria <> 'outro' and not corpo
     order by marca_norm, nome_norm, criado_em
  ) x;
  n := least(coalesce(array_length(validos, 1), 0), maxp);
  validos := validos[1:n];

  r := public.boas_vindas(p_uid, n, p_agora);
  if coalesce((r ->> 'ok')::boolean, false) and n > 0 then
    update public.pos_compra_produtos
       set resgatado_por = p_uid, resgatado_em = p_agora
     where id = any(validos) and resgatado_por is null;
  end if;
  return r || jsonb_build_object('produtos_validos', n);
end;
$$;

revoke all on function public.boas_vindas_com_produtos(uuid, uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.boas_vindas_com_produtos(uuid, uuid[], timestamptz) to service_role;
