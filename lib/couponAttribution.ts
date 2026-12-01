// Atribuição de cupom no app: liga o cupom aplicado ao user_id real.
//
// ⚠️ Usa o id GUARDADO no store (`rcAppUserId`, nome antigo): desde a remoção do RevenueCat
// é o alias anônimo do Superwall do momento da aplicação. A atribuição independe da ordem
// das chamadas do cadastro.
//
// A CONVERSÃO (converteu=true) era confirmada pelo revenuecat-webhook; sem o RevenueCat, falta
// marcá-la no superwall-webhook (pelo mesmo alias) — pendência em docs/revenuecat-legado.md.
// Esta função só faz o link do user_id.
//
// NUNCA lança: atribuição falhando não pode travar o signup nem a entrada no app.
// A assinatura da usuária vale mais que a métrica.

import { useAppStore } from '../store/onboarding'

const FUNCTION_URL = 'https://utpljvwmeyeqwrfulbfr.supabase.co/functions/v1/atribuir-cupom'
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV0cGxqdndtZXllcXdyZnVsYmZyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwOTc4MTUsImV4cCI6MjA4ODY3MzgxNX0.zFbYbO2LbjK1DZSK4JRkieWiD0JHnDRCMtkPU1kWaxI'

export async function attributeCouponIfAny(userId: string): Promise<void> {
  try {
    const applied = useAppStore.getState().appliedCoupon
    if (!applied || !userId) return

    const res = await fetch(FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: ANON_KEY,
        Authorization: `Bearer ${ANON_KEY}`,
      },
      body: JSON.stringify({
        user_id: userId,
        rc_app_user_id: applied.rcAppUserId,
        codigo: applied.codigo,
      }),
    })

    // Sucesso (ligou ou não havia o que ligar) → limpa para não repetir. É idempotente
    // de qualquer forma. Em falha de rede, mantém o cupom guardado.
    if (res.ok) {
      useAppStore.getState().setAppliedCoupon(null)
    }
  } catch {
    // Silencioso de propósito.
  }
}
