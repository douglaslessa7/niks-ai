import { geminiModel, USO_ZERO, type ChamadaFerramenta, type Uso } from './model.ts'
import { ClaudeModel, type ConfigClaude, type Consultas, type RegistroFerramenta } from './claude.ts'
import { custoUsd, MODELO_OPENAI } from '../_shared/ia-custos.ts'
import { contasDisponiveis, marcarProblema, problemaDaConta } from '../_shared/anthropic-contas.ts'

// Escolhe quem responde a mensagem do NIKS Chat (out/2026):
//   1. `chat_config.provedor = 'openai'`        → gpt-5.4-mini (chave de troca SEM deploy);
//   2. Claude pela conta da Anthropic da vez (_shared/anthropic-contas.ts: limite por ciclo,
//      crédito, chave); nenhuma conta disponível → gpt-5.4-mini;
//   3. erro de crédito ou de chave → a MESMA mensagem vai para a próxima conta; outro
//      erro/recusa antes do primeiro texto ou demora > espera_primeiro_texto_ms → gpt-5.4-mini,
//      sem a usuária perceber.
// Cada chamada vira uma linha em `ia_custos` (registrarCusto, chamado no waitUntil).

// Cliente sem schema tipado (como em protocol-actions.ts): as tabelas novas não existem nos tipos.
// deno-lint-ignore no-explicit-any
type Supabase = any

type ChatConfig = ConfigClaude & {
  provedor: 'anthropic' | 'openai'
  esperaPrimeiroTextoMs: number
}

const PADRAO: ChatConfig = {
  provedor: 'anthropic',
  modelo: 'claude-sonnet-5-5',
  esforco: 'low',
  cacheTtl: '5m',
  esperaPrimeiroTextoMs: 20000,
}

// Espera máxima pelo 1º texto quando o Claude já está consultando (cabe nos 90 s do app,
// com folga para um eventual fallback).
const ESPERA_COM_CONSULTA_MS = 45_000

// Leitura guardada por 60 s em cada instância da função: a troca de provedor vale em ≤ 1 min.
const CACHE_MS = 60_000
let configCache: { em: number; valor: ChatConfig } | null = null

async function lerConfig(supabase: Supabase): Promise<ChatConfig> {
  if (configCache && Date.now() - configCache.em < CACHE_MS) return configCache.valor
  let valor = PADRAO
  try {
    const { data, error } = await supabase.from('chat_config').select('*').eq('id', 1).maybeSingle()
    if (error) throw error
    if (data) {
      valor = {
        provedor: data.provedor === 'openai' ? 'openai' : 'anthropic',
        modelo: data.anthropic_modelo ?? PADRAO.modelo,
        esforco: data.esforco ?? PADRAO.esforco,
        cacheTtl: data.cache_ttl === '1h' ? '1h' : '5m',
        esperaPrimeiroTextoMs: Number(data.espera_primeiro_texto_ms ?? PADRAO.esperaPrimeiroTextoMs),
      }
    }
  } catch (e) {
    console.error('niks-chat/roteador: chat_config ilegível, usando o padrão', e)
  }
  configCache = { em: Date.now(), valor }
  return valor
}

type Chamada = {
  provedor: 'anthropic' | 'openai'
  modelo: string
  esforco: string | null
  conta: number | null // conta da Anthropic (null no gpt)
  uso: Promise<Uso>
  inicio: number
  primeiroTextoMs: number | null
  fim: Promise<number>
  motivo: string | null
  // Só no Claude: consultas feitas e idas ao modelo. O gpt (reserva) não consulta.
  registros?: Promise<RegistroFerramenta[]>
  rodadas?: Promise<number>
}

// Aviso quando nenhum modelo responde (texto aprovado pelo Felipe em 10/dez/2026).
export const AVISO_FALHA = 'Estou com instabilidade agora. Tenta de novo em alguns minutos?'
export const AVISO_FALHA_EN = "I'm having some trouble right now. Could you try again in a few minutes?"

// Instrução para o gpt continuar uma resposta do Claude que caiu no meio (15/dez/2026).
export function notaContinuacao(parcial: string, en?: boolean): string {
  return en
    ? `\n\n[Your previous reply was cut off by a technical failure. You already wrote this to the user:\n<<<\n${parcial}\n>>>\nContinue from the exact point where it stopped, without repeating anything already written and without mentioning the interruption. If it was already complete, write nothing.]`
    : `\n\n[Sua resposta anterior foi interrompida por uma falha técnica. Você já escreveu para a usuária exatamente isto:\n<<<\n${parcial}\n>>>\nContinue a partir do ponto exato em que parou, sem repetir nada do que já foi escrito e sem mencionar a interrupção. Se a resposta já estava completa, não escreva nada.]`
}

