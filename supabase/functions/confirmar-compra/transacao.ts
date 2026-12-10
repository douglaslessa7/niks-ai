// Busca da compra pelo id da TRANSAÇÃO (10/dez/2026), além do id anônimo do Superwall.
//
// Por quê: quem volta a assinar com o mesmo Apple ID (RESUBSCRIBE) ou reinstalou o app recebe
// o webhook do Superwall com o id anônimo ANTIGO (o da assinatura original), e a busca pelo id
// do aparelho não acha nada — ela ficava em "Ainda não recebemos a confirmação da Apple"
// (teste da 1.68 (1) em 10/dez). O app manda o `storeTransactionId` que o Superwall entrega no
// fim da compra; aqui ele é casado com `payload.event_data.transaction_id` do webhook.
//
// Mesmas regras da `compra_recente_superwall` (migration 20261230120000): evento de compra
// recebido na janela (15 min sem conta, 60 com conta), assinatura ativa/cancelada/com problema
// de cobrança e ainda sem expirar. Sem dependência do Supabase: testado em transacao_test.ts.

/** Id de transação da Apple: só dígitos. */
export const TRANSACAO = /^\d{1,32}$/

export const TIPOS_DE_COMPRA = ['initial_purchase', 'renewal', 'product_change', 'uncancellation']
export const STATUS_VALIDOS = ['ativa', 'cancelada', 'problema_cobranca']

export type CompraEncontrada =
  | { confirmado: true; produto: string | null; otid: string; ambiente: string | null; expira_em: string }
  | { confirmado: false; motivo: string }

export type ConsultasTransacao = {
  /** O evento de compra mais recente com essa transação, recebido depois de `desde`. */
  eventoDaTransacao: (transacao: string, desde: string, tipos: string[]) => Promise<{ original_transaction_id: string } | null>
  /** A assinatura (por original_transaction_id). */
  assinatura: (otid: string) => Promise<{ produto: string | null; ambiente: string | null; status: string; expira_em: string | null } | null>
}

export async function compraPorTransacao(
  db: ConsultasTransacao, transacao: string, minutos: number, agora: Date = new Date(),
): Promise<CompraEncontrada> {
  if (!TRANSACAO.test(transacao)) return { confirmado: false, motivo: 'transação inválida' }
  const janela = Math.min(Math.max(minutos, 1), 60)
  const desde = new Date(agora.getTime() - janela * 60_000).toISOString()
  const ev = await db.eventoDaTransacao(transacao, desde, TIPOS_DE_COMPRA)
  if (!ev?.original_transaction_id) return { confirmado: false, motivo: 'sem compra recente com essa transação' }
  const a = await db.assinatura(ev.original_transaction_id)
  if (!a || !STATUS_VALIDOS.includes(a.status) || !a.expira_em || new Date(a.expira_em) <= agora) {
    return { confirmado: false, motivo: 'assinatura não está ativa' }
  }
  return { confirmado: true, produto: a.produto ?? null, otid: ev.original_transaction_id, ambiente: a.ambiente ?? null, expira_em: a.expira_em }
}

/** As consultas de verdade (supabase-js com a service role). */
// deno-lint-ignore no-explicit-any
export function consultasDoBanco(supabase: any): ConsultasTransacao {
  return {
    eventoDaTransacao: async (transacao, desde, tipos) => {
      const { data, error } = await supabase
        .from('loja_eventos')
        .select('original_transaction_id')
        .gt('recebido_em', desde)
        .in('tipo', tipos)
        .eq('payload->event_data->>transaction_id', transacao)
        .order('recebido_em', { ascending: false })
        .limit(1)
      if (error) throw error
      return data?.[0] ?? null
    },
    assinatura: async (otid) => {
      const { data, error } = await supabase
        .from('assinaturas_loja')
        .select('produto, ambiente, status, expira_em')
        .eq('original_transaction_id', otid)
        .maybeSingle()
      if (error) throw error
      return data ?? null
    },
  }
}
