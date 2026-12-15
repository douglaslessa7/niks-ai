// Tabela de ingredientes no scan de produto (nov/2026).
// 1) Haiku identifica marca/nome na foto (em paralelo com o contexto).
// 2) O código procura a lista na tabela `produtos_ingredientes` (só status 'ok').
// 3) A lista vai para a IA DEPOIS da marca de cache (textoExtra), com a origem.
// 4) Rótulo lido num scan → transcrição (Sonnet) gravada na tabela, em segundo plano.
// 5) Produto sem linha → busca na internet em segundo plano (Haiku + conferências do código),
//    só se `reservar_busca` liberar (busca ligada em ingredientes_config + teto do dia).
// Qualquer falha aqui só faz o scan seguir como antes (sem lista).
// 15/dez/2026: QUALQUER falha da Anthropic (crédito, chave, 429, 500/529, fora do ar, timeout,
// resposta vazia/cortada/ilegível) vai para a OpenAI, com o tipo da falha em `fallback_motivo`.
import Anthropic from 'npm:@anthropic-ai/sdk@0.131.0'
import { contasDisponiveis, marcarProblema, problemaDaConta } from '../_shared/anthropic-contas.ts'
import { motivoFalha, tipoFalhaAnthropic, tipoRespostaRuim } from '../_shared/anthropic-falha.ts'
import { chaveProduto, conferirLista, escolherLinha, origemLegivel, tipoDaFonte, type LinhaTabela } from '../_shared/ingredientes.ts'
import { buscarComReserva, chamarBuscaOpenAI, custoBusca, exigirJsonBusca, type RespostaBusca } from './busca_reserva.ts'
import { lerConfigModelo } from '../_shared/modelo-novo.ts'
import { identificarReserva, lerIdentOpenAI, MINI_IDENT } from './identificar_reserva.ts'
import { transcreverRotuloGpt } from './rotulo_reserva.ts'

// deno-lint-ignore no-explicit-any
type Supabase = any
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
type Imagem = { base64: string; mimeType: string }

const HAIKU = 'claude-haiku-5-5'
const SONNET = 'claude-sonnet-5-5'
const PRECO: Record<string, { i: number; o: number; r: number; w: number }> = {
  [HAIKU]: { i: 0.10, o: 0.50, r: 0.01, w: 0.125 },
  [SONNET]: { i: 2, o: 10, r: 0.10, w: 2.5 },
}
// Reserva da identificação do lote (01/dez/2026). Preço por milhão, o mesmo de _shared/ia-custos.ts
// (esta pasta não leva aquele arquivo em todas as funções que usam este módulo).
const GPT = 'gpt-5.4-mini'
const PRECO_GPT = { i: 0.75, o: 4.5 }
const POR_BUSCA = 0.01
const TEMPO_IDENTIFICAR_MS = 6000

export interface Identificacao { marca: string | null; nome: string | null; tem_lista: boolean; ms: number; modelo?: string }
export interface ListaAchada { linha: LinhaTabela; correspondencia: 'exata' | 'provavel'; chave: string }

const IDENT = `Você identifica produtos de skincare pela foto. Leia a marca e o nome do produto como estão na embalagem (sem tamanho/volume). Diga também se alguma foto mostra a lista de ingredientes (INCI/composição) completa e legível. Responda só no formato pedido.`
const SCHEMA_IDENT = {
  type: 'object', additionalProperties: false, required: ['marca', 'nome', 'tem_lista_ingredientes'],
  properties: { marca: { type: ['string', 'null'] }, nome: { type: ['string', 'null'] }, tem_lista_ingredientes: { type: 'boolean' } },
}
const TRANSC = `Você transcreve a lista de ingredientes (INCI / composição) impressa na embalagem da foto.
Regras: copie exatamente, na ordem, um ingrediente por item; não corrija, não traduza, não complete. Palavra ilegível → "?". Se a foto não mostra uma lista de ingredientes legível (só a frente, só o modo de uso, lista cortada pela metade), inci = null.
Concentrações só se estiverem impressas (ex.: "Niacinamide 10%"). Leia também marca e nome como estão na embalagem (sem tamanho).`
const SCHEMA_TRANSC = {
  type: 'object', additionalProperties: false, required: ['marca', 'nome', 'inci', 'concentracoes', 'lista_completa'],
  properties: {
    marca: { type: ['string', 'null'] }, nome: { type: ['string', 'null'] },
    inci: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
    concentracoes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ingrediente', 'valor'], properties: { ingrediente: { type: 'string' }, valor: { type: 'string' } } } },
    lista_completa: { type: 'boolean' },
  },
}
export const BUSCA = `Você encontra a lista COMPLETA de ingredientes (INCI) de um produto de skincare vendido no Brasil.
- Faça 1 busca. Depois LEIA (web_fetch) a página mais confiável dos resultados e copie a lista de lá; os trechos da busca não bastam. Leia no máximo 2 páginas.
- Ordem de preferência: site oficial da marca no Brasil; site oficial global; bases de INCI (incidecoder.com, skinsort.com, cosdna.com). Loja só se não houver outra.
- Só aceite a lista do MESMO produto: mesmo nome, mesma variação (FPS, cor, %). Produto parecido ou outro da linha → encontrado = false.
- Copie os nomes INCI como estão na página (em inglês/latim), na ordem, sem traduzir, inventar ou completar. Lista parcial → encontrado = false.
- "fonte_url": copie EXATAMENTE a URL da página que você leu com web_fetch.
- "nome_na_fonte": o nome do produto como aparece na página.
- "pais_versao": de que país é a fórmula da página ("Brasil", "EUA", "Coreia", ... ou "não indicado").
- Se a página mostra mais de uma fórmula, use a mais recente e diga qual em "observacao".
Ao terminar, responda SÓ com um JSON, sem texto antes ou depois:
{"encontrado": true|false, "inci": ["..."], "concentracoes": [{"ingrediente": "...", "valor": "..."}], "fonte_url": "...", "fonte_tipo": "site_oficial"|"base_inci"|"loja", "nome_na_fonte": "...", "pais_versao": "...", "observacao": "..."}`

