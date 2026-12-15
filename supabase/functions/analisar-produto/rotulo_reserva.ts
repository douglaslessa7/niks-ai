// Reserva da transcrição do rótulo (15/dez/2026): a Anthropic falhou de qualquer jeito → o mesmo
// pedido e schema no gpt-5.4-mini. Arquivo sem dependências: cada função leva a sua cópia de
// ingredientes.ts (de datas diferentes), e esta reserva tem que funcionar com qualquer uma.

// deno-lint-ignore no-explicit-any
type Supabase = any
type Imagem = { base64: string; mimeType: string }
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

export const MODELO_ROTULO_RESERVA = 'gpt-5.4-mini'
const PRECO = { i: 0.75, o: 4.5 } // US$ por 1M, o mesmo de _shared/ia-custos.ts
const TEMPO_MS = 40_000

const jsonDe = (t: string) => { try { return JSON.parse(t) } catch { const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null } catch { return null } } }

export async function transcreverRotuloGpt<T>(a: {
  supabase: Supabase; userId: string; imagens: Imagem[]; funcaoCusto: string; motivo: string
  sistema: string; schema: unknown; ler: (s: any) => T | null
}): Promise<T | null> {
  const t0 = Date.now()
  const apiKey = Deno.env.get('OPENAI_API_KEY') ?? ''
  if (!apiKey) { console.error('ingredientes: rótulo (gpt) — sem OPENAI_API_KEY'); return null }
  let data: any = null
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODELO_ROTULO_RESERVA,
        max_completion_tokens: 6000,
        reasoning_effort: 'low',
        response_format: { type: 'json_schema', json_schema: { name: 'transcricao_rotulo', strict: true, schema: a.schema } },
        messages: [
          { role: 'system', content: a.sistema },
          { role: 'user', content: [
            ...a.imagens.slice(0, 2).map((img) => ({ type: 'image_url', image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}` } })),
            { type: 'text', text: 'Transcreva a lista de ingredientes.' },
          ] },
        ],
      }),
      signal: AbortSignal.timeout(TEMPO_MS),
    })
    data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data?.error ?? data).slice(0, 300)}`)
    return a.ler(jsonDe(data?.choices?.[0]?.message?.content ?? ''))
  } catch (e) {
    console.error('ingredientes: rótulo (gpt)', (e as Error)?.message ?? e)
    return null
  } finally {
    // Sem await: o custo nunca atrasa (CLAUDE.md, regra 10).
    EdgeRuntime.waitUntil(registrar(a.supabase, a.funcaoCusto, a.userId, data?.usage, Date.now() - t0, a.motivo))
  }
}

async function registrar(supabase: Supabase, funcao: string, userId: string, us: any, ms: number, motivo: string) {
  try {
    const input = us?.prompt_tokens ?? 0
    const output = us?.completion_tokens ?? 0
    await supabase.from('ia_custos').insert({
      funcao, user_id: userId, provedor: 'openai', modelo: MODELO_ROTULO_RESERVA, esforco: 'low',
      input_tokens: input, cache_write_tokens: 0, cache_read_tokens: 0, output_tokens: output,
      custo_usd: Number(((input * PRECO.i + output * PRECO.o) / 1e6).toFixed(6)),
      duracao_ms: ms, fallback_motivo: motivo, uso_estimado: us == null,
    })
  } catch (e) { console.error('ingredientes: custo (rótulo gpt)', e) }
}
