// deno test --no-lock --config deno.json confirmar-compra/transacao_test.ts (de supabase/functions)
import { assertEquals } from 'jsr:@std/assert@1'
import { compraPorTransacao, type ConsultasTransacao } from './transacao.ts'

const AGORA = new Date('2026-12-10T14:48:00Z')
type Ev = { tx: string; otid: string; tipo: string; recebido: string }
type As = { otid: string; produto: string; ambiente: string; status: string; expira_em: string }

function banco(eventos: Ev[], assinaturas: As[]): ConsultasTransacao {
  return {
    eventoDaTransacao: (tx, desde, tipos) => Promise.resolve(
      eventos.filter((e) => e.tx === tx && e.recebido > desde && tipos.includes(e.tipo))
        .sort((a, b) => b.recebido.localeCompare(a.recebido))
        .map((e) => ({ original_transaction_id: e.otid }))[0] ?? null),
    assinatura: (otid) => Promise.resolve(assinaturas.find((a) => a.otid === otid) ?? null),
  }
}

// O caso do teste de 10/dez: reassinatura (webhook "renewal" com o id anônimo antigo), 2 min antes.
const reassinatura = banco(
  [{ tx: '2000001111', otid: '2000000001', tipo: 'renewal', recebido: '2026-12-10T14:45:40Z' }],
  [{ otid: '2000000001', produto: 'br.com.niksai.app.anual.149', ambiente: 'SANDBOX', status: 'ativa', expira_em: '2026-12-11T14:45:33Z' }],
)

Deno.test('reassinatura: acha pela transação nova', async () => {
  const r = await compraPorTransacao(reassinatura, '2000001111', 15, AGORA)
  assertEquals(r.confirmado, true)
  if (r.confirmado) assertEquals([r.produto, r.otid, r.ambiente], ['br.com.niksai.app.anual.149', '2000000001', 'SANDBOX'])
})

Deno.test('transação que não é desta compra: não confirma', async () => {
  assertEquals((await compraPorTransacao(reassinatura, '2000009999', 15, AGORA)).confirmado, false)
  // o id ORIGINAL não vale como transação da compra
  assertEquals((await compraPorTransacao(reassinatura, '2000000001', 15, AGORA)).confirmado, false)
})

Deno.test('fora da janela: sem conta 15 min não acha; com conta 60 min acha', async () => {
  const depois = new Date('2026-12-10T15:05:00Z') // 19 min depois do evento
  assertEquals((await compraPorTransacao(reassinatura, '2000001111', 15, depois)).confirmado, false)
  assertEquals((await compraPorTransacao(reassinatura, '2000001111', 60, depois)).confirmado, true)
})

Deno.test('assinatura expirada ou reembolsada: não confirma', async () => {
  const expirada = banco(
    [{ tx: '2000001111', otid: '2000000001', tipo: 'renewal', recebido: '2026-12-10T14:45:40Z' }],
    [{ otid: '2000000001', produto: 'p', ambiente: 'SANDBOX', status: 'ativa', expira_em: '2026-12-10T14:47:00Z' }],
  )
  assertEquals((await compraPorTransacao(expirada, '2000001111', 15, AGORA)).confirmado, false)
  const reembolsada = banco(
    [{ tx: '2000001111', otid: '2000000001', tipo: 'renewal', recebido: '2026-12-10T14:45:40Z' }],
    [{ otid: '2000000001', produto: 'p', ambiente: 'SANDBOX', status: 'reembolsada', expira_em: '2026-12-11T14:45:33Z' }],
  )
  assertEquals((await compraPorTransacao(reembolsada, '2000001111', 15, AGORA)).confirmado, false)
})

Deno.test('evento que não é de compra (cancelamento) não vale', async () => {
  const cancel = banco(
    [{ tx: '2000001111', otid: '2000000001', tipo: 'cancellation', recebido: '2026-12-10T14:45:40Z' }],
    [{ otid: '2000000001', produto: 'p', ambiente: 'SANDBOX', status: 'cancelada', expira_em: '2026-12-11T14:45:33Z' }],
  )
  assertEquals((await compraPorTransacao(cancel, '2000001111', 15, AGORA)).confirmado, false)
})

Deno.test('transação inválida (não numérica) nem consulta', async () => {
  let consultou = false
  const db: ConsultasTransacao = { eventoDaTransacao: () => { consultou = true; return Promise.resolve(null) }, assinatura: () => Promise.resolve(null) }
  assertEquals((await compraPorTransacao(db, "1' or '1'='1", 15, AGORA)).confirmado, false)
  assertEquals(consultou, false)
})