const custo = (modelo: string, us: any) => {
  const p = PRECO[modelo]
  return ((us?.input_tokens ?? 0) * p.i + (us?.output_tokens ?? 0) * p.o + (us?.cache_read_input_tokens ?? 0) * p.r + (us?.cache_creation_input_tokens ?? 0) * p.w) / 1e6
    + (us?.server_tool_use?.web_search_requests ?? 0) * POR_BUSCA
}

type Cliente = { client: Anthropic; conta: number }

/**
 * Roda `fazer` com a conta da Anthropic da vez (01/dez/2026). Antes usava só a 1ª conta da fila:
 * se ela respondesse "sem crédito", a chamada falhava sem marcar a conta nem tentar a próxima.
 * Agora, erro de crédito ou de chave → marca a conta (`marcarProblema`, como o roteador do scan) e
 * tenta a próxima. Outro erro sobe como antes. `ok: false` = nenhuma conta atendeu (sem conta
 * disponível, ou todas sem crédito/chave); `motivo` vai para `ia_custos.fallback_motivo` da reserva.
 */
async function comConta<T>(supabase: Supabase, fazer: (c: Cliente) => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false; motivo: string }> {
  const { contas, motivo } = await contasDisponiveis(supabase)
  let ultimo = `sem_conta_anthropic${motivo ? `: ${motivo}` : ''}`
  for (const conta of contas) {
    try {
      return { ok: true, valor: await fazer({ client: new Anthropic({ apiKey: conta.apiKey, maxRetries: 0 }), conta: conta.id }) }
    } catch (e) {
      const problema = problemaDaConta(e)
      if (!problema) throw e
      const status = (e as { status?: number })?.status
      await marcarProblema(supabase, conta.id, problema, `${status ?? ''} ${(e as Error)?.message ?? e}`.trim())
      console.warn('ingredientes: conta da Anthropic fora da fila —', conta.id, problema)
      ultimo = `${problema}_conta_${conta.id}`
    }
  }
  return { ok: false, motivo: ultimo }
}

async function registrar(supabase: Supabase, funcao: string, userId: string, modelo: string, us: any, ms: number, conta: number) {
  try {
    await supabase.from('ia_custos').insert({
      funcao, user_id: userId, provedor: 'anthropic', modelo, esforco: 'low',
      input_tokens: us?.input_tokens ?? 0, cache_write_tokens: us?.cache_creation_input_tokens ?? 0, cache_read_tokens: us?.cache_read_input_tokens ?? 0,
      output_tokens: us?.output_tokens ?? 0, custo_usd: Number(custo(modelo, us).toFixed(6)), duracao_ms: ms, anthropic_conta: conta,
    })
  } catch (e) { console.error('ingredientes: custo', e) }
}

const imgBloco = (img: Imagem) => ({ type: 'image', source: { type: 'base64', media_type: img.mimeType || 'image/jpeg', data: img.base64 } })
const textoDe = (msg: any) => (msg?.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')
const jsonDe = (t: string) => { try { return JSON.parse(t) } catch { const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null } catch { return null } } }

/**
 * 1) Haiku identifica o produto (≈ 2–3 s). Falha ou demora → null (scan segue sem lista).
 * `reserva` (09/dez/2026, só o scan): Haiku sem resposta → gpt-6-luna para quem cai no percentual
 * da linha `reserva` de `ia_modelos_config`, com o gpt-5.4-mini de reserva do luna. Fora do
 * percentual, como antes (null). A identificação é a chave da nota estável e da lista de ingredientes.
 */
