-- 09/dez/2026: reserva da identificação do produto no scan (analisar-produto/ingredientes.ts).
-- Haiku sem resposta → gpt-6-luna para o percentual desta linha → gpt-5.4-mini de reserva do luna.
-- Fora do percentual: como antes (sem identificação; sem lista de ingredientes e sem nota estável).
-- Começa DESLIGADO (0%). Ligar aos poucos:  update ia_modelos_config set percentual = 10 where funcao = 'analisar-produto-identificar';
-- Volta:  update ... set percentual = 0  (ou delete da linha).
insert into public.ia_modelos_config (funcao, modelo, percentual, timeout_ms) values
  ('analisar-produto-identificar', 'gpt-6-luna', 0, 8000)
on conflict (funcao) do nothing;
