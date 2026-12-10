// Resposta da OpenAI → estado da conta. 429 sozinho não basta: o limite por minuto
// (rate_limit_exceeded) também é 429 e não é falta de crédito.
export type EstadoOpenAI = 'ok' | 'sem_credito' | 'erro'

export function classificarOpenAI(status: number, corpo: string): EstadoOpenAI {
  if (status >= 200 && status < 300) return 'ok'
  if (status === 401 || status === 402) return 'sem_credito'
  if (/insufficient_quota|billing|exceeded your current quota|credit balance/i.test(corpo)) return 'sem_credito'
  return 'erro'
}
