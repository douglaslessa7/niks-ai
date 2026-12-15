// Tipo da falha da Anthropic (15/dez/2026), para o motivo gravado em `ia_custos.fallback_motivo`
// e no log quando a pergunta vai para a OpenAI. Regra: QUALQUER falha da Anthropic vai para a
// OpenAI (crédito, chave, 429, 500/529, fora do ar, timeout, resposta vazia/cortada/ilegível).

export type TipoFalha =
  | 'sem_credito' | 'chave_invalida' | 'limite_429' | 'sobrecarga_529' | 'erro_servidor'
  | 'timeout' | 'fora_do_ar' | 'vazia' | 'cortada' | 'json_ilegivel' | 'erro'

/** Erro lançado pela chamada (SDK da Anthropic ou fetch) → tipo da falha. */
export function tipoFalhaAnthropic(e: unknown): TipoFalha {
  const status = (e as { status?: number })?.status
  const texto = `${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? e} ${JSON.stringify((e as { error?: unknown })?.error ?? '')}`
  if (/credit balance|insufficient.{0,20}credit/i.test(texto) || status === 402) return 'sem_credito'
  if (status === 401 || status === 403) return 'chave_invalida'
  if (status === 429) return 'limite_429'
  if (status === 529 || /overloaded/i.test(texto)) return 'sobrecarga_529'
  if (typeof status === 'number' && status >= 500) return 'erro_servidor'
  if (/timeout|timed out|demora|aborted|AbortError/i.test(texto)) return 'timeout'
  if (/connection|network|fetch failed|dns|ECONN/i.test(texto)) return 'fora_do_ar'
  return 'erro'
}

/** Resposta que chegou mas não serve: vazia, cortada pelo limite de tokens ou fora do formato. */
export function tipoRespostaRuim(texto: string, stopReason: string | null | undefined): TipoFalha {
  if (stopReason === 'max_tokens') return 'cortada'
  if (!texto.trim()) return 'vazia'
  return 'json_ilegivel'
}

/** Motivo curto para `ia_custos`/log: "haiku: timeout: <detalhe>". */
export function motivoFalha(modelo: string, tipo: TipoFalha, detalhe?: string): string {
  const d = (detalhe ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return `${modelo}: ${tipo}${d ? `: ${d}` : ''}`
}
