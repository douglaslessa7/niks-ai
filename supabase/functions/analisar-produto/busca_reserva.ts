// Reserva da busca da lista de ingredientes na internet (09/dez/2026): Haiku sem conta →
// gpt-6-luna (percentual da linha `ingredientes-busca` de `ia_modelos_config`) → gpt-5.4-mini.
// Usa a busca web da OpenAI (Responses API) com no máximo MAX_CHAMADAS buscas por pedido.
// O texto da busca (BUSCA) e a conferência (`conferirLista`) são os mesmos do Haiku: quem chama
// (ingredientes.ts) faz o resto. Parte sem rede testável em busca_reserva_test.ts.
import { comReserva, RespostaInvalida, sortear, type ConfigModelo } from '../_shared/modelo-novo.ts'

export const MINI_BUSCA = 'gpt-5.4-mini'
export const MAX_CHAMADAS = 2
const TEMPO_MINI_MS = 40_000
// Preço por milhão de tokens; as páginas lidas entram como tokens de entrada. Mais US$ 0,01 por
// chamada da busca web (página de preços da OpenAI, conferida em 09/dez/2026).
export const PRECO_BUSCA: Record<string, { i: number; o: number }> = {
  'gpt-5.4-mini': { i: 0.75, o: 4.5 },
  'gpt-6-luna': { i: 0.10, o: 0.50 },
}
export const POR_CHAMADA_WEB = 0.01

export interface RespostaBusca {
  modelo: string
  texto: string
  /** Páginas que a busca abriu ou citou (para a conferência de "URL lida"). */
  urls: string[]
  /** Buscas web que o pedido fez (itens web_search_call). */
  chamadas: number
  uso: { input: number; output: number } | null
  ms: number
}

/** Lê a resposta da Responses API: texto final, URLs vistas e quantas buscas houve. */
export function lerRespostaBusca(data: any): { texto: string; urls: string[]; chamadas: number } {
  const itens: any[] = Array.isArray(data?.output) ? data.output : []
  const urls = new Set<string>()
  let chamadas = 0
  let texto = ''
  for (const it of itens) {
    if (it?.type === 'web_search_call') {
      chamadas++
      const a = it.action ?? {}
      if (typeof a.url === 'string') urls.add(a.url)
      for (const s of Array.isArray(a.sources) ? a.sources : []) if (typeof s?.url === 'string') urls.add(s.url)
    } else if (it?.type === 'message') {
      for (const c of Array.isArray(it.content) ? it.content : []) {
        if (c?.type !== 'output_text') continue
        texto += String(c.text ?? '')
        for (const an of Array.isArray(c.annotations) ? c.annotations : []) if (an?.type === 'url_citation' && typeof an.url === 'string') urls.add(an.url)
      }
    }
  }
  if (!texto && typeof data?.output_text === 'string') texto = data.output_text
  return { texto, urls: [...urls], chamadas }
}

export function custoBusca(modelo: string, uso: { input: number; output: number } | null, chamadas: number): number {
  const p = PRECO_BUSCA[modelo] ?? PRECO_BUSCA[MINI_BUSCA]
  return ((uso?.input ?? 0) * p.i + (uso?.output ?? 0) * p.o) / 1e6 + chamadas * POR_CHAMADA_WEB
}

const jsonDe = (t: string) => { try { return JSON.parse(t) } catch { const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null } catch { return null } } }

/** A resposta precisa ser o JSON do texto da busca; fora disso, inválida (o luna cai no mini). */
export function exigirJsonBusca(r: RespostaBusca): any {
  const s = jsonDe(r.texto)
  if (!s || typeof s !== 'object' || typeof s.encontrado !== 'boolean') throw new RespostaInvalida(`sem JSON da busca: ${r.texto.slice(0, 120)}`)
  return s
}

/** Uma chamada à OpenAI com a busca web. Lança erro em HTTP não-200 (o custo é registrado por quem chama). */
export async function chamarBuscaOpenAI(modelo: string, sistema: string, pedido: string, signal: AbortSignal, chave: string): Promise<RespostaBusca> {
  const t0 = Date.now()
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
    body: JSON.stringify({
      model: modelo,
      instructions: sistema,
      input: pedido,
      tools: [{ type: 'web_search' }],
      max_tool_calls: MAX_CHAMADAS,
      include: ['web_search_call.action.sources'],
      max_output_tokens: 6000,
    }),
    signal,
  })
  const data = await res.json().catch(() => null)
  const uso = data?.usage ? { input: Number(data.usage.input_tokens ?? 0), output: Number(data.usage.output_tokens ?? 0) } : null
  const lida = lerRespostaBusca(data)
  const r: RespostaBusca = { modelo, ...lida, uso, ms: Date.now() - t0 }
  if (!res.ok) {
    const e = new Error(`HTTP ${res.status}: ${JSON.stringify(data?.error ?? data).slice(0, 200)}`) as Error & { resposta?: RespostaBusca }
    e.resposta = r
    throw e
  }
  return r
}

export type ChamarBusca = (modelo: string, signal: AbortSignal, motivo: string | null) => Promise<{ r: RespostaBusca; s: any }>

/** luna (se sorteado, com o tempo da tabela) → mini. Fora do percentual → null (nenhuma chamada). */
export async function buscarComReserva(cfg: ConfigModelo | null, chave: string, chamar: ChamarBusca): Promise<{ r: RespostaBusca; s: any } | null> {
  const novo = await sortear(cfg, chave)
  if (!novo) return null
  const d = await comReserva<{ r: RespostaBusca; s: any }>({
    novo,
    chamarNovo: (modelo, signal) => chamar(modelo, signal, null),
    chamarReserva: (motivo) => chamar(MINI_BUSCA, AbortSignal.timeout(TEMPO_MINI_MS), motivo),
  })
  return d.valor
}
