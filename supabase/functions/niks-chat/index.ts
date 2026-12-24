import { travaAssinatura } from '../_shared/assinatura.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buildContext } from './context.ts'
import { NIKS_SYSTEM_PROMPT, buildContextPack } from './prompt.ts'
import { responder } from './roteador.ts'
import { criarConsultas } from './consultas.ts'
import { detectEvolutionIntent } from './safety.ts'
import { extractAndSave } from './memory.ts'
import { checkApprovalIntent, extractJSON } from './protocol-actions.ts'
import { ferramentaProposta, registrarProposta, motivoSimples, descreverProposta, resumirProposta, type ResultadoProposta } from './proposta.ts'
import { verifyJWT } from '../_shared/jwt.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Marcadores do bloco estruturado que a NIKS emite ao propor alteração de protocolo.
// O bloco é cortado do stream antes de chegar ao cliente (a usuária nunca o vê).
const PATCH_OPEN = '[[PROTOCOL_PATCH]]'
const PATCH_CLOSE = '[[/PROTOCOL_PATCH]]'

// Maior sufixo de `buf` que é prefixo de `marker` — hold-back p/ marcador partido entre chunks.
function markerOverlap(buf: string, marker: string): number {
  const max = Math.min(buf.length, marker.length - 1)
  for (let k = max; k > 0; k--) if (buf.endsWith(marker.slice(0, k))) return k
  return 0
}

// Etapa 3 da tradução (nov/2026): com `idioma: 'en'` no corpo, a NIKS responde em inglês.
// Acrescentado ao FIM do prompt de sistema só nesse caso — em português o prompt é o mesmo.
const INSTRUCAO_EN_CHAT = `

## LANGUAGE — OVERRIDES "Português brasileiro" ABOVE
The user's phone is in English. Reply in natural American English, with the same NIKS voice (warm, light, direct, friendly), even though these instructions and the context blocks (profile, routine, scans, memories) are in Portuguese. When you mention her routine steps or products, say them in English. Only if she clearly writes to you in another language, reply in her language.
When you call propor_mudanca_rotina, write "reason", "step_name", "ingredient", "instruction" and the steps in English (step names with the product type in English: Cleanser, Toner, Serum, Moisturizer, Sunscreen, Eye Cream), but keep "schedule_days" with the Portuguese day codes exactly as the schema says ("Seg","Ter","Qua","Qui","Sex","Sab","Dom").`

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

