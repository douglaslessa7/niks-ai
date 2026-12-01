// ═══════════════════════════════════════════════════════════════════════════
// identificar-produto-casa (30/nov/2026) — pós-compra v2, câmera dos produtos de casa
// (`(scan)/pc-camera` → lib/produtosCasa.ts).
//
// Ela ainda NÃO tem conta (é antes do cadastro): o app chama com a anon key, como a
// `analise-rapida` (`verify_jwt = true` no config.toml — a anon key é um JWT válido). Trava
// contra abuso: limite por IP (`limitePorIp`, 20/h), teto da foto e resposta mínima.
//
// Entrada: { imageBase64, ja?: string[] } — `ja` = ids dos produtos que JÁ deram ponto neste
// aparelho (para o servidor também barrar o repetido).
// Saída: { status: 'ok', id, marca, nome, categoria, corpo }
//      | { status: 'repetido' | 'nao_skincare', marca, nome, categoria, corpo }
//      | { status: 'nao_reconhecido' }
// Só o `ok` grava uma linha em `pos_compra_produtos` (RLS sem policy; só o service role). O id
// volta para o app e é o que vale ponto no cadastro (`cartas` → `boas_vindas_com_produtos`).
//
// IA: o MESMO pedido do lote "Montar minha rotina" (Haiku 5.5, `identificarParaRotina`), custo
// em `ia_custos` com `funcao = 'produto-casa-identificar'` (sem conta → `parte = onboarding`).
// ═══════════════════════════════════════════════════════════════════════════
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { limitePorIp } from '../_shared/limiteIp.ts'
import { decidirIdentificacao, idsDoCorpo, PRODUTOS_CASA_MAX, VALIDADE_PRODUTO_CASA_MS } from '../_shared/produtosCasa.ts'
import { chaveProduto } from '../_shared/ingredientes.ts'
import { identificarParaRotina } from '../analisar-produto/ingredientes.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
// A foto do app tem 768 px (~60–120 KB em base64); isto só barra abuso.
const MAX_BASE64 = 1_500_000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'método' }, 405)

  const bloqueio = await limitePorIp(req, 'identificar-produto-casa')
  if (bloqueio) return bloqueio

  try {
    const body = await req.json().catch(() => ({}))
    const imageBase64 = body?.imageBase64
    if (typeof imageBase64 !== 'string' || !imageBase64) return json({ error: 'imageBase64 é obrigatório' }, 400)
    if (imageBase64.length > MAX_BASE64) return json({ error: 'foto grande demais' }, 413)
    const jaIds = idsDoCorpo(body?.ja, PRODUTOS_CASA_MAX) ?? []

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')

    // Os já aceitos neste aparelho (só os recentes e ainda sem dona — o resto não interessa).
    const jaPromise = jaIds.length
      ? supabase.from('pos_compra_produtos').select('marca, nome')
          .in('id', jaIds)
          .gte('criado_em', new Date(Date.now() - VALIDADE_PRODUTO_CASA_MS).toISOString())
      : Promise.resolve({ data: [], error: null })

    const t0 = Date.now()
    // deno-lint-ignore no-explicit-any
    const ident = await identificarParaRotina(supabase, null as any, { base64: imageBase64, mimeType: 'image/jpeg' }, 'produto-casa-identificar')
    const { data: ja, error: eJa } = await jaPromise
    if (eJa) console.error('[identificar-produto-casa] já aceitos:', eJa.message)

    const d = decidirIdentificacao(ident, ja ?? [])
    console.log(`[identificar-produto-casa] ${d.status} ms=${Date.now() - t0} ja=${jaIds.length}`)
    if (d.status !== 'ok') return json(d)

    const k = chaveProduto(d.marca, d.nome)
    const { data: linha, error } = await supabase.from('pos_compra_produtos')
      .insert({ marca: d.marca, nome: d.nome, marca_norm: k.marca_norm, nome_norm: k.nome_norm, categoria: d.categoria, corpo: d.corpo })
      .select('id')
      .single()
    if (error || !linha) {
      // Sem a linha, o produto não valeria no cadastro: melhor o app tratar como falha (tenta de novo).
      console.error('[identificar-produto-casa] não gravou:', error?.message)
      return json({ error: 'não gravou' }, 500)
    }
    return json({ ...d, id: linha.id })
  } catch (e) {
    console.error('[identificar-produto-casa]', (e as Error)?.message ?? e)
    return json({ error: 'erro' }, 500)
  }
})
