// apple-notificacoes — repasse à Adapty (só para ela ver a receita; modo observador).
//
// Manda o corpo cru da Apple, intacto, para a URL de notificações da Adapty (segredo
// ADAPTY_APPLE_URL; a mesma URL serve produção e sandbox). Formato pedido pela Adapty:
// POST, `Content-Type: application/json`, sem `Authorization`.
//
// Roda em segundo plano e NUNCA muda a resposta à Apple: o Superwall continua sendo quem
// decide o 500 (repetição). Falha ou demora da Adapty só fica no log. Sem segredo: não faz nada.

export const ADAPTY_TIMEOUT_MS = 10_000

export type ResultadoAdapty = { status: number; ms: number } | null

export async function repassarAdapty(
  raw: string,
  url: string | undefined | null,
  doFetch: typeof fetch = fetch,
): Promise<ResultadoAdapty> {
  if (!url) return null
  const t0 = Date.now()
  try {
    const r = await doFetch(url, {
      method: 'POST',
      body: raw,
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(ADAPTY_TIMEOUT_MS),
    })
    await r.body?.cancel()
    const ms = Date.now() - t0
    if (r.status < 200 || r.status >= 300) console.error('APPLE_NOTIF adapty http', r.status, ms)
    return { status: r.status, ms }
  } catch (e) {
    console.error('APPLE_NOTIF adapty falhou', String(e))
    return { status: 0, ms: Date.now() - t0 }
  }
}
