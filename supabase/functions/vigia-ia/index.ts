import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { MODELO_OPENAI, registrarIa } from '../_shared/ia-custos.ts'
import { classificarOpenAI } from './classificar.ts'

// Vigia da OpenAI (10/dez/2026). Em 07/dez a OpenAI ficou sem crédito com a Anthropic já
// parada e o app ficou sem IA sem ninguém saber. A cada 5 min (pg_cron, job `vigia-ia`,
// segredo no Vault `vigia_ia_secret`) faz uma chamada mínima ao gpt-5.4-mini:
//   · sem crédito/cota (429 insufficient_quota, 402) ou chave recusada (401) →
//     public.alertar_ia('openai', …): erros_app + push para a equipe (1 por 2 h);
//   · respondeu → public.alertar_ia_voltou('openai'): avisa que voltou, se tinha avisado.
//   · outro erro (rede, 5xx, limite por minuto) → só log: não é falta de crédito.
// A Anthropic não precisa de vigia: o gatilho de anthropic_contas avisa quando uma função
// marca a conta sem crédito (migration 20261231290000).
// Trava: header x-admin-secret = secret VIGIA_IA_SECRET. verify_jwt = false. O app nunca chama.
// Secrets: VIGIA_IA_SECRET, OPENAI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } })

serve(async (req) => {
  const esperado = Deno.env.get('VIGIA_IA_SECRET')
  if (!esperado || req.headers.get('x-admin-secret') !== esperado) return json({ error: 'Unauthorized' }, 401)
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const t0 = Date.now()
  let status = 0
  let corpo = ''
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY') ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODELO_OPENAI, messages: [{ role: 'user', content: 'ok' }], max_completion_tokens: 16 }),
      signal: AbortSignal.timeout(20_000),
    })
    status = r.status
    corpo = await r.text()
  } catch (e) {
    console.error('vigia-ia: sem resposta da OpenAI', String((e as Error)?.message ?? e))
    return json({ openai: 'sem_resposta' })
  }

  const estado = classificarOpenAI(status, corpo)
  if (estado === 'ok') {
    try {
      const u = JSON.parse(corpo)?.usage ?? {}
      registrarIa({
        funcao: 'vigia-ia', provedor: 'openai', modelo: MODELO_OPENAI, parte: 'interno', duracaoMs: Date.now() - t0,
        uso: { input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0 },
      })
    } catch { /* registro nunca derruba o vigia */ }
    const { data: voltou, error } = await supabase.rpc('alertar_ia_voltou', { p_provedor: 'openai' })
    if (error) console.error('vigia-ia: alertar_ia_voltou', error.message)
    return json({ openai: 'ok', avisou_volta: !!voltou })
  }
  if (estado === 'sem_credito') {
    const { data: avisou, error } = await supabase.rpc('alertar_ia', {
      p_provedor: 'openai', p_detalhe: `HTTP ${status}: ${corpo.slice(0, 300)}`,
    })
    if (error) console.error('vigia-ia: alertar_ia', error.message)
    return json({ openai: 'sem_credito', avisou: !!avisou })
  }
  console.error('vigia-ia: erro da OpenAI que não é crédito', status, corpo.slice(0, 300))
  return json({ openai: 'erro', status })
})