function respostaFixa(texto: string): { stream: ReadableStream<Uint8Array>; ferramentas: Promise<ChamadaFerramenta[]> } {
  const bytes = new TextEncoder().encode(texto)
  return {
    stream: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes); c.close() } }),
    ferramentas: Promise.resolve([]),
  }
}

export async function responder(args: {
  supabase: Supabase
  userId: string
  systemPrompt: string
  contextPack: string
  images?: Array<{ base64: string; mimeType: string }>
  tools: unknown[]
  // Consultas do agente (só o Claude usa; a reserva gpt-5.4-mini segue no modo de antes).
  consultas?: Consultas
  /** Idioma da resposta (só para o aviso de falha do gpt). */
  en?: boolean
}): Promise<{
  stream: ReadableStream<Uint8Array>
  ferramentas: Promise<ChamadaFerramenta[]>
  registrarCusto: () => Promise<void>
}> {
  const { supabase, userId, systemPrompt, contextPack, images, tools, consultas } = args
  const cfg = await lerConfig(supabase)
  const chamadas: Chamada[] = []

  let escolhido: { stream: ReadableStream<Uint8Array>; ferramentas: Promise<ChamadaFerramenta[]> } | null = null

  let motivo: string | null = null
  let contas: Awaited<ReturnType<typeof contasDisponiveis>>['contas'] = []
  if (cfg.provedor === 'openai') motivo = 'config_openai'
  else {
    const disp = await contasDisponiveis(supabase)
    contas = disp.contas
    if (contas.length === 0) motivo = `sem_conta_anthropic: ${disp.motivo ?? ''}`
  }

  for (const conta of contas) {
    const inicio = Date.now()
    // 15/dez/2026: falhou depois do 1º texto → o gpt-5.4-mini continua dali (linha própria em
    // ia_custos com `continuacao: <falha>`; a do Claude fica com `interrompida: <falha>`).
    let chamada: Chamada
    const continuar = async (parcial: string, falha: string) => {
      chamada.motivo = `interrompida: ${falha} → ${MODELO_OPENAI}`
      console.warn('niks-chat/roteador: Claude falhou no meio da resposta, gpt-5.4-mini continua —', falha)
      const inicioC = Date.now()
      const o = await geminiModel.stream(systemPrompt, contextPack + notaContinuacao(parcial, args.en), images, [])
      chamadas.push({
        provedor: 'openai', modelo: MODELO_OPENAI, esforco: null, conta: null, uso: o.uso, inicio: inicioC,
        primeiroTextoMs: null, fim: o.uso.then(() => Date.now()), motivo: `continuacao: ${falha}`,
      })
      return o.stream
    }
    const c = new ClaudeModel(cfg, conta.apiKey).stream(systemPrompt, contextPack, images, tools, consultas, continuar)
    chamada = {
      provedor: 'anthropic', modelo: cfg.modelo, esforco: cfg.esforco, conta: conta.id, uso: c.uso, inicio,
      primeiroTextoMs: null, fim: c.uso.then(() => Date.now()), motivo: null,
      registros: c.registros, rodadas: c.rodadas,
    }
    chamadas.push(chamada)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // Espera pelo 1º texto: `espera_primeiro_texto_ms` (20 s); se ela já pediu uma consulta,
      // até ESPERA_COM_CONSULTA_MS — consultando sem a frase antes (e com o cache frio) ela
      // passava dos 20 s e o trabalho ia fora, com o gpt respondendo sem os dados.
      await Promise.race([
        c.primeiro,
        new Promise<never>((_, rej) => {
          const checar = () => {
            const prazo = inicio + (c.pediuConsulta()
              ? Math.max(cfg.esperaPrimeiroTextoMs, ESPERA_COM_CONSULTA_MS)
              : cfg.esperaPrimeiroTextoMs)
            const falta = prazo - Date.now()
            if (falta <= 0) rej(new Error('demora'))
            else timer = setTimeout(checar, falta)
          }
          timer = setTimeout(checar, cfg.esperaPrimeiroTextoMs)
        }),
      ])
      chamada.primeiroTextoMs = Date.now() - inicio
      escolhido = c
      break
    } catch (e) {
      // Desiste de esperar, mas a chamada termina em segundo plano: o custo fica exato.
      c.abandonar()
      const msg = (e as Error)?.message ?? String(e)
      const status = (e as { status?: number })?.status
      const problema = problemaDaConta(e)
      if (problema) {
        // Problema da CONTA (crédito ou chave): sai da fila e a mesma mensagem vai para a próxima.
        await marcarProblema(supabase, conta.id, problema, `${status ?? ''} ${msg}`.trim())
        motivo = `${problema}_conta_${conta.id}`
        chamada.motivo = `abandonada: ${motivo}`
        console.warn('niks-chat/roteador: conta da Anthropic fora da fila —', conta.id, problema)
        continue
      }
      motivo = msg === 'demora' ? 'demora' : `erro_anthropic${status ? `_${status}` : ''}: ${msg.slice(0, 200)}`
      chamada.motivo = `abandonada: ${motivo}`
      console.warn('niks-chat/roteador: Claude falhou, indo para o gpt-5.4-mini —', motivo)
      break
    } finally {
      clearTimeout(timer)
    }
  }

  if (!escolhido) {
    const inicio = Date.now()
    try {
      const o = await geminiModel.stream(systemPrompt, contextPack, images, tools)
      chamadas.push({
        provedor: 'openai', modelo: MODELO_OPENAI, esforco: null, conta: null, uso: o.uso, inicio,
        primeiroTextoMs: null, fim: o.uso.then(() => Date.now()), motivo,
      })
      escolhido = o
    } catch (e) {
      // Depois do gpt não há outra reserva (10/dez/2026; em 07/dez a OpenAI caiu com a
      // Anthropic já sem crédito e o chat respondia 500 sem registro). Agora: a usuária recebe
      // um aviso, a falha vira linha em ia_custos (custo 0, motivo 'gpt_falhou') e, se for
      // falta de crédito, o alerta da equipe sai na hora (migration 20261231290000).
      const erro = String((e as Error)?.message ?? e).slice(0, 300)
      console.error('niks-chat/roteador: gpt-5.4-mini falhou, respondendo com aviso —', erro)
      chamadas.push({
        provedor: 'openai', modelo: MODELO_OPENAI, esforco: null, conta: null, uso: Promise.resolve({ ...USO_ZERO }),
        inicio, primeiroTextoMs: null, fim: Promise.resolve(Date.now()),
        motivo: `${motivo ? `${motivo}; ` : ''}gpt_falhou: ${erro}`.slice(0, 500),
      })
      if (/insufficient_quota|exceeded your current quota|billing|error 401|error 402/i.test(erro)) {
        supabase.rpc('alertar_ia', { p_provedor: 'openai', p_detalhe: `niks-chat: ${erro}` })
          .then(({ error }: { error: unknown }) => { if (error) console.error('niks-chat/roteador: alertar_ia', error) })
      }
      escolhido = respostaFixa(args.en ? AVISO_FALHA_EN : AVISO_FALHA)
    }
  }

  const registrarCusto = async () => {
    try {
      const linhas = await Promise.all(chamadas.map(async (c) => {
        const u = await c.uso
        const fim = await c.fim
        return {
          funcao: 'niks-chat',
          user_id: userId,
          provedor: c.provedor,
          modelo: c.modelo,
          esforco: c.esforco,
          input_tokens: u.input,
          cache_write_tokens: u.cacheWrite + u.cacheWrite1h,
          cache_read_tokens: u.cacheRead,
          output_tokens: u.output,
          custo_usd: Number(custoUsd(c.modelo, u).toFixed(6)),
          primeiro_texto_ms: c.primeiroTextoMs,
          duracao_ms: fim - c.inicio,
          fallback_motivo: c.motivo,
          rodadas: c.rodadas ? await c.rodadas : 1,
          uso_estimado: !!u.estimado,
          anthropic_conta: c.conta,
        }
      }))
      const { error } = await supabase.from('ia_custos').insert(linhas)
      if (error) console.error('niks-chat/roteador: falha ao gravar ia_custos', error)

      // Consultas do agente (uma linha por consulta), inclusive as de um Claude abandonado.
      const consultasFeitas = (await Promise.all(chamadas.map((c) => c.registros ?? Promise.resolve([])))).flat()
      if (consultasFeitas.length) {
        const { error: errF } = await supabase.from('ia_ferramentas').insert(consultasFeitas.map((r) => ({
          funcao: 'niks-chat',
          user_id: userId,
          ferramenta: r.ferramenta,
          rodada: r.rodada,
          entrada: r.entrada,
          duracao_ms: r.duracaoMs,
          tamanho_resultado: r.tamanhoResultado,
          erro: r.erro,
        })))
        if (errF) console.error('niks-chat/roteador: falha ao gravar ia_ferramentas', errF)
      }
    } catch (e) {
      console.error('niks-chat/roteador: registrarCusto falhou', e)
    }
  }

  return { stream: escolhido.stream, ferramentas: escolhido.ferramentas, registrarCusto }
}