// verifyJWT foi extraído para ../_shared/jwt.ts (fonte única, reusado pelo approve endpoint).

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Lê e bufferiza o body completo ANTES de qualquer chamada de rede de saída.
  // Requests com imagens (base64 grande) deixam o stream de entrada aberto enquanto
  // a Edge Function faz chamadas de saída (auth.getUser), o que causa o Deno runtime
  // a receber uma página HTML de erro do proxy em vez da resposta JSON do auth.
  let rawBody = ''
  try {
    rawBody = await req.text()
  } catch {
    return new Response(
      JSON.stringify({ error: 'Bad request' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const token = authHeader.slice(7)
    const jwtPayload = await verifyJWT(token)
    if (!jwtPayload?.sub) {
      console.error('niks-chat: JWT verification failed')
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const userId = jwtPayload.sub
    const bloqueio = await travaAssinatura(userId, 'niks-chat')
    if (bloqueio) return bloqueio

    const body = JSON.parse(rawBody)
    const {
      conversationId,
      message,
      clientMessageId,
      images,
      supportsProtocolCard,
      rotinaV2,
      idioma,
    } = body as {
      conversationId?: string
      message?: string
      clientMessageId?: string
      images?: Array<{ base64: string; mimeType: string }>
      supportsProtocolCard?: boolean
      // App novo (out/2026): recebe o id da sugestão no fim do stream, mostra o card fixo
      // e entende "trocar a rotina inteira de um período" (replace_period).
      rotinaV2?: boolean
      // Idioma do celular (etapa 3 da tradução). Sem o campo (app antigo) → português.
      idioma?: string
    }
    const en = idioma === 'en'

    if (!conversationId || (!message && (!images || images.length === 0))) {
      return new Response(
        JSON.stringify({ error: 'conversationId e message são obrigatórios' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    // Verificar que a conversa pertence ao usuário autenticado
    const { data: conv } = await supabase
      .from('coach_conversations')
      .select('id')
      .eq('id', conversationId)
      .eq('user_id', userId)
      .maybeSingle()

    if (!conv) {
      return new Response(
        JSON.stringify({ error: 'Conversation not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Upload de imagens, se houver
    const imageUrls: string[] = []
    if (images && images.length > 0) {
      for (const img of images) {
        try {
          const bytes = Uint8Array.from(atob(img.base64), c => c.charCodeAt(0))
          const path = `${userId}/${Date.now()}_${imageUrls.length}.jpg`
          const { error } = await supabase.storage
            .from('coach-images')
            .upload(path, bytes, { contentType: img.mimeType })
          if (!error) {
            const { data: signed } = await supabase.storage
              .from('coach-images')
              .createSignedUrl(path, 31536000)
            if (signed?.signedUrl) imageUrls.push(signed.signedUrl)
          } else {
            console.error('niks-chat: image upload failed', error)
          }
        } catch (err) {
          console.error('niks-chat: image processing failed', err)
        }
      }
    }

    const imageUrlJson = imageUrls.length > 0 ? JSON.stringify(imageUrls) : null

    // Salvar mensagem do usuário e buscar contexto em paralelo. O histórico vai só até
    // ANTES desta mensagem (ela já entra em <CurrentMessage>; o insert corre em paralelo).
    const inicioMensagem = new Date().toISOString()
    const isEvolutionQuery = detectEvolutionIntent(message)
    const [saveResult, context] = await Promise.all([
      supabase.from('coach_messages').insert({
        conversation_id: conversationId,
        user_id: userId,
        role: 'user',
        content: message || '',
        image_url: imageUrlJson ?? null,
        client_message_id: clientMessageId ?? null,
      }),
      buildContext(supabase, userId, conversationId, isEvolutionQuery, inicioMensagem),
    ])

    if (saveResult.error) {
      console.error('Erro ao salvar mensagem do usuário:', saveResult.error)
    }

    // Montar context pack e iniciar stream
    const v2 = rotinaV2 === true
    const contextPack = buildContextPack(context, message, (images?.length ?? 0) > 0, supportsProtocolCard === true, v2)
    // Claude Sonnet 5.5, com o gpt-5.4-mini como reserva automática (roteador.ts).
    const { stream: geminiStream, ferramentas, registrarCusto } = await responder({
      supabase,
      userId,
      systemPrompt: en ? NIKS_SYSTEM_PROMPT + INSTRUCAO_EN_CHAT : NIKS_SYSTEM_PROMPT,
      contextPack,
      images,
      tools: ferramentaProposta(v2),
      // Agente: consultas só de leitura, sempre da usuária do token (consultas.ts).
      consultas: criarConsultas(supabase, userId),
      en,
    })

    // Intercepta chunks inline (sem tee) e CORTA o bloco [[PROTOCOL_PATCH]]…[[/PROTOCOL_PATCH]]
    // do stream — a usuária nunca vê o marcador. Resistente a marcador partido entre chunks
    // via hold-back por overlap. Captura os blocos (array) para o checkForSuggestion.
    const decoder = new TextDecoder()
    const encoder = new TextEncoder()
    let holdBuffer = ''
    let mode: 'normal' | 'suppress' = 'normal'
    let visibleText = ''
    let curBlock = ''
    const blocks: string[] = []

    let resolveResult!: (r: { visible: string; blocks: string[] }) => void
    const resultPromise = new Promise<{ visible: string; blocks: string[] }>(res => { resolveResult = res })

    // Rede de segurança contra markdown (out/2026): o app mostra texto puro, então "**"
    // aparece como sujeira na tela. Tira os "**" antes de enviar E de salvar no histórico
    // (assim a NIKS também não volta a imitar). Asteriscos no fim de um pedaço ficam
    // guardados até o próximo — o par pode chegar partido entre pedaços.
    let asteriscoPendente = ''
    const semNegrito = (s: string) => {
      s = asteriscoPendente + s
      asteriscoPendente = ''
      const fim = s.match(/\*+$/)
      if (fim) { asteriscoPendente = fim[0]; s = s.slice(0, -fim[0].length) }
      return s.replace(/\*\*/g, '')
    }
    const emit = (controller: TransformStreamDefaultController<Uint8Array>, s: string) => {
      s = semNegrito(s)
      if (!s) return
      visibleText += s
      controller.enqueue(encoder.encode(s))
    }
    // Fim do texto do modelo: solta o que ficou guardado (um "*" sozinho é texto de verdade).
    const soltarPendente = (controller: TransformStreamDefaultController<Uint8Array>) => {
      const resto = asteriscoPendente.replace(/\*\*/g, '')
      asteriscoPendente = ''
      if (resto) { visibleText += resto; controller.enqueue(encoder.encode(resto)) }
    }

    const process = (controller: TransformStreamDefaultController<Uint8Array>, isFinal: boolean) => {
      while (true) {
        if (mode === 'normal') {
          const openIdx = holdBuffer.indexOf(PATCH_OPEN)
          if (openIdx !== -1) {
            emit(controller, holdBuffer.slice(0, openIdx))
            holdBuffer = holdBuffer.slice(openIdx + PATCH_OPEN.length)
            mode = 'suppress'
            continue
          }
          if (isFinal) {
            // Stream terminou: descarta um marcador de abertura pela metade em vez de vazá-lo.
            const keep = markerOverlap(holdBuffer, PATCH_OPEN)
            emit(controller, holdBuffer.slice(0, holdBuffer.length - keep))
            holdBuffer = ''
            break
          }
          const keep = markerOverlap(holdBuffer, PATCH_OPEN)
          emit(controller, holdBuffer.slice(0, holdBuffer.length - keep))
          holdBuffer = holdBuffer.slice(holdBuffer.length - keep)
          break
        } else {
          const closeIdx = holdBuffer.indexOf(PATCH_CLOSE)
          if (closeIdx !== -1) {
            curBlock += holdBuffer.slice(0, closeIdx)
            blocks.push(curBlock)
            curBlock = ''
            holdBuffer = holdBuffer.slice(closeIdx + PATCH_CLOSE.length)
            mode = 'normal'
            continue
          }
          if (isFinal) {
            // Abriu e nunca fechou (modelo cortado / conexão caiu): descarta e LOGA.
            console.warn('PROTOCOL_REFUSED', JSON.stringify({ scope: 'stream', reason: 'block-unterminated', userId, conversationId }))
            curBlock = ''
            holdBuffer = ''
            break
          }
          const keep = markerOverlap(holdBuffer, PATCH_CLOSE)
          curBlock += holdBuffer.slice(0, holdBuffer.length - keep)
          holdBuffer = holdBuffer.slice(holdBuffer.length - keep)
          break
        }
      }
    }

    const interceptor = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        holdBuffer += decoder.decode(chunk, { stream: true })
        process(controller, false)
      },
      // No fim da resposta, ANTES de fechar o stream: registra a proposta (ferramenta; ou o
      // bloco antigo, se o modelo ainda escrever um) e corrige o texto visível:
      //  · proposta registrada + app antigo → garante a frase-gatilho (o app antigo só
      //    procura o card quando a vê);
      //  · proposta registrada + texto vazio → linha padrão (nunca balão em branco);
      //  · proposta recusada → conta a verdade, em linguagem simples;
      //  · nada e texto vazio → "me perdi" (nunca balão em branco).
      // App novo recebe, por último, `[[SUGESTAO:<id>]]` (fora do texto salvo).
      async flush(controller) {
        holdBuffer += decoder.decode()
        process(controller, true)
        soltarPendente(controller)
        let resultado: ResultadoProposta | null = null
        let propostaRaw: unknown = null
        try {
          const chamadas = await ferramentas
          const ch = chamadas.find((c) => c.name === 'propor_mudanca_rotina')
          let raw: unknown = null
          if (ch) raw = JSON.parse(ch.arguments || '{}')
          else if (blocks.length === 1) raw = JSON.parse(extractJSON(blocks[0]))
          propostaRaw = raw
          if (raw) {
            resultado = await registrarProposta(supabase, userId, conversationId, raw, {
              periodoInteiro: v2,
              en,
              pregnancyStatus: ((context.profile as Record<string, unknown> | null)?.pregnancy_status as string) ?? null,
            })
          }
        } catch (e) {
          console.error('niks-chat: proposta falhou', e)
        }
        const temTexto = !!visibleText.trim()
        const lower = visibleText.toLowerCase()
        if (resultado?.ok) {
          // Inglês: as frases exatas que o app reconhece (TRIGGER_PHRASES de niks-chat.tsx).
          const frase = en
            ? (resultado.action === 'remove' ? 'Can I remove this from your protocol?' : 'Can I add this to your protocol?')
            : (resultado.action === 'remove' ? 'Posso remover isso do seu protocolo?' : 'Posso incluir isso no seu protocolo?')
          // Chamou a ferramenta sem escrever nada: descreve a proposta (ela precisa saber o que aprova).
          if (!temTexto) emit(controller, descreverProposta(propostaRaw, en))
          // Havia outra esperando aprovação: ela sai, e a usuária fica sabendo.
          if (resultado.substituiu) {
            emit(controller, en
              ? `\n\nThis suggestion replaces the previous one (${resumirProposta(resultado.substituiu, true)}), which was still waiting for your approval.`
              : `\n\nEssa sugestão fica no lugar da anterior (${resumirProposta(resultado.substituiu)}), que ainda esperava sua aprovação.`)
          }
          if (!v2 && !lower.includes(frase.toLowerCase())) emit(controller, `\n\n${frase}`)
          else if (v2 && !temTexto) emit(controller, en ? '\n\nCheck the card below and tap Approve if everything looks right.' : '\n\nConfere no cartão abaixo e toca em Aprovar se estiver tudo certo.')
        } else if (resultado && !resultado.ok) {
          emit(controller, en
            ? `${temTexto ? '\n\n' : ''}I couldn't prepare that change: ${motivoSimples(resultado.reason, resultado.period, true)}. Can you tell me again what you'd like to change?`
            : `${temTexto ? '\n\n' : ''}Não consegui preparar essa mudança: ${motivoSimples(resultado.reason, resultado.period)}. Me conta de novo o que você quer mudar?`)
        } else if (!temTexto) {
          emit(controller, en ? 'I got a little lost here. Could you say that again, please?' : 'Me perdi aqui. Pode repetir, por favor?')
        }
        if (resultado?.ok && v2) controller.enqueue(encoder.encode(`\n[[SUGESTAO:${resultado.id}]]`))
        resolveResult({ visible: visibleText, blocks })
      },
    })

    // Conecta o stream do Gemini ao interceptor; erros resolvem com o parcial coletado
    geminiStream.pipeTo(interceptor.writable).catch(err => {
      // Expected when client disconnects (XHR timeout) while stream is active — not a bug
      console.warn('niks-chat: pipe (client disconnected)', err?.message ?? err)
      resolveResult({ visible: visibleText, blocks })
    })

    // Operações pós-stream — não bloqueiam a resposta ao cliente
    EdgeRuntime.waitUntil((async () => {
      const { visible, blocks: capturedBlocks } = await resultPromise
      const cleanText = visible.replace(/\s+$/, '')
      await registrarCusto()

      await supabase.from('coach_messages').insert({
        conversation_id: conversationId,
        user_id: userId,
        role: 'assistant',
        content: cleanText,
      })

      await extractAndSave(supabase, userId, message, cleanText)
      // A proposta já foi registrada no fim do stream (flush). Aprovação por TEXTO só no
      // cliente sem card, e só de uma sugestão FRESCA (até 30 min) — uma pendente antiga
      // (ex.: da manhã) não pode ser aprovada por um "pode" sobre outra coisa (noite).
      const ps = context.pendingSuggestion as Record<string, unknown> | null
      const fresca = !!ps?.created_at && Date.now() - Date.parse(String(ps.created_at)) < 30 * 60 * 1000
      if (ps && fresca && supportsProtocolCard !== true) {
        await checkApprovalIntent(supabase, userId, message, context.pendingSuggestion, conversationId, en)
      }
      void capturedBlocks
    })())

    return new Response(interceptor.readable, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('niks-chat: erro não tratado', error)
    return new Response(
      JSON.stringify({ error: 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