export async function identificar(
  supabase: Supabase, userId: string, imagens: Imagem[], funcaoCusto: string, reserva?: string,
): Promise<Identificacao | null> {
  const doHaiku = await identificarHaiku(supabase, userId, imagens, funcaoCusto)
  if (doHaiku.ident) return { ...doHaiku.ident, modelo: HAIKU }
  if (!reserva) return null
  return identificarReserva(await lerConfigModelo(reserva), `u:${userId}`, (modelo, signal, motivo) =>
    identificarOpenAI(supabase, userId, imagens, funcaoCusto, modelo, signal, [doHaiku.motivo, motivo].filter(Boolean).join(' | ') || null))
}

async function identificarHaiku(supabase: Supabase, userId: string, imagens: Imagem[], funcaoCusto: string): Promise<{ ident: Identificacao | null; motivo: string | null }> {
  const t0 = Date.now()
  try {
    const r = await comConta(supabase, async (c) => ({
      c,
      msg: await c.client.messages.create({
        model: HAIKU, max_tokens: 400, thinking: { type: 'disabled' },
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_IDENT } },
        system: IDENT, messages: [{ role: 'user', content: [...imagens.slice(0, 2).map(imgBloco), { type: 'text', text: 'Identifique o produto.' }] }],
      } as any, { timeout: TEMPO_IDENTIFICAR_MS }) as any,
    }))
    if (!r.ok) return { ident: null, motivo: `haiku: ${r.motivo ?? 'sem conta'}` }
    const { c, msg } = r.valor
    const ms = Date.now() - t0
    EdgeRuntime.waitUntil(registrar(supabase, funcaoCusto, userId, HAIKU, msg.usage, ms, c.conta))
    const texto = textoDe(msg)
    const s = msg.stop_reason === 'max_tokens' ? null : jsonDe(texto)
    if (!s) return { ident: null, motivo: motivoFalha('haiku', tipoRespostaRuim(texto, msg.stop_reason)) }
    return { ident: { marca: s.marca ?? null, nome: s.nome ?? null, tem_lista: !!s.tem_lista_ingredientes, ms }, motivo: null }
  } catch (e) {
    console.error('ingredientes: identificar', (e as Error)?.message ?? e)
    return { ident: null, motivo: motivoFalha('haiku', tipoFalhaAnthropic(e), String((e as Error)?.message ?? e)) }
  }
}

// ── Reserva da identificação do scan (09/dez/2026): gpt-6-luna → gpt-5.4-mini ─────────────
// Preço por milhão (o mesmo de _shared/ia-custos.ts; esta pasta não leva aquele arquivo em todas
// as funções que usam este módulo).
const PRECO_OPENAI_IDENT: Record<string, { i: number; o: number }> = {
  'gpt-5.4-mini': { i: 0.75, o: 4.5 },
  'gpt-6-luna': { i: 0.10, o: 0.50 },
}
const IDENT_JSON = `${IDENT} Responda em JSON: {"marca": string|null, "nome": string|null, "tem_lista_ingredientes": boolean}.`


