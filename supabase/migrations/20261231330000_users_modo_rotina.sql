-- Modo de montar a rotina por conta (14/dez/2026, aprovada pelo Felipe; aplicar só com OK,
-- uma de cada vez, nunca `db push`).
-- 'casa'  = o produto dela ganha sem comparar nota (só o protetor abaixo do FPS mínimo é trocado);
-- 'misto' = o dela fica, a não ser que a nota seja < 40; 'zero' = o motor ignora a estante;
-- null    = comportamento de hoje (sem mudança para quem não escolheu). Regras em `_shared/motor/casa.ts`.
-- Lida por `_shared/motor/recomendar.ts` e `montar-rotina-com-produtos/v2.ts` com `select('*')`;
-- valor fora da lista é ignorado lá (`ehModoRotina`) e recusado aqui pela checagem.
alter table public.users add column if not exists modo_rotina text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'users_modo_rotina_check' and conrelid = 'public.users'::regclass
  ) then
    alter table public.users add constraint users_modo_rotina_check
      check (modo_rotina in ('casa', 'misto', 'zero'));
  end if;
end $$;

comment on column public.users.modo_rotina is
  'Modo de montar a rotina: casa | misto | zero. null = comportamento padrão (como antes de 14/dez/2026).';
