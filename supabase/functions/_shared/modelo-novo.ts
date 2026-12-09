// Troca gradual de modelo com reserva (09/dez/2026: gpt-6-luna, reserva gpt-5.4-mini).
//
// A config fica na tabela `ia_modelos_config`, uma linha por função: modelo novo, percentual
// (0–100) e tempo-limite. Mudar o percentual NÃO pede deploy: a função relê a tabela a cada
// 60 s. Voltar tudo para o modelo de antes:  update ia_modelos_config set percentual = 0;
//
// Quem entra no percentual: hash SHA-256 de uma chave estável mod 100 (a mesma usuária cai
// sempre do mesmo lado). Chave = id da usuária (JWT); sem sessão, o IP do pedido (só o hash,
// em memória, nada é gravado); sem nenhum dos dois, sorteio por chamada.
//
// Regra de segurança: qualquer falha ao ler a config = modelo novo desligado (o de antes).

import { verifyJWT } from './jwt.ts'

// `esforco` (dez/2026): reasoning_effort pedido ao modelo novo; null = padrão do modelo.
export type ConfigModelo = { modelo: string; percentual: number; timeoutMs: number; esforco?: string | null }

/** Lance esta quando o modelo respondeu, mas a resposta não serve (JSON inválido, incompleta). */
export class RespostaInvalida extends Error {}
class TempoEsgotado extends Error {}

const CACHE_MS = 60_000
const cache = new Map<string, { em: number; valor: ConfigModelo | null }>()

export async function lerConfigModelo(funcao: string): Promise<ConfigModelo | null> {
  const c = cache.get(funcao)
  if (c && Date.now() - c.em < CACHE_MS) return c.valor
  let valor: ConfigModelo | null = null
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !chave) throw new Error('sem SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY')
    const res = await fetch(
      `${url}/rest/v1/ia_modelos_config?funcao=eq.${encodeURIComponent(funcao)}&select=modelo,percentual,timeout_ms,esforco`,
      { headers: { apikey: chave, Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(3_000) },
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const [linha] = await res.json()
    const percentual = Number(linha?.percentual)
    const timeoutMs = Number(linha?.timeout_ms)
    if (linha?.modelo && Number.isFinite(percentual) && percentual > 0 && Number.isFinite(timeoutMs) && timeoutMs > 0) {
      const esforco = typeof linha.esforco === 'string' && linha.esforco ? linha.esforco : null
      valor = { modelo: String(linha.modelo), percentual: Math.min(100, percentual), timeoutMs, esforco }
    }
  } catch (e) {
    console.error('[modelo-novo] config ilegível, modelo novo desligado', funcao, String((e as Error)?.message ?? e))
  }
  cache.set(funcao, { em: Date.now(), valor })
  return valor
}

/** Chave estável do pedido: id da usuária (JWT válido) → IP → null (sorteio). */
export async function chaveDoPedido(req: Request, userId?: string | null): Promise<string | null> {
  if (userId) return `u:${userId}`
  const auth = req.headers.get('authorization') ?? ''
  if (auth.startsWith('Bearer ')) {
    const sub = (await verifyJWT(auth.slice(7)).catch(() => null))?.sub
    if (sub) return `u:${sub}`
  }
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  return ip ? `ip:${ip}` : null
}

/** 0–99, estável para a mesma chave. */
export async function balde(chave: string): Promise<number> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chave)))
  return ((h[0] << 24 >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3]) % 100
}

/** A config sorteada para este pedido, ou null (fica no modelo de antes). */
export async function sortear(cfg: ConfigModelo | null, chave: string | null): Promise<ConfigModelo | null> {
  if (!cfg || cfg.percentual <= 0) return null
  const n = chave ? await balde(chave) : Math.floor(Math.random() * 100)
  return n < cfg.percentual ? cfg : null
}

export type Desfecho<T> = {
  valor: T
  /** true = respondeu o modelo novo; false = o de antes (não sorteada ou reserva). */
  novo: boolean
  /** true = tentou o novo, falhou e caiu na reserva. */
  reserva: boolean
  /** Por que caiu na reserva (vai para `ia_custos.fallback_motivo`). */
  motivo: string | null
}

/**
 * Tenta o modelo novo (se sorteado) com tempo-limite; falhou, demorou ou devolveu resposta
 * inválida → chama a reserva. `aoAbandonar` recebe o motivo quando o novo é descartado
 * (para registrar a tentativa perdida). Erro da reserva sobe para quem chamou, como antes.
 */
export async function comReserva<T>(p: {
  novo: ConfigModelo | null
  chamarNovo: (modelo: string, signal: AbortSignal) => Promise<T>
  chamarReserva: (motivo: string | null) => Promise<T>
  aoAbandonar?: (motivo: string) => void
}): Promise<Desfecho<T>> {
  let motivo: string | null = null
  if (p.novo) {
    const ctrl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const valor = await Promise.race([
        p.chamarNovo(p.novo.modelo, ctrl.signal),
        new Promise<never>((_, rej) => {
          // Primeiro o tempo esgotado, depois o abort: senão o erro do abort ganha a corrida.
          timer = setTimeout(() => { rej(new TempoEsgotado()); ctrl.abort() }, p.novo!.timeoutMs)
        }),
      ])
      return { valor, novo: true, reserva: false, motivo: null }
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 200)
      motivo = e instanceof TempoEsgotado
        ? `${p.novo.modelo}: timeout ${p.novo.timeoutMs}ms`
        : e instanceof RespostaInvalida
        ? `${p.novo.modelo}: json ${msg}`
        : `${p.novo.modelo}: erro ${msg}`
      console.warn('[modelo-novo] caiu na reserva —', motivo)
      try { p.aoAbandonar?.(motivo) } catch { /* registro nunca derruba a análise */ }
    } finally {
      clearTimeout(timer)
    }
  }
  const valor = await p.chamarReserva(motivo)
  return { valor, novo: false, reserva: motivo !== null, motivo }
}