async function identificarOpenAI(
  supabase: Supabase, userId: string, imagens: Imagem[], funcaoCusto: string, modelo: string, signal: AbortSignal, motivo: string | null,
): Promise<Identificacao> {
  const t0 = Date.now()
  let uso: any = null
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY') ?? ''}` },
      body: JSON.stringify({
        model: modelo,
        max_completion_tokens: 1000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: IDENT_JSON },
          { role: 'user', content: [
            ...imagens.slice(0, 2).map((img) => ({ type: 'image_url', image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}` } })),
            { type: 'text', text: 'Identifique o produto.' },
          ] },
        ],
      }),
      signal,
    })
    const data = await res.json().catch(() => null)
    uso = data?.usage ?? null
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data?.error ?? data).slice(0, 200)}`)
    return { ...lerIdentOpenAI(data?.choices?.[0]?.message?.content ?? '', Date.now() - t0), modelo }
  } finally {
    // Sem await: o custo nunca atrasa o scan (CLAUDE.md, regra 10).
    EdgeRuntime.waitUntil(registrarOpenAI(supabase, funcaoCusto, userId, modelo, uso, Date.now() - t0, motivo))
  }
}

async function registrarOpenAI(supabase: Supabase, funcao: string, userId: string, modelo: string, us: any, ms: number, motivo: string | null) {
  try {
    const p = PRECO_OPENAI_IDENT[modelo] ?? PRECO_OPENAI_IDENT[MINI_IDENT]
    const input = us?.prompt_tokens ?? 0
    const output = us?.completion_tokens ?? 0
    await supabase.from('ia_custos').insert({
      funcao, user_id: userId, provedor: 'openai', modelo, esforco: null,
      input_tokens: input, cache_write_tokens: 0, cache_read_tokens: 0, output_tokens: output,
      custo_usd: Number(((input * p.i + output * p.o) / 1e6).toFixed(6)), duracao_ms: ms,
      fallback_motivo: motivo, uso_estimado: us == null,
    })
  } catch (e) { console.error('ingredientes: custo (openai)', e) }
}

/** 2) Procura a lista na tabela (só status 'ok'), pela chave ou pelo nome mais parecido da mesma marca. */
export async function procurarNaTabela(supabase: Supabase, marca: string | null, nome: string | null): Promise<{ achada: ListaAchada | null; temLinha: boolean; chave: string; marca_norm: string; nome_norm: string }> {
  const k = chaveProduto(marca, nome)
  if (!marca || !nome || !k.marca_norm || !k.nome_norm) return { achada: null, temLinha: true, ...k }
  const { data, error } = await supabase.from('produtos_ingredientes')
    .select('chave, marca, nome, nome_norm, nomes_alternativos, inci, fonte, fonte_url, confianca, status, versao_na_fonte, buscado_em, nome_na_fonte:conferencias->>nome_na_fonte')
    .eq('marca_norm', k.marca_norm).limit(400)
  if (error) { console.error('ingredientes: tabela', error.message); return { achada: null, temLinha: true, ...k } }
  const linhas = (data ?? []) as LinhaTabela[]
  // Linha "buscando" liberada (busca sem IA) ou parada há mais de 1 h volta para a fila (09/dez/2026).
  const parada = (l: any) => l.status === 'buscando' && (!l.buscado_em || Date.parse(l.buscado_em) < Date.now() - 3_600_000)
  const temLinha = linhas.some((l) => l.chave === k.chave && !parada(l))
  const ok = linhas.filter((l) => l.status === 'ok' && Array.isArray(l.inci) && l.inci.length >= 5)
  const e = escolherLinha(nome, ok, k.chave)
  return { achada: e ? { ...e, chave: k.chave } : null, temLinha, ...k }
}

/** 3) Bloco que vai depois da marca de cache. */
export function blocoDaLista(a: ListaAchada): string {
  const l = a.linha
  const rotulo = l.fonte === 'rotulo'
  return `\n\n<IngredientesConhecidos produto="${l.marca} — ${l.nome}" correspondencia="${a.correspondencia}">\n${(l.inci ?? []).join(', ')}\n</IngredientesConhecidos>\n` +
    `Regras desta lista (guardada pelo NIKS, não lida nesta foto):\n` +
    `- Use-a só se a foto for desse MESMO produto (mesmo nome e variação: FPS, %, cor). Outro produto ou outra variação → ignore a lista e analise como se ela não existisse.\n` +
    `- Inclua no MESMO objeto JSON da resposta (no nível de cima, junto de "status") a chave "lista_conhecida_confere": true se usou a lista, false se ignorou. Nunca escreva um segundo objeto JSON nem texto depois do JSON.\n` +
    `- Se a foto também mostra a lista de ingredientes legível, vale a da foto.\n` +
    `- Não diga em nenhum texto (nota, explicação, avisos) de onde veio essa lista (site, base, rótulo de outro scan): o app acrescenta a origem numa linha própria.\n` +
    (rotulo
      ? `- Esta lista veio de um rótulo lido: pode tratá-la como lista lida (confianca "alta").\n`
      : `- Esta lista veio da internet: confianca continua "media". Analise pelos ingredientes dela (não pela formulação de memória), sem cravar concentração que ela não informe.\n`)
}

// Inglês (etapa 3): a mesma origem do `origemLegivel` (_shared/ingredientes.ts), traduzida.
function origemLegivelEn(l: Pick<LinhaTabela, 'fonte' | 'fonte_url'>): string {
  const pt = origemLegivel(l)
  if (l.fonte === 'rotulo') return 'label read in another scan of this product'
  if (l.fonte === 'site_oficial') return pt.replace(/^site da marca/, 'brand website')
  if (l.fonte === 'base_inci') return pt.replace(/^base de INCI/, 'INCI database')
  return pt === 'internet' ? 'the web' : pt
}

/** Depois da IA: confiança coerente com a origem da lista, origem para o app (1.63) e para a nota. */
export function aplicarOrigem(result: any, a: ListaAchada | null, ident: Identificacao | null, idioma: 'pt' | 'en' = 'pt'): string[] {
  const mud: string[] = []
  if (!result || typeof result !== 'object') return mud
  const usou = !!a && result.lista_conhecida_confere === true
  delete result.lista_conhecida_confere
  if (!usou || !a) return mud
  const l = a.linha
  const origemTexto = idioma === 'en' ? origemLegivelEn(l) : origemLegivel(l)
  result.ingredientes_fonte = { tipo: l.fonte, origem: origemTexto, url: l.fonte_url, confianca: l.confianca, correspondencia: a.correspondencia }
  if (l.fonte !== 'rotulo' && !ident?.tem_lista && result.confianca === 'alta') {
    result.confianca = 'media'; mud.push('confianca alta→media (lista da internet)')
  }
  if (result.confianca === 'media') {
    const linha = idioma === 'en' ? `Ingredient list: ${origemTexto}.` : `Lista de ingredientes: ${origemLegivel(l)}.`
    if (!String(result.nota ?? '').includes(linha)) result.nota = result.nota ? `${result.nota}\n\n${linha}` : linha
  }
  return mud
}

type Transcricao = { marca: string | null; nome: string | null; inci: string[]; concentracoes: any[] }

/**
 * 4) Transcreve o rótulo da foto (Sonnet). Devolve a linha a gravar, ou null (lista incompleta ou
 * ilegível NA FOTO). 15/dez/2026: Sonnet falhou de qualquer jeito → o mesmo pedido no gpt-5.4-mini.
 */
export async function transcreverRotulo(supabase: Supabase, userId: string, imagens: Imagem[], funcaoCusto: string): Promise<Transcricao | null> {
  const t0 = Date.now()
  let motivo: string
  try {
    const r = await comConta(supabase, async (c) => ({
      c,
      msg: await c.client.messages.create({
        model: SONNET, max_tokens: 4000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_TRANSC } },
        system: TRANSC, messages: [{ role: 'user', content: [...imagens.slice(0, 2).map(imgBloco), { type: 'text', text: 'Transcreva a lista de ingredientes.' }] }],
      } as any) as any,
    }))
    if (r.ok) {
      const { c, msg } = r.valor
      await registrar(supabase, funcaoCusto, userId, SONNET, msg.usage, Date.now() - t0, c.conta)
      const texto = textoDe(msg)
      const s = msg.stop_reason === 'max_tokens' ? null : jsonDe(texto)
      if (s) return lerTranscricao(s)
      motivo = motivoFalha('sonnet', tipoRespostaRuim(texto, msg.stop_reason))
    } else motivo = `sonnet: ${r.motivo}`
  } catch (e) {
    motivo = motivoFalha('sonnet', tipoFalhaAnthropic(e), String((e as Error)?.message ?? e))
  }
  console.warn('ingredientes: rótulo — Anthropic falhou, indo para o gpt-5.4-mini —', motivo)
  return transcreverRotuloGpt({ supabase, userId, imagens, funcaoCusto, motivo, sistema: TRANSC, schema: SCHEMA_TRANSC, ler: lerTranscricao })
}

function lerTranscricao(s: any): Transcricao | null {
  if (!s?.inci?.length || !s.lista_completa || s.inci.length < 5 || s.inci.some((i: string) => i.includes('?'))) return null
  return { marca: s.marca ?? null, nome: s.nome ?? null, inci: s.inci, concentracoes: s.concentracoes ?? [] }
}

/** 5) Busca na internet + conferências. Não grava: devolve o que gravaria. */
export async function buscarNaInternet(supabase: Supabase, userId: string, marca: string, nome: string, funcaoCusto: string) {
  const t0 = Date.now()
  let r: Awaited<ReturnType<typeof comConta<{ c: Cliente; msg: any }>>>
  try {
    r = await comConta(supabase, async (c) => ({
    c,
    msg: await c.client.messages.create({
      model: HAIKU, max_tokens: 6000, output_config: { effort: 'low' },
      tools: [
        { type: 'web_search_20250305', name: 'web_search', max_uses: 1 },
        { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 2 },
      ],
      system: BUSCA, messages: [{ role: 'user', content: `Produto: ${marca} — ${nome}` }],
    } as any) as any,
    }))
  } catch (e) {
    // 15/dez/2026: 429, 500/529, fora do ar, timeout… também vão para a reserva (antes: erro, sem lista).
    const motivo = motivoFalha('haiku', tipoFalhaAnthropic(e), String((e as Error)?.message ?? e))
    console.warn('ingredientes: busca — Anthropic falhou, indo para a reserva —', motivo)
    return buscarPelaReserva(supabase, userId, marca, nome, funcaoCusto, motivo)
  }
  if (!r.ok) return buscarPelaReserva(supabase, userId, marca, nome, funcaoCusto, `haiku: ${r.motivo}`)
  const { c, msg } = r.valor
  await registrar(supabase, funcaoCusto, userId, HAIKU, msg.usage, Date.now() - t0, c.conta)
  const texto = textoDe(msg)
  const s = msg.stop_reason === 'max_tokens' ? null : jsonDe(texto)
  if (!s) {
    // Resposta vazia, cortada ou fora do formato → reserva (antes: "não encontrado").
    const motivo = motivoFalha('haiku', tipoRespostaRuim(texto, msg.stop_reason))
    console.warn('ingredientes: busca — resposta da Anthropic inutilizável, indo para a reserva —', motivo)
    return buscarPelaReserva(supabase, userId, marca, nome, funcaoCusto, motivo)
  }
  const urlsLidas = (msg.content ?? []).filter((b: any) => b.type === 'web_fetch_tool_result' && b.content?.type === 'web_fetch_result').map((b: any) => b.content.url)
  return resultadoDaBusca(marca, nome, s, urlsLidas, t0)
}

/** Resposta da busca (Haiku ou reserva) → o que vai para a tabela, com a conferência do código. */
export function resultadoDaBusca(marca: string, nome: string, s: any, urlsLidas: string[], t0: number) {
  if (!s?.encontrado || !Array.isArray(s.inci) || !s.inci.length) return { inci: null, fonte: null, fonte_url: null, passou: false, conferencias: { observacao: s?.observacao ?? null }, ms: Date.now() - t0 }
  const { passou, conferencias } = conferirLista({ marca, nome, ...s }, urlsLidas, [])
  return {
    inci: s.inci as string[], fonte: tipoDaFonte(s.fonte_url, marca), fonte_url: s.fonte_url ?? null, versao: s.pais_versao ?? null,
    concentracoes: s.concentracoes ?? [], passou, conferencias: { ...conferencias, passou, nome_na_fonte: s.nome_na_fonte ?? null, observacao: s.observacao ?? null },
    ms: Date.now() - t0,
  }
}

/**
 * Reserva da busca (09/dez/2026): luna → mini com a busca web da OpenAI, pela linha `ingredientes-busca`
 * de `ia_modelos_config` e dentro do teto em dólar do dia (`reserva_busca_liberada`).
 * 'sem_ia' = nenhuma IA chamada (fora do percentual, teto, sem chave): a reserva do dia é devolvida.
 * null = a IA foi chamada e falhou: conta no teto e a linha volta para a fila em 1 h.
 */
async function buscarPelaReserva(supabase: Supabase, userId: string, marca: string, nome: string, funcaoCusto: string, motivoHaiku: string) {
  const chaveApi = Deno.env.get('OPENAI_API_KEY')
  const cfg = await lerConfigModelo('ingredientes-busca')
  if (!cfg || !chaveApi) return 'sem_ia' as const
  const { data: liberada, error } = await supabase.rpc('reserva_busca_liberada')
  if (error || liberada !== true) return 'sem_ia' as const
  const t0 = Date.now()
  try {
    const v = await buscarComReserva(cfg, `p:${chaveProduto(marca, nome).chave}`, async (modelo, signal, motivo) => {
      let resp: RespostaBusca | null = null
      try {
        resp = await chamarBuscaOpenAI(modelo, BUSCA, `Produto: ${marca} — ${nome}`, signal, chaveApi)
        return { r: resp, s: exigirJsonBusca(resp) }
      } catch (e) {
        resp = resp ?? (e as { resposta?: RespostaBusca })?.resposta ?? null
        throw e
      } finally {
        // Sem await: o custo nunca atrasa (CLAUDE.md, regra 10).
        EdgeRuntime.waitUntil(registrarBusca(supabase, funcaoCusto, userId, modelo, resp, Date.now() - t0, [motivoHaiku, motivo].filter(Boolean).join(' | ') || null))
      }
    })
    if (!v) return 'sem_ia' as const
    const res = resultadoDaBusca(marca, nome, v.s, v.r.urls, t0)
    return { ...res, conferencias: { ...res.conferencias, busca_modelo: v.r.modelo } }
  } catch (e) {
    console.error('ingredientes: busca (reserva)', (e as Error)?.message ?? e)
    return null
  }
}

async function registrarBusca(supabase: Supabase, funcao: string, userId: string, modelo: string, r: RespostaBusca | null, ms: number, motivo: string | null) {
  try {
    await supabase.from('ia_custos').insert({
      funcao, user_id: userId, provedor: 'openai', modelo, esforco: null,
      input_tokens: r?.uso?.input ?? 0, cache_write_tokens: 0, cache_read_tokens: 0, output_tokens: r?.uso?.output ?? 0,
      custo_usd: Number(custoBusca(modelo, r?.uso ?? null, r?.chamadas ?? 0).toFixed(6)), duracao_ms: ms,
      fallback_motivo: motivo, uso_estimado: r?.uso == null,
    })
  } catch (e) { console.error('ingredientes: custo (busca reserva)', e) }
}

/** Grava na tabela (service role). Linha da busca que não passou fica 'revisar'. */
export async function gravar(supabase: Supabase, marca: string, nome: string, l: { inci: string[] | null; fonte: string | null; fonte_url?: string | null; fonte_scan?: string | null; confianca: string | null; concentracoes?: any[]; versao?: string | null; conferencias?: any; revisar?: boolean }) {
  const k = chaveProduto(marca, nome)
  const { data, error } = await supabase.rpc('gravar_ingredientes', {
    p_chave: k.chave, p_marca: marca, p_nome: nome, p_marca_norm: k.marca_norm, p_nome_norm: k.nome_norm,
    p_inci: l.inci, p_fonte: l.fonte, p_fonte_url: l.fonte_url ?? null, p_fonte_scan: l.fonte_scan ?? null,
    p_confianca: l.confianca, p_concentracoes: l.concentracoes ?? [], p_versao: l.versao ?? null, p_conferencias: l.conferencias ?? {},
  })
  if (error) { console.error('ingredientes: gravar', error.message); return null }
  if (l.revisar && ['criada', 'preenchida', 'atualizada'].includes(data)) await supabase.from('produtos_ingredientes').update({ status: 'revisar' }).eq('chave', k.chave)
  return data as string
}

/** Busca em segundo plano no 1º scan de um produto sem linha (só se reservar_busca liberar). */
export async function buscarEmSegundoPlano(supabase: Supabase, userId: string, marca: string, nome: string, funcaoCusto: string) {
  const k = chaveProduto(marca, nome)
  const { data: pode, error } = await supabase.rpc('reservar_busca', { p_chave: k.chave, p_marca: marca, p_nome: nome, p_marca_norm: k.marca_norm, p_nome_norm: k.nome_norm })
  if (error || !pode) return { reservou: false }
  const r = await buscarNaInternet(supabase, userId, marca, nome, funcaoCusto)
  if (r === 'sem_ia') {
    await supabase.rpc('liberar_busca', { p_chave: k.chave })
    return { reservou: true, gravou: null }
  }
  if (!r) return { reservou: true, gravou: null }
  const gravou = await gravar(supabase, marca, nome, { ...r, confianca: r.inci ? 'media' : null, revisar: !r.passou })
  return { reservou: true, gravou }
}

// ── Montar minha rotina (lote, motor v2 — 19/nov/2026) ──────────────────────────────
// Mesma identificação do scan (Haiku, só a FRENTE), com a categoria numa lista fechada e o
// que estiver IMPRESSO na frente (FPS, porcentagens). A decisão é do código (_shared/motor/casa.ts).
const IDENT_ROTINA = `Você identifica um produto de skincare pela foto da FRENTE da embalagem.
- marca e nome: como estão escritos na embalagem (sem tamanho/volume). Se não dá para ler a marca OU o nome com segurança, devolva null nos dois.
- categoria: escolha UMA da lista. "limpeza" = gel, espuma, sabonete ou SOLUÇÃO de limpeza (se a embalagem diz "limpeza", é limpeza); "limpeza_oleosa" = óleo ou bálsamo de limpeza; "micelar" = água micelar ou demaquilante líquido; "hidratante" = hidratante, gel-creme e creme reparador/cicatrizante (ex.: Cicaplast, Cicabio, Bepantol); "oclusivo" = pomada/bálsamo reparador espesso; "tratamento" = secativo, gel antiacne ou tratamento com ácido; "outro" = não é de rosto ou não dá para saber.
- fps: só se estiver impresso (ex.: "FPS 50" → 50); senão null.
- concentracoes: só as porcentagens IMPRESSAS na frente (ex.: "Niacinamida 10%"); nunca de memória.
- corpo: true se o produto é para o corpo (não para o rosto).`
const SCHEMA_IDENT_ROTINA = {
  type: 'object', additionalProperties: false, required: ['marca', 'nome', 'categoria', 'fps', 'concentracoes', 'corpo'],
  properties: {
    marca: { type: ['string', 'null'] }, nome: { type: ['string', 'null'] },
    categoria: { type: 'string', enum: ['limpeza', 'limpeza_oleosa', 'micelar', 'tonico', 'serum', 'esfoliante', 'tratamento', 'olhos', 'hidratante', 'oclusivo', 'protetor', 'mascara', 'outro'] },
    fps: { type: ['number', 'null'] },
    concentracoes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ingrediente', 'valor'], properties: { ingrediente: { type: 'string' }, valor: { type: 'string' } } } },
    corpo: { type: 'boolean' },
  },
}
export interface IdentificacaoRotina { marca: string; nome: string; categoria: string; fps: number | null; concentracoes: { ingrediente: string; valor: string }[]; corpo: boolean }

/** Identifica UM produto do lote. null = não identificado (ou falha da IA). */
export async function identificarParaRotina(supabase: Supabase, userId: string, imagem: Imagem, funcaoCusto: string): Promise<IdentificacaoRotina | null> {
  const t0 = Date.now()
  let motivo: string
  try {
    const r = await comConta(supabase, async (c) => ({
      c,
      msg: await c.client.messages.create({
        model: HAIKU, max_tokens: 600, thinking: { type: 'disabled' },
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_IDENT_ROTINA } },
        system: IDENT_ROTINA, messages: [{ role: 'user', content: [imgBloco(imagem), { type: 'text', text: 'Identifique o produto.' }] }],
      } as any, { timeout: 20000 }) as any,
    }))
    // Nenhuma conta da Anthropic atendeu (sem conta, ou todas sem crédito/chave) → gpt-5.4-mini.
    if (!r.ok) return await identificarParaRotinaGpt(supabase, userId, imagem, funcaoCusto, r.motivo)
    const { c, msg } = r.valor
    await registrar(supabase, funcaoCusto, userId, HAIKU, msg.usage, Date.now() - t0, c.conta)
    const texto = textoDe(msg)
    const s = msg.stop_reason === 'max_tokens' ? null : jsonDe(texto)
    // JSON lido com marca/nome null = o Haiku não conseguiu ler a embalagem: resposta válida, fica null.
    if (s) return lerIdentRotina(s)
    motivo = motivoFalha('haiku', tipoRespostaRuim(texto, msg.stop_reason))
  } catch (e) {
    // 15/dez/2026: 429, 500/529, fora do ar, timeout… também vão para o gpt (antes: null).
    motivo = motivoFalha('haiku', tipoFalhaAnthropic(e), String((e as Error)?.message ?? e))
  }
  console.warn('ingredientes: identificar (rotina) — Anthropic falhou, indo para o gpt-5.4-mini —', motivo)
  return identificarParaRotinaGpt(supabase, userId, imagem, funcaoCusto, motivo)
}

