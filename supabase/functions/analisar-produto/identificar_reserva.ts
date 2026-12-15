// Reserva da identificação do produto no scan (09/dez/2026): Haiku sem resposta → gpt-6-luna
// (percentual de `ia_modelos_config`) → gpt-5.4-mini. Parte pura, sem rede (ingredientes.ts chama).
import { comReserva, RespostaInvalida, sortear, type ConfigModelo } from '../_shared/modelo-novo.ts'

export interface IdentificacaoLida { marca: string | null; nome: string | null; tem_lista: boolean; ms: number }

export const MINI_IDENT = 'gpt-5.4-mini'
// Tempo-limite da identificação (09/dez/2026): o luna e o mini dividem o `timeout_ms` da
// tabela (8 s). Com menos de 1 s sobrando, o mini nem é chamado e o scan segue sem identificar.
const SOBRA_MINIMA_MS = 1_000

export type ChamarIdentOpenAI = (modelo: string, signal: AbortSignal, motivo: string | null) => Promise<IdentificacaoLida>

// Sem a linha da config (ilegível ou desligada): o mini sozinho, com este tempo-limite.
export const TEMPO_MINI_SEM_CONFIG_MS = 8_000

/**
 * Haiku não respondeu: luna se sorteada (com o mini de reserva). 15/dez/2026: fora do percentual
 * ou sem config → o mini direto (antes: null, e o scan seguia sem identificar).
 */
export async function identificarReserva(cfg: ConfigModelo | null, chave: string, chamar: ChamarIdentOpenAI): Promise<IdentificacaoLida | null> {
  const novo = await sortear(cfg, chave)
  if (!novo) {
    try {
      return await chamar(MINI_IDENT, AbortSignal.timeout(cfg?.timeoutMs ?? TEMPO_MINI_SEM_CONFIG_MS), cfg ? 'luna fora do percentual' : 'sem config do luna')
    } catch (e) {
      console.error('ingredientes: identificar (mini direto)', (e as Error)?.message ?? e)
      return null
    }
  }
  const fim = Date.now() + novo.timeoutMs
  try {
    const d = await comReserva<IdentificacaoLida>({
      novo,
      chamarNovo: (modelo, signal) => chamar(modelo, signal, null),
      chamarReserva: (motivo) => {
        const resta = fim - Date.now()
        if (resta < SOBRA_MINIMA_MS) throw new Error(`identificação sem tempo para o mini (${motivo})`)
        return chamar(MINI_IDENT, AbortSignal.timeout(resta), motivo)
      },
    })
    return d.valor
  } catch (e) {
    console.error('ingredientes: identificar (reserva)', (e as Error)?.message ?? e)
    return null
  }
}

const jsonDe = (t: string) => { try { return JSON.parse(t) } catch { const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null } catch { return null } } }

/** Lê a resposta do modelo; fora do formato → RespostaInvalida (o luna cai no mini). */
export function lerIdentOpenAI(texto: string, ms: number): IdentificacaoLida {
  const s = jsonDe(texto)
  if (!s || typeof s !== 'object' || !('marca' in s) || !('nome' in s)) throw new RespostaInvalida(`sem marca/nome: ${texto.slice(0, 120)}`)
  const txt = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : null
  return { marca: txt(s.marca), nome: txt(s.nome), tem_lista: s.tem_lista_ingredientes === true, ms }
}
