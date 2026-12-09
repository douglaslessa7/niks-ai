// Chave da régua da nota (tabela `nota_regua_config`, migration 20261231270000).
// Sorteio estável por conta (mesmo hash do `balde` de _shared/modelo-novo.ts, com prefixo
// próprio, para não cair no mesmo grupo de outra troca). Qualquer falha ao ler = desligado.

import { balde } from '../modelo-novo.ts'

const CACHE_MS = 60_000
let cache: { em: number; percentual: number } | null = null

export async function percentualRegua(): Promise<number> {
  if (cache && Date.now() - cache.em < CACHE_MS) return cache.percentual
  let percentual = 0
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !chave) throw new Error('sem SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY')
    const res = await fetch(`${url}/rest/v1/nota_regua_config?id=eq.1&select=percentual`,
      { headers: { apikey: chave, Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(3_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const [linha] = await res.json()
    const p = Number(linha?.percentual)
    percentual = Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : 0
  } catch (e) {
    console.error('[regua] config ilegível, régua desligada', String((e as Error)?.message ?? e))
  }
  cache = { em: Date.now(), percentual }
  return percentual
}

/** A conta cai na régua? */
export async function usaRegua(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false
  const p = await percentualRegua()
  if (p <= 0) return false
  return (await balde(`regua:${userId}`)) < p
}

/** Só para testes. */
export function _limparCacheRegua() { cache = null }