function lerIdentRotina(s: any): IdentificacaoRotina | null {
  if (!s?.marca || !s?.nome) return null
  return {
    marca: String(s.marca), nome: String(s.nome), categoria: String(s.categoria ?? 'outro'),
    fps: typeof s.fps === 'number' ? s.fps : null,
    concentracoes: Array.isArray(s.concentracoes) ? s.concentracoes : [],
    corpo: s.corpo === true,
  }
}

/**
 * Reserva da identificação do lote (01/dez/2026): o MESMO pedido (IDENT_ROTINA + schema) no
 * gpt-5.4-mini, com saída em JSON estrito. Entra só quando nenhuma conta da Anthropic atende.
 * Custo em `ia_custos` como `openai`, com o motivo em `fallback_motivo`. Falha → null (como antes).
 */
export async function identificarParaRotinaGpt(supabase: Supabase, userId: string, imagem: Imagem, funcaoCusto: string, motivo: string | null): Promise<IdentificacaoRotina | null> {
  const t0 = Date.now()
  const apiKey = Deno.env.get('OPENAI_API_KEY') ?? ''
  if (!apiKey) { console.error('ingredientes: identificar (rotina, gpt) — sem OPENAI_API_KEY'); return null }
  let data: any = null
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: GPT,
        max_completion_tokens: 2000,
        reasoning_effort: 'low',
        response_format: { type: 'json_schema', json_schema: { name: 'identificacao_produto', strict: true, schema: SCHEMA_IDENT_ROTINA } },
        messages: [
          { role: 'system', content: IDENT_ROTINA },
          { role: 'user', content: [
            { type: 'image_url', image_url: { url: `data:${imagem.mimeType || 'image/jpeg'};base64,${imagem.base64}` } },
            { type: 'text', text: 'Identifique o produto.' },
          ] },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    })
    data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data?.error ?? data).slice(0, 300)}`)
    return lerIdentRotina(jsonDe(data?.choices?.[0]?.message?.content ?? ''))
  } catch (e) {
    console.error('ingredientes: identificar (rotina, gpt)', (e as Error)?.message ?? e)
    return null
  } finally {
    await registrarGpt(supabase, funcaoCusto, userId, data?.usage, Date.now() - t0, motivo)
  }
}

async function registrarGpt(supabase: Supabase, funcao: string, userId: string, us: any, ms: number, motivo: string | null) {
  try {
    const input = us?.prompt_tokens ?? 0
    const output = us?.completion_tokens ?? 0
    await supabase.from('ia_custos').insert({
      funcao, user_id: userId, provedor: 'openai', modelo: GPT, esforco: 'low',
      input_tokens: input, cache_write_tokens: 0, cache_read_tokens: 0, output_tokens: output,
      custo_usd: Number(((input * PRECO_GPT.i + output * PRECO_GPT.o) / 1e6).toFixed(6)),
      duracao_ms: ms, fallback_motivo: motivo,
    })
  } catch (e) { console.error('ingredientes: custo (gpt)', e) }
}

/** Concentrações guardadas na tabela para esta linha. */
export async function concentracoesDaLinha(supabase: Supabase, chave: string): Promise<{ ingrediente: string; valor: string }[]> {
  const { data } = await supabase.from('produtos_ingredientes').select('concentracoes').eq('chave', chave).maybeSingle()
  return Array.isArray(data?.concentracoes) ? data.concentracoes : []
}
