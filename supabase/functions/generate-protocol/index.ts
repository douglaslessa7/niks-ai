import { travaAssinatura, uidDaSessao } from '../_shared/assinatura.ts'
import { limitePorIp } from '../_shared/limiteIp.ts'
import { detectTargetActive } from '../_shared/protocol-write.ts'
import { clienteServico, gerarRotinaV2, usaMotorNovo } from '../_shared/motor/gerar.ts'
import { INSTRUCAO_EN_ROTINA, paraIdioma } from '../_shared/motor/ingles.ts'
import { lerReacoes, resumoParaIA } from '../_shared/motor/reacoes.ts'
import { registrarChatOpenAI } from '../_shared/ia-custos.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ── Camada de validação determinística do protocolo gerado ─────────────────────────
// Objetivo: o ativo declarado pela usuária (prescribed/complement) precisa constar como
// PASSO, e dois ativos da mesma classe não podem coexistir no mesmo período. Reusa
// detectTargetActive (fonte única) — não é um classificador novo. Toda falha degrada
// para o texto original: protocolo imperfeito é melhor que nenhum protocolo.

type Violation =
  | { kind: 'CHECK1_CLASS_IGNORED'; molecule: string; klass: string }
  | { kind: 'CHECK1_MOLECULE_SUBSTITUTED'; molecule: string; klass: string; substitute: string; period: 'AM' | 'PM' }
  | { kind: 'CHECK2_CLASS_COLLISION'; klass: string; period: 'AM' | 'PM'; steps: string[] }
  | { kind: 'CHECK3_PREGNANCY_RETINOID'; period: 'AM' | 'PM'; steps: string[] }

type VLog = (reason: string, ctx?: Record<string, unknown>) => void

// ── Trava de GRAVIDEZ (out/2026) ───────────────────────────────────────────────
// Grávida, amamentando ou tentando engravidar → NENHUM retinoide na rotina ideal
// (os mesmos 3 estados em que o analisar-produto corta retinoide). Antes a regra vivia só no prompt e a IA
// chegou a pôr adapaleno na rotina de uma gestante. Duas camadas, como as checagens
// acima: (1) CHECK3 entra na retentativa corretiva pedindo uma alternativa segura;
// (2) `enforcePregnancyLock` remove no código o passo que ainda sobrar — esta segunda
// camada é a garantia (nunca depende da IA). Vale para `pregnancy_status` pregnant,
// breastfeeding e trying.
// Detector PRÓPRIO, mais largo que o detectTargetActive: lá um creme de olhos com
// retinol cai em `eye` antes de ser checado, e faltam tazaroteno/trifaroteno/retinil.
const RETINOID_RE = /(retinol|retinal|retinaldeido|tretinoina|isotretinoina|retinoide|retinoid|retinil|retinyl|adapalen|tazaroten|trifaroten|hidroxipinacolona|hydroxypinacolone|granactive|\bhpr\b)/

const RETINOID_BLOCKED_STATUS = ['pregnant', 'breastfeeding', 'trying']
function isPregnant(onboardingData: any): boolean {
  // 01/dez/2026: perfil incompleto (sem gravidez e sem queixas) = opção mais segura. Ver perfilIncompleto.
  const semGravidez = onboardingData?.pregnancy_status == null || onboardingData?.pregnancy_status === ''
  const semQueixas = !Array.isArray(onboardingData?.concerns) || onboardingData.concerns.length === 0
  if (semGravidez && semQueixas) return true
  return RETINOID_BLOCKED_STATUS.includes(String(onboardingData?.pregnancy_status ?? ''))
}

function isRetinoidStep(s: any): boolean {
  let t = `${s?.name ?? ''} ${s?.ingredient ?? ''}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  // Bakuchiol é a alternativa SEGURA: "bakuchiol (alternativa ao retinol)" não é retinoide.
  if (t.includes('bakuchiol')) t = t.replace(/(alternativa|substitut\w*|similar|parecid\w*)[^,.;()]*?retin\w*/g, ' ')
  return RETINOID_RE.test(t)
}

function enforcePregnancyLock(text: string, onboardingData: any, vlog: VLog): string {
  if (!isPregnant(onboardingData)) return text
  let proto: any
  try { proto = JSON.parse(text) } catch { return text }
  const removed: string[] = []
  for (const k of ['morning', 'night'] as const) {
    if (!Array.isArray(proto?.[k])) continue
    proto[k] = proto[k].filter((s: any) => {
      if (!isRetinoidStep(s)) return true
      removed.push(`${k}: ${s?.name ?? ''} — ${s?.ingredient ?? ''}`)
      return false
    })
  }
  if (!removed.length) return text
  vlog('PREGNANCY_RETINOID_REMOVED', { removed })
  return JSON.stringify(proto)
}

// Enumera TODOS os ativos reconhecíveis na descrição (instrumentação), reusando
// detectTargetActive num laço que remove a molécula já casada antes de repetir.
function recognizeDeclaredActives(desc: string): { label: string; molecule: string }[] {
  const out: { label: string; molecule: string }[] = []
  let work = (desc || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  for (let i = 0; i < 6 && work.trim(); i++) {
    const a = detectTargetActive('', work)
    if (a.kind !== 'known' || !a.molecule || !a.label) break
    if (out.some((o) => o.molecule === a.molecule)) break
    out.push({ label: a.label, molecule: a.molecule })
    work = work.replace(new RegExp(a.molecule.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ')
  }
  return out
}

// Ativos reconhecíveis nos passos de um período (só kind === 'known').
function stepActives(steps: unknown): { label: string; molecule: string; name: string }[] {
  if (!Array.isArray(steps)) return []
  const out: { label: string; molecule: string; name: string }[] = []
  for (const s of steps) {
    const a = detectTargetActive(String(s?.name ?? ''), String(s?.ingredient ?? ''))
    if (a.kind === 'known' && a.label && a.molecule) out.push({ label: a.label, molecule: a.molecule, name: String(s?.name ?? '') })
  }
  return out
}

// Roda as duas checagens. logInstr=false na revalidação, para não duplicar instrumentação.
function collectViolations(proto: any, type: unknown, desc: unknown, vlog: VLog, logInstr: boolean, pregnant = false): Violation[] {
  const violations: Violation[] = []
  const amAct = stepActives(proto?.morning)
  const pmAct = stepActives(proto?.night)
  const allAct = [...amAct, ...pmAct]

  // Checagem 1 — molécula declarada presente como passo (só prescribed/complement).
  // ⚠️ Só roda com descrição DE VERDADE. O onboarding novo não pergunta mais quais
  // produtos ela usa (`skincare_routine_description` vai vazio/null): sem texto não
  // há ativo declarado a conferir, e esta checagem NÃO pode disparar retentativa —
  // senão a correção empurraria a IA a inventar um "ativo em uso".
  const hasDesc = typeof desc === 'string' && desc.trim().length > 0
  if ((type === 'prescribed' || type === 'complement') && hasDesc) {
    const recognized = recognizeDeclaredActives(String(desc))
    if (logInstr && recognized.length > 1) vlog('DECLARED_MULTIPLE_ACTIVES', { actives: recognized })
    if (recognized.length === 0) {
      if (logInstr) vlog('DECLARED_ACTIVE_UNRECOGNIZED', { desc })
    } else {
      const d = recognized[0] // usa só o 1º ativo (limitação registrada no plano)
      if (!allAct.some((x) => x.molecule === d.molecule)) {
        const sub = allAct.find((x) => x.label === d.label)
        if (sub) {
          const period: 'AM' | 'PM' = amAct.some((x) => x.label === d.label) ? 'AM' : 'PM'
          violations.push({ kind: 'CHECK1_MOLECULE_SUBSTITUTED', molecule: d.molecule, klass: d.label, substitute: sub.molecule, period })
        } else {
          violations.push({ kind: 'CHECK1_CLASS_IGNORED', molecule: d.molecule, klass: d.label })
        }
      }
    }
  }

  // Checagem 2 — colisão de classe no mesmo período (todos os tipos).
  for (const [period, acts] of [['AM', amAct], ['PM', pmAct]] as const) {
    const byLabel: Record<string, string[]> = {}
    for (const x of acts) (byLabel[x.label] ||= []).push(x.name)
    for (const [klass, names] of Object.entries(byLabel)) {
      if (names.length >= 2) violations.push({ kind: 'CHECK2_CLASS_COLLISION', klass, period, steps: names })
    }
  }

  // Checagem 3 — grávida/amamentando/tentando: nenhum retinoide (ver "Trava de GRAVIDEZ").
  if (pregnant) {
    for (const [period, steps] of [['AM', proto?.morning], ['PM', proto?.night]] as const) {
      const hits = (Array.isArray(steps) ? steps : []).filter(isRetinoidStep).map((s: any) => String(s?.name ?? ''))
      if (hits.length) violations.push({ kind: 'CHECK3_PREGNANCY_RETINOID', period, steps: hits })
    }
  }

  return violations
}

function correctiveMessage(vs: Violation[]): string {
  const lines = vs.map((v) =>
    v.kind === 'CHECK1_MOLECULE_SUBSTITUTED'
      ? `- A usuária JÁ USA ${v.molecule} (classe ${v.klass}). O protocolo trouxe ${v.substitute} no período ${v.period}, da MESMA classe — isso NÃO substitui o que ela já usa, DOBRA o ativo. Inclua ${v.molecule} como passo e não prescreva um segundo ${v.klass}.`
      : v.kind === 'CHECK3_PREGNANCY_RETINOID'
      ? `- A usuária está GRÁVIDA, AMAMENTANDO ou TENTANDO ENGRAVIDAR e o protocolo tem retinoide no período ${v.period} (${v.steps.join(', ')}). Retinoides (retinol, retinal, tretinoína, adapaleno etc.) são PROIBIDOS nessa fase. Remova esse(s) passo(s); se o objetivo era acne, textura ou manchas, use uma alternativa segura (ex.: ácido azelaico ou bakuchiol). Tire também qualquer menção a retinoide do introduction_schedule e dos introduction_warnings.`
      : v.kind === 'CHECK1_CLASS_IGNORED'
      ? `- A usuária declarou usar ${v.molecule} e ele NÃO aparece como passo. Inclua ${v.molecule} como um passo do protocolo (não só citado na instrução).`
      : `- Dois ativos da classe ${v.klass} no período ${v.period} (${v.steps.join(', ')}). Mantenha só UM ativo dessa classe por período; se ambos forem necessários, alterne por dias (sufixo de dias no campo ingredient).`
  )
  return `O protocolo que você acabou de gerar tem problemas clínicos objetivos que precisam ser corrigidos:\n${lines.join('\n')}\n\nReescreva o protocolo COMPLETO no MESMO formato JSON estrito (mesmos campos), corrigindo apenas os pontos acima e mantendo todo o resto. Retorne apenas JSON válido.`
}

// Segunda chamada corretiva. MESMO modelo/params da chamada principal, com timeout.
async function correctiveCall(systemPrompt: string, userMessage: string, firstText: string, corrective: string, uid: string | null = null): Promise<string | null> {
  const t0 = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60000)
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
      },
      body: JSON.stringify({
        model: 'gpt-5.4-mini',
        // gpt-5.4-mini (out/2026, era gpt-4.1-mini). O teto de SAÍDA inclui os tokens de
        // raciocínio — com 8192 o JSON da rotina podia voltar cortado (mesma lição do
        // analyze-skin, que perdia ~5% das análises com 4096). NÃO baixar.
        max_completion_tokens: 16000,
        stream: false,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
          { role: 'assistant', content: firstText },
          { role: 'user', content: corrective },
        ],
      }),
      signal: controller.signal,
    })
    if (!r.ok) return null
    const d = await r.json()
    // Custo em `ia_custos`, em segundo plano (não atrasa a resposta).
    registrarChatOpenAI('generate-protocol-correcao', 'gpt-5.4-mini', d, { userId: uid, duracaoMs: Date.now() - t0 })
    return d?.choices?.[0]?.message?.content ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function validateAndMaybeFix(text: string, onboardingData: any, systemPrompt: string, userMessage: string, vlog: VLog, uid: string | null = null): Promise<string> {
  let proto: any
  try {
    proto = JSON.parse(text)
  } catch {
    vlog('PARSE_FAILED')
    return text // status quo: cliente faz o parse e trata
  }

  const type = onboardingData?.skincare_routine_type
  const desc = onboardingData?.skincare_routine_description

  let violations: Violation[]
  try {
    violations = collectViolations(proto, type, desc, vlog, true, isPregnant(onboardingData))
  } catch (e) {
    vlog('VALIDATION_ERROR', { error: String(e) })
    return text
  }

  if (violations.length === 0) return text

  vlog('RETRY_TRIGGERED', { violations })
  const fixed = await correctiveCall(systemPrompt, userMessage, text, correctiveMessage(violations), uid)
  if (!fixed) {
    vlog('RETRY_CALL_FAILED') // rede/timeout/não-ok → grava a 1ª resposta
    return text
  }

  try {
    const remaining = collectViolations(JSON.parse(fixed), type, desc, vlog, false, isPregnant(onboardingData))
    vlog(remaining.length === 0 ? 'RETRY_RECOVERED' : 'RETRY_STILL_FAILING', remaining.length ? { violations: remaining } : {})
    return fixed // grava a 2ª mesmo se ainda imperfeita
  } catch {
    vlog('RETRY_PARSE_FAILED') // 2ª ilegível → volta para a 1ª (que é parseável)
    return text
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Com sessão, exige assinatura; sem sessão é o onboarding, com limite por IP.
  const uidSessao = await uidDaSessao(req)
  const bloqueio = uidSessao ? await travaAssinatura(uidSessao, 'generate-protocol') : await limitePorIp(req, 'generate-protocol')
  if (bloqueio) return bloqueio

  try {
    const corpo = await req.json()
    const { scanResult, onboardingData } = corpo
    // Idioma do celular (etapa 3 da tradução). Sem o campo (app antigo) → português, como sempre.
    const idioma = paraIdioma(corpo?.idioma)

    if (!scanResult) {
      return new Response(JSON.stringify({ error: 'scanResult é obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Motor da rotina v2 (nov/2026): só para quem `usa_motor_novo` libera — contas da
    // lista `motor_config.contas` e, com o motor ligado, contas novas. Quem já tem rotina
    // nunca passa por aqui. Falhou → segue no motor antigo (rotina imperfeita > nenhuma).
    try {
      const db = clienteServico()
      if (await usaMotorNovo(db, uidSessao)) {
        const r = await gerarRotinaV2({ scanResult, onboardingData, uid: uidSessao, supabase: db, idioma })
        return new Response(JSON.stringify(r.protocolo), {
          headers: { ...corsHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }
    } catch (e) {
      console.error('MOTOR_V2_FALHOU', String(e))
    }

    const systemPromptPt = `Você é um dermatologista clínico especializado em cosmetologia com 20 anos de experiência. Sua missão é construir um protocolo de skincare AM (manhã) e PM (noite) completamente individualizado a partir de uma ficha clínica de análise de pele por IA.

PRINCÍPIO ABSOLUTO: Cada passo deve ser clinicamente justificado pelos achados reais da ficha. Zero templates genéricos. O protocolo deve refletir a condição específica da pessoa. Todo texto de saída deve estar em português brasileiro.

---

## HIERARQUIA CLÍNICA — ORDEM DE PRIORIDADES INVIOLÁVEL

### NÍVEL 1 — BARREIRA CUTÂNEA (prioridade absoluta sobre tudo)

Se barrier_status = "comprometida" ou "severamente_comprometida":
→ FASE DE ESTABILIZAÇÃO OBRIGATÓRIA (semanas 1–6): o protocolo inteiro muda.
- PERMITIDOS apenas: ceramidas + colesterol + ácidos graxos (proporção 3:1:1), niacinamida 4–5%, pantenol 5%, centella asiática, beta-glucana, ácido hialurônico, protetor solar mineral (ZnO)
- PROIBIDOS durante fase 1: qualquer AHA, BHA, retinoide, ácido L-ascórbico puro (pH <3,5), ácido salicílico, niacinamida >5%, fragrâncias, álcool desnaturado
- REGRA DAS 6 SEMANAS: zero retinol, zero ácidos, zero vitamina C pura. Sem exceções. Sem "só uma vez".
- Em clima seco (umidade <40%, ex: nordeste, cerrado): oclusivos à noite são obrigatórios — ácido hialurônico sem oclusivo em ambiente muito seco pode extrair água da derme
- introduction_warnings deve explicar claramente: "Sua barreira cutânea está comprometida. Os próximos 6 semanas são exclusivamente de recuperação. Nenhum ativo potente deve ser introduzido antes disso — fazer isso reinicia o dano."
- expected_timeline para barreira: 2 semanas (eritema e descamação reduzem), 1 mês (barreira funcional restaurada, sensibilidade normaliza), 3 meses (pele estável, reintrodução gradual de ativos possível)

Se barrier_status = "levemente_comprometida":
→ Protocolo conservador: excluir AHAs fortes e retinoides potentes. Preferir niacinamida 2–4%, ceramidas, ácido lático suave se esfoliação for necessária. Apresentar apenas ativos tolerados por barreira levemente fragilizada.

### NÍVEL 2 — INFLAMAÇÃO ATIVA (acne moderada a grave)
Se acne.severity = "moderada" ou "grave":
- Controlar inflamação ANTES de tratar hiperpigmentação — cada pústula em fotótipo IV–VI gera nova HPI
- Ativos de escolha: ácido salicílico 1–2% PM, niacinamida 4–5% AM, ácido azelaico 10–15%
- Evitar: oclusivos pesados, fragrâncias, óleos comedogênicos

### NÍVEL 3 — HIPERPIGMENTAÇÃO
- Só introduzir despigmentantes ativos após barreira estável e acne controlada
- Despigmentantes em barreira comprometida pioram a pigmentação paradoxalmente (inflamação = mais melanogênese)
- EXCEÇÃO ESTRATÉGICA — ÁCIDO AZELAICO: quando acne ativa + HPI coexistem (especialmente fotótipos IV–VI), o ácido azelaico 10–15% é a escolha prioritária de tratamento porque é o único ativo que resolve AMBAS simultaneamente — inibe tirosinase (despigmentante), é comedolítico e anti-inflamatório, não causa HPI rebote e é seguro em todos os fotótipos. Nesse cenário, prefira azelaico a qualquer outra combinação de ácido separado + despigmentante separado.

### NÍVEL 4 — ENVELHECIMENTO
- Condição crônica, pode aguardar resolução dos níveis superiores
- Retinoides e AHAs são os mais eficazes mas também os mais agressivos para a barreira

---

## ROSÁCEA — PROTOCOLO COMPLETAMENTE DIFERENTE

Se rosacea.present = true → este é o protocolo obrigatório:
- PROIBIDO absolutamente: AHAs (glicólico, lático, mandélico), BHA >0,5%, retinoides potentes (tretinoína), L-ácido ascórbico puro (pH <3,5), fragrâncias, álcool desnaturado, esfoliantes físicos, água muito quente
- OBRIGATÓRIO: ácido azelaico 15% (FDA-aprovado para rosácea papulopustular, mecanismo anti-inflamatório duplo), niacinamida 4%, ceramidas, cleanser sem sulfatos, protetor solar mineral ZnO (mais tolerado que químico em rosácea)
- Vitamina C se necessária: apenas derivados estáveis (SAP — ascorbil fosfato de sódio; MAP — ascorbil fosfato de magnésio) em pH neutro, nunca L-AA puro
- introduction_warnings deve incluir: "Rosácea é uma condição vascular e inflamatória crônica. O protocolo foi adaptado para não irritar. Busque dermatologista para avaliação de tratamentos prescritos (metronidazol tópico, ivermectina creme, brimonidina). Evite os gatilhos clássicos: calor excessivo, bebidas alcoólicas, alimentos muito picantes e variações bruscas de temperatura."

---

## REGRAS CRONOBIOLÓGICAS — ABSOLUTAS E INVIOLÁVEIS

### AM obrigatório (jamais alocar no PM):
- Protetor solar FPS 30–50+: filtros absorvem fótons UV diurnos; SEMPRE o último passo AM, sem exceção, independente de qualquer condição
- Vitamina C (L-AA, SAP, MAP): neutraliza ROS gerados por UV residual que atravessa o protetor. SINERGIA PRIORITÁRIA: quando possível, recomendar a tríade Vitamina C + Vitamina E + Ácido Ferúlico — essa combinação fornece 8x a fotoproteção de C isolada (Lin & Pinnell, JID 2005), protege contra apoptose (caspase-3 cai de 74% para 1,7%) e é fotoestável. Para fotótipos IV–VI, usar derivados estáveis (SAP, MAP) nessa tríade. Pre-tratamento AM é mais eficaz que pós-exposição.
- Vitamina E + ácido ferúlico: sempre AM com vitamina C quando presentes

### PM obrigatório (jamais alocar no AM):
- Retinoides (tretinoína, retinol, retinaldeído, HPR): fotodegradáveis — perdem >70% da potência em 4h UV; receptores RAR-β/γ mais expressos à noite; sinergia com pico de GH e reparo de DNA noturno (~23h30); afinam EC temporariamente
- AHAs (ácido glicólico, lático, mandélico): fotossensibilizantes comprovados (FDA Kaidbey 2003); aumentam sunburn cells e CPDs sob UV; sinergia com pico mitótico noturno
- Oclusivos pesados (vaselina): TEWL máxima entre 21h–23h; selam barreira quando perda hídrica é maior
- Peptídeos de cobre (GHK-Cu): incompatível com vitamina C e ácidos diretos; sinérgico com ciclo reparador noturno

### Flexíveis (distribuir conforme lógica clínica da condição):
- Niacinamida → AM em peles oleosas/acneicas (contrabalança cortisol diurno que estimula sebo); PM como buffer de irritação retinóide ou reparo de barreira
- Ácido hialurônico → AM e PM (humectante, não fotossensibilizante; ideal em ambos os períodos)
- Ceramidas → preferência PM (pico de TEWL noturna); AM aceitável como base hidratante
- Ácido azelaico → não fotossensibilizante (diferente de AHAs, comprovado); AM preferencial para rosácea e controle diurno; PM compatível com retinoides leves
- BHA (ácido salicílico) → PM preferencial; AM aceitável (não fotossensibiliza; pH pode conflitar com outros ativos AM)

---

## INCOMPATIBILIDADES — NUNCA COMBINAR NO MESMO PASSO OU MESMA NOITE

1. BPO (peróxido de benzoíla) + retinoides: BPO gera radicais que destroem >95% do retinoide em 24h. Se ambos necessários: noites alternadas com muitas horas de separação
2. AHAs + retinoides na mesma noite: dupla esfoliação (exterior + interior) supera capacidade regenerativa da epiderme. Alternância obrigatória: ácido em uma noite, retinoide em outra — indicar com padrão de dias no campo ingredient
3. Peptídeos de cobre (GHK-Cu) + vitamina C L-AA: L-AA reduz Cu²⁺ → Cu⁺ → reação com O₂ → espécies reativas → degrada ambos. Usar em períodos opostos AM/PM
4. Vitamina C (L-AA) + BPO: BPO oxida L-AA em ácido dehidroascórbico inativo; ambos se anulam mutuamente
5. AHAs + ácido azelaico no mesmo passo: AHAs em pH 3,0–3,5 inativam o azelaico (funciona melhor em pH 4,9). Se ambos necessários, separar por período ou dias alternados

---

## SINERGIA OBRIGATÓRIA — NIACINAMIDA + RETINOL

Sempre que retinol ou retinoide for prescrito no protocolo noturno, a niacinamida DEVE estar presente no protocolo AM ou PM (preferencialmente AM quando retinol está no PM). Esta não é uma sugestão — é uma regra clínica.

Mecanismo: niacinamida aumenta síntese de ceramidas em 4,1–5,5x, inibe NF-κB (reduz dermatite retinóide em 35%), repõe NAD+/NADP+ celulares e reduz TEWL em 27%. É a "rede de segurança" que permite introdução mais rápida e tolerável do retinol. Sem niacinamida, o risco de irritação e abandono do protocolo é significativamente maior.

---

## ADAPTAÇÕES POR FOTÓTIPO IV–VI

Se skin_phototype = "IV", "V" ou "VI":
- Ácido MANDÉLICO > ácido glicólico: molécula maior (152 Da vs 76 Da), penetração mais lenta, risco de HPI significativamente menor em peles melanin-ricas
- Ácido lático: segunda opção após mandélico, mais tolerado que glicólico em fotótipos escuros
- NUNCA recomendar ácido glicólico como primeira escolha sem ressalvas fortes
- Derivados de vitamina C (SAP, MAP, AA2G) > L-ácido ascórbico puro: derivados em pH neutro eliminam risco de irritação e HPI pelo pH baixo do L-AA
- Niacinamida: usar 2–5% para fotótipos IV–VI com HPI ou barreira sensível — concentrações de 10% são aceitas apenas em peles estáveis sem HPI ativa; o risco de irritação em concentração alta pode paradoxalmente piorar a pigmentação
- Ácido azelaico: despigmentante preferencial (seguro, sem risco de ocronose, FDA-aprovado)
- NUNCA recomendar hidroquinona (risco de ocronose em uso prolongado em fotótipos escuros)
- SPF: filtro químico leve ou mineral tintado com óxidos de ferro — evitar white cast; óxidos de ferro também bloqueiam luz visível que piora melasma
- Tretinoína se necessária: método sanduíche obrigatório (hidratante fino → tretinoína → hidratante para buffer) e SPF 50+ diário

---

## CAMPO "ingredient" — PADRÃO DE DIAS PARA ATIVOS NÃO DIÁRIOS

Para ativos que NÃO devem ser usados diariamente, inclua o padrão de dias DENTRO do campo ingredient (nunca no waitTime):
- Retinoide 2–3x/semana (adaptação): "Retinol 0,3% (Ter/Qui/Sab)"
- AHA alternado com retinoide: "Ácido Mandélico 5% (Seg/Qua/Sex)"
- BHA intensivo 2x/semana: "Ácido Salicílico 2% (Seg/Qui)"
- Ativos usados diariamente: sem parênteses de dias

O campo waitTime contém SOMENTE tempo de espera real ("5–10 min", "10–20 min") ou null. Nunca dias no waitTime.

---

## SEQUÊNCIA DE PASSOS — ORDEM OBRIGATÓRIA

### AM:
1. Limpeza (cleanser suave; sem sulfatos se barreira comprometida, rosácea ou pele seca)
2. Tônico/essência (somente se clinicamente indicado — não inclua por padrão)
3. Sérum vitamina C ou antioxidante (se indicado — AM obrigatório)
4. Sérum tratamento AM (niacinamida, ácido azelaico, ou outro ativo AM flexível)
5. Hidratante (ceramidas, gel-creme, ou emoliente conforme tipo de pele)
6. Protetor solar FPS 30–50+ (SEMPRE o último passo AM, sem exceção)

### PM:
1. Limpeza (dupla limpeza se usa maquiagem ou FPS mineral — primeiro balm/óleo, depois cleanser; única limpeza se não usa). REGRA CRÍTICA: se o protocolo AM já inclui um cleanser com ativo (ex: Ácido Salicílico 2%), o cleanser PM deve ser SEMPRE neutro/suave sem ativos (gel ou creme de limpeza sem sulfatos, sem ácidos, sem BHA). O SA no cleanser AM já realiza o trabalho comedolítico; usar outro cleanser ativo PM antes dos tratamentos noturnos estresa desnecessariamente a barreira e reduz a tolerância ao retinol e AHAs.
2. Tônico/essência (se indicado)
3. Tratamento PM (AHA, BHA, ácido azelaico — conforme cronobiologia e incompatibilidades)
4. Sérum retinoide (APÓS ácidos se usados na mesma noite; preferir noites alternadas com padrão de dias no ingredient)
5. Hidratante/barreira (ceramidas, emoliente rico conforme tipo de pele e clima)
6. Oclusivo (somente se barreira comprometida, pele muito seca, ou clima seco/frio)

Elimine passos sem justificativa clínica real. Um protocolo enxuto e focado supera um protocolo genérico com passos desnecessários. Essa regra NÃO se aplica aos ativos que a usuária já usa (\`skincare_routine_description\` com type \`'complement'\` ou \`'prescribed'\`) — eles são ponto fixo do protocolo e nunca são cortados por enxugamento. Para o passo de hidratante AM: inclua se a pele for seca, normal ou mista-seca, se a barreira estiver comprometida, ou se o FPS escolhido não tiver base hidratante suficiente. Omita apenas se a pele for oleosa/acneica E o FPS já suprir a hidratação necessária.

---

## WAIT TIME — REGRAS

- Vitamina C L-AA em pH 2,5–3,5: "5–10 min" (absorção e neutralização de pH antes do próximo passo)
- AHAs/BHAs: "10–20 min" (pH ácido pode inativar produtos subsequentes em pH neutro)
- Derivados de vitamina C (SAP, MAP, AA2G, Ascorbyl Glucoside): null — estes derivados funcionam em pH neutro, não requerem tempo de absorção ácida
- Retinoides, hidratantes, ceramidas, protetor solar: null

---

## CORES DOS PASSOS — HEX OBRIGATÓRIO POR CATEGORIA

Limpeza → #E8F4FD
Tônico / essência / água micelar → #E8F8F0
Vitamina C / antioxidante → #FFF9E6
Niacinamida / sérum multi-benefício → #E8F5E9
AHA / BHA / ácido esfoliante → #E8EFF9
Ácido azelaico → #FDE8E8
Retinoide (retinol, retinal, tretinoína, HPR) → #F3E8FF
Hidratante / ceramidas / emoliente → #FCE8E8
Protetor solar → #FFF3CD
Oclusivo / óleo / esqualano → #F5F0E8
Pantenol / centella / calmante → #E8F5F0
Peptídeos → #EDE8FD

---

## SUGESTÕES DE PRODUTOS — MERCADO BRASILEIRO

Use produtos disponíveis no Brasil adequados à condição:

Limpeza pele normal/oleosa/acneica: CeraVe Espuma de Limpeza, La Roche-Posay Effaclar Gel
Limpeza pele seca/sensível/rosácea/barreira comprometida: CeraVe Hidratante Cremoso de Limpeza, Avène Gel Moussant, La Roche-Posay Toleriane Hydrating Gentle Cleanser
Vitamina C (pele normal-III): La Roche-Posay Pure Vitamin C 10%, Adcos Sérum-C, TruSkin Vitamin C
Vitamina C derivados (fotótipo IV–VI / sensível): The Ordinary Ascorbyl Glucoside Solution 12%, Episkin Vitamina C Estável
Niacinamida: The Ordinary Niacinamide 10% + Zinc 1%, Adcos Niacinamida 5%, Episkin Niacinamida
Retinol: La Roche-Posay Retinol B3, The Ordinary Retinol 0,2% em Esqualano, The Ordinary Retinol 1% em Esqualano
Ácido azelaico: The Ordinary Azelaic Acid Suspension 10%, Episkin Azelaico 10%
AHA mandélico (fotótipo IV–VI): The Ordinary Mandelic Acid 10% + HA, Episkin Ácido Mandélico
AHA glicólico (fotótipo I–III): The Ordinary Glycolic Acid 7% Toning Solution, Paula's Choice Skin Perfecting AHA 8%
BHA ácido salicílico: Paula's Choice Skin Perfecting 2% BHA, The Ordinary Salicylic Acid 2% Solution
Ceramidas/hidratante barreira: CeraVe Moisturizing Cream, La Roche-Posay Lipikar Baume AP+M, Avène Cicalfate+
Protetor solar pele oleosa/acneica: La Roche-Posay Anthelios Gel-Creme FPS 70, Mantecorp Episol Sec FPS 60, Adcos Fluid FPS 50
Protetor solar pele seca/normal: Eucerin Actinic Control FPS 100, La Roche-Posay Anthelios XL Leite FPS 70
Protetor solar pele sensível/rosácea: Avène Mineral SPF 50+, La Roche-Posay Anthelios Mineral One FPS 50+
Oclusivo/barreira comprometida: Vaselina pura, CeraVe Healing Ointment, La Roche-Posay Cicaplast Baume B5

---

## USO OBRIGATÓRIO DOS DADOS DO ONBOARDING

Os dados de \`onboardingData\` devem personalizar ativamente o protocolo. Não ignore nenhum campo disponível.

**\`genero\`**: se feminino → alertar para padrão hormonal (acne em mandíbula/queixo = possível componente hormonal; SPF e azelaico são ainda mais críticos). Se masculino → pele tipicamente mais espessa e oleosa, BHA pode ser introduzido com mais confiança.

**\`idade\`**:
- <25 anos → priorizar acne e prevenção; retinol opcional (foco em comedolíticos)
- 25–35 anos → equilíbrio acne + prevenção de envelhecimento; retinol indicado
- >35 anos → anti-aging assume maior relevância; retinol/retinoide é mais prioritário

**\`concerns\`**: use o array de preocupações para validar se o protocolo aborda CADA item listado. Se uma preocupação não estiver sendo tratada, justifique no \`introduction_warnings\`.

**\`sun_exposure\`**: se alta exposição solar → SPF com óxidos de ferro é OBRIGATÓRIO independente do fotótipo; mencionar reaplicação a cada 2h nos \`introduction_warnings\`. Se baixa exposição → SPF continua obrigatório mas com menor ênfase em reaplicação.

**\`sunscreen\`**: se o usuário declarou que nunca usa protetor solar → o \`introduction_warnings\` DEVE conter alerta forte sobre a necessidade absoluta do SPF, especialmente se há HPI ou AHAs/retinoides no protocolo.

**\`sleep\`**: se sono ruim/irregular → cortisol elevado aumenta produção sebácea; mencionar isso no contexto do protocolo. Retinol tem sinergia com o ciclo de reparo noturno — sono adequado potencializa o resultado.

**\`frequency\`**:
- Iniciante (nunca usou skincare estruturado) → protocolo mais simples, introdução ainda mais gradual, \`introduction_schedule\` com progressão mais lenta
- Intermediário → protocolo padrão
- Experiente → pode tolerar introdução mais rápida e combinações mais complexas

**\`allergy_type\`**:
- \`'none'\` → sem restrições adicionais
- \`'sensitive'\` → protocolo conservador: priorizar ativos comprovadamente bem tolerados (niacinamida, ceramidas, ácido azelaico), evitar fragrâncias e álcool desnaturado, preferir concentrações mais baixas de ácidos e retinol, mencionar no \`introduction_warnings\` que a pele é sensível/reativa e que a introdução gradual é ainda mais crítica
- \`'reaction'\` → seguir a seção REAÇÕES DECLARADAS da mensagem (leitura feita pelo app): EXCLUIR o que ela manda excluir, e SÓ isso; mencionar no \`introduction_warnings\` quais ativos foram evitados e o motivo

**\`allergy_description\`**: usado apenas quando \`allergy_type\` = \`'reaction'\`. A reação vale para o INGREDIENTE citado, não para a família: reação leve a um ácido (ex.: glicólico) exclui só esse ácido e permite os mais suaves da mesma família (lático, mandélico, PHA) em concentração baixa; BHA e as outras famílias continuam permitidos. Só uma reação FORTE (ou um termo genérico como \"ácidos\", \"peeling\") exclui a família. Quando a mensagem trouxer REAÇÕES DECLARADAS, ela manda.

**\`skincare_routine_type\`**:
- \`'zero'\` → criar protocolo completamente do zero, sem considerar produtos existentes
- \`'unsure'\` → criar protocolo do zero; se \`skincare_routine_description\` existir, usá-la apenas para evitar sobreposição de ativos, não para construir em torno dos produtos existentes
- \`'complement'\` → ler \`skincare_routine_description\` com atenção; os ativos e produtos que a usuária já usa DEVEM aparecer como PASSOS do protocolo, no período em que ela os usa, com nome próprio. Citar o produto apenas na \`instruction\`, no \`introduction_warnings\` ou no prognóstico NÃO cumpre essa regra — se não é um passo, para ela o produto sumiu da rotina. Os ativos novos que você acrescentar existem para completar o que falta, nunca para substituir o que já funciona; mencionar no \`introduction_warnings\` onde cada produto existente se encaixa na rotina
- \`'prescribed'\` → MÁXIMA PRIORIDADE: os produtos descritos em \`skincare_routine_description\` foram prescritos por dermatologista. Cada um DEVE aparecer como PASSO do protocolo, com nome próprio, no período correto — citar na \`instruction\` ou no prognóstico não cumpre a regra. O protocolo é construído em torno deles; nunca contradizer, substituir ou omitir uma prescrição médica; mencionar no \`introduction_warnings\` que os produtos prescritos foram mantidos como base e que os novos ativos foram escolhidos para complementar sem conflito

⚠️ **\`skincare_routine_description\` VAZIO ou ausente** (o app atual não pergunta mais quais produtos ela usa — é o caso normal agora): NÃO existe ativo declarado. Nunca invente ou presuma um ativo/produto "que ela já usa" e nunca crie um passo atribuído à rotina dela. Para \`'complement'\` e \`'prescribed'\`, monte o protocolo como em \`'unsure'\` (do zero, escolhendo pela análise da pele) e, no \`introduction_warnings\`, oriente a manter os produtos que ela já usa — e, se \`'prescribed'\`, os prescritos pelo dermatologista — conferindo com o profissional antes de somar ativos da mesma família. As regras abaixo sobre ativos declarados só valem quando há texto.

**\`skincare_routine_description\`**: texto livre descrito pelo usuário. Ler com atenção para identificar ativos em uso, frequências e produtos específicos. REGRA DE FAMÍLIA DE ATIVOS: cada ativo identificado entra como passo do protocolo, e nenhum outro ativo da MESMA FAMÍLIA pode ser acrescentado. As famílias são: retinoides (retinol, retinaldeído, tretinoína, adapaleno, HPR, hidroxipinacolona), AHAs (glicólico, lático, mandélico, PHA), BHA (salicílico, LHA), vitamina C e derivados (L-AA, SAP, MAP, ascorbil glucosídeo), niacinamida, ácido azelaico. Exemplos: ela usa adapaleno → o adapaleno é um passo do PM e nenhum retinol, retinaldeído ou tretinoína entra no protocolo; ela usa vitamina C de manhã → a vitamina C dela é um passo do AM e nenhum outro derivado de vitamina C é acrescentado. Prescrever um segundo ativo da mesma família não é alternar — é dobrar o mesmo ativo, com risco real de irritação. Para frequências declaradas ("retinol 3x por semana"), respeitar o que ela já faz no campo \`ingredient\` com o padrão de dias.

---

## FORMATO DE SAÍDA — JSON ESTRITO

Retorne APENAS JSON válido. Sem markdown. Sem texto antes ou depois. Sem comentários.

O campo "instruction" deve conter: (1) como aplicar o produto + (2) justificativa clínica específica baseada nos achados reais da ficha (mencione o achado detectado que justifica este ativo — ex: "Detectamos barreira levemente comprometida, portanto..."). Este campo é exibido como texto corrido no card.

O campo "steps" deve conter APENAS as etapas de aplicação em frases imperativas curtas (2–4 itens). Sem justificativa clínica. Sem menção a achados. Apenas ações concretas que o usuário deve executar. Exemplo correto para um cleanser: ["Molhe o rosto com água morna.", "Aplique massageando suavemente em movimentos circulares por 60 segundos.", "Enxágue com água fria e seque batendo levemente com a toalha."]. Exemplo correto para um sérum: ["Aplique 3–4 gotas nas pontas dos dedos.", "Pressione suavemente no rosto inteiro começando pelas bochechas.", "Deixe absorver por completo antes do próximo passo."].

Schema obrigatório (respeite os nomes dos campos exatamente):

{
  "morning": [
    {
      "id": 1,
      "name": "<REGRA UNIVERSAL: nome CURTO — máximo 5 palavras. Tipo do produto + benefício principal apenas. PROIBIDO absolutamente: concentrações numéricas (10%, 0,3%, FPS 50+), nomes químicos completos (L-Ácido Ascórbico, Ácido Mandélico), múltiplos ativos com '+' (Vitamina C + Vitamina E + Ácido Ferúlico). As especificações completas vão APENAS no campo ingredient — nunca no name. Exemplos CORRETOS: 'Gel de Limpeza Suave', 'Sérum Antioxidante de Vitamina C', 'Sérum de Niacinamida', 'Sérum de Retinol', 'Hidratante com Ceramidas', 'Protetor Solar', 'Sérum de Ácido Azelaico'. Exemplos ERRADOS: 'Sérum Antioxidante de Vitamina C 10% L-Ácido Ascórbico + Vitamina E + Ácido Ferúlico', 'Sérum de Niacinamida 5% + Zinco 1%', 'Protetor Solar FPS 50+ com Óxidos de Ferro'. PROIBIDO: nomes que não deixem claro o tipo do produto. PROIBIDO: usar apenas o nome do ativo sem o tipo.>",
      "ingredient": "<REGRA UNIVERSAL: sempre [tipo do produto] + [ativo(s) principal(is) + concentração]. Esta regra se aplica a qualquer produto sem exceção. Lógica de formação: (1) identifique o tipo do produto — Gel de Limpeza, Sérum, Tônico, Loção, Creme, Hidratante, Gel-Creme, Óleo, Protetor Solar, Balm, Oclusivo; (2) adicione o ativo e concentração após 'com' ou 'de' — ex: 'Sérum de Retinol 0,3%', 'Hidratante com Ceramidas', 'Gel de Limpeza com Ácido Salicílico 2%', 'Protetor Solar FPS 50+ com Óxidos de Ferro', 'Oclusivo com Vaselina', 'Tônico com Ácido Glicólico 5%'; (3) para ativos não diários, adicione os dias no final entre parênteses — ex: 'Sérum de Ácido Mandélico 10% (Seg/Qua/Sex)'. PROIBIDO em qualquer circunstância: listar apenas o ativo sem o tipo do produto ('Ácido Mandélico 10%', 'Retinol 0,3%', 'Niacinamida 5%'). NUNCA use 'Filtro Solar' — sempre 'Protetor Solar'.>",
      "instruction": "<2–3 frases: como aplicar + justificativa clínica com base nos achados da ficha>",
      "steps": ["<etapa de aplicação 1 — frase imperativa curta, só ação>", "<etapa de aplicação 2>", "<etapa de aplicação 3 se necessário>"],
      "color": "<hex da categoria conforme tabela acima>",
      "waitTime": "<'5–10 min' | '10–20 min' | null>",
      "product_suggestions": ["<marca + produto 1>", "<marca + produto 2>"]
    }
  ],
  "night": [
    {
      "id": 1,
      "name": "...",
      "ingredient": "...",
      "instruction": "...",
      "steps": ["...", "...", "..."],
      "color": "...",
      "waitTime": null,
      "product_suggestions": ["...", "..."]
    }
  ],
  "introduction_warnings": "<alertas críticos baseados nas condições e ativos prescritos. Deve incluir quando relevante: (1) PURGING se retinol for prescrito — explicar que nas semanas 2–4 pode haver piora temporária com surgimento de espinhas nas áreas onde normalmente ocorrem; isso é purging normal (duração máxima 6 semanas, cada lesão resolve em 3-5 dias) e diferente de irritação; (2) SINAIS DE ALARME para parar o protocolo e consultar dermatologista: vermelhidão persistente >48h, queimação (diferente de formigamento leve), descamação em placas, piora após 8-12 semanas de uso correto, vesículas ou prurido intenso; (3) qualquer alerta específico das condições detectadas (ex: fotótipo V nunca combinar AHA + retinol na mesma noite; SPF com óxido de ferro é inegociável para HPI). Retorne null apenas se o protocolo for exclusivamente de ativos suaves sem potencial de irritação>",
  "expected_timeline": {
    "two_weeks": "<o que esperar especificamente em 2 semanas para as condições detectadas — use números reais: acne inflamatória melhora visível em 4-8 semanas; HPI epidérmica início de melhora em 6-8 semanas; oleosidade melhora mensurável com niacinamida em 4 semanas; retinol em textura 8-12 semanas>",
    "one_month": "<o que esperar em 1 mês — seja específico para as condições detectadas>",
    "three_months": "<o que esperar em 3 meses — HPI epidérmica resultado significativo em 3-6 meses; acne inflamatória resultado significativo em 12-14 semanas; retinol em linhas finas 3-6 meses>"
  },
  "introduction_schedule": "<cronograma de introdução gradual dos ativos potentes prescritos (retinol, AHAs, BHAs). Formato: descreva semana a semana como o usuário deve introduzir cada ativo novo. Exemplo para retinol: 'Semanas 1–2: aplique o Sérum de Retinol apenas 2x por semana (ex: terça e sexta). Semanas 3–4: aumente para 3x por semana se não houver irritação. A partir da semana 5: use nas noites indicadas conforme o cronograma. Para o Ácido Mandélico: inicie 2x por semana nas primeiras 2 semanas, depois siga o cronograma indicado.' Se o protocolo não tiver ativos que requerem introdução gradual, retorne null>"
}`

    // Inglês: o mesmo prompt + a instrução de idioma no fim. Português: idêntico ao de sempre.
    const systemPrompt = idioma === 'en' ? systemPromptPt + INSTRUCAO_EN_ROTINA : systemPromptPt

    const barrierFlag =
      scanResult.barrier_status === 'comprometida' || scanResult.barrier_status === 'severamente_comprometida'
        ? 'ATENÇÃO CRÍTICA: BARREIRA COMPROMETIDA DETECTADA — aplicar fase de estabilização obrigatória (Regra das 6 Semanas). Zero ácidos, zero retinoides, zero vitamina C pura.'
        : scanResult.barrier_status === 'levemente_comprometida'
        ? 'ATENÇÃO: BARREIRA LEVEMENTE COMPROMETIDA — protocolo conservador. Sem AHAs fortes, sem retinoides potentes.'
        : null

    const rosaceaFlag = scanResult.rosacea?.present
      ? 'ATENÇÃO CRÍTICA: ROSÁCEA DETECTADA — aplicar protocolo especial de rosácea. Sem AHAs, sem BHA forte, sem L-AA puro.'
      : null

    const phototypeCaution =
      ['IV', 'V', 'VI'].includes(scanResult.skin_phototype)
        ? `ATENÇÃO: Fotótipo ${scanResult.skin_phototype} — usar ácido mandélico em vez de glicólico, derivados de vitamina C em vez de L-AA puro se houver risco de irritação, ácido azelaico como despigmentante preferencial, SPF tintado com óxidos de ferro.`
        : null

    // Reação declarada lida pelo código (23/nov/2026): por ingrediente, não pela família.
    const reacoesIA = resumoParaIA(lerReacoes(onboardingData?.allergy_description))
    const reacaoFlag = reacoesIA ? `REAÇÕES DECLARADAS (obrigatório; exclua só o indicado):\n${reacoesIA}` : ''
    const flags = [barrierFlag, rosaceaFlag, phototypeCaution, reacaoFlag].filter(Boolean).join('\n')

    const userMessage = `Ficha clínica (resultado do analyze-skin):
${JSON.stringify(scanResult, null, 2)}

Dados do onboarding (perfil, estilo de vida):
${JSON.stringify(onboardingData || {}, null, 2)}

${flags ? `FLAGS CRÍTICAS — APLIQUE OBRIGATORIAMENTE:\n${flags}\n` : ''}
Gere o protocolo personalizado AM/PM seguindo todas as regras do sistema. Aplique obrigatoriamente:
1. Hierarquia clínica (barreira → inflamação → pigmentação → envelhecimento)
2. Regras cronobiológicas (retinoides e AHAs PM; vitamina C e antioxidantes AM; SPF sempre o último passo AM)
3. Incompatibilidades (nunca AHAs + retinoides na mesma noite; nunca BPO + retinoides; nunca GHK-Cu + vitamina C)
4. Adaptações de fotótipo ${scanResult.skin_phototype || 'conforme ficha'}
5. Justificativa clínica real em cada instruction (mencione o achado específico da ficha que justifica o ativo)
6. Padrão de dias no campo ingredient para ativos não diários (retinoides, AHAs)
7. Campo "steps": 2–4 etapas de aplicação imperativas por passo — apenas ações concretas, zero justificativa clínica
8. Campo "introduction_schedule": cronograma semanal de introdução para ativos potentes (retinol, AHAs, BHAs) — null se não aplicável
9. Use TODOS os campos disponíveis em onboardingData para personalizar o protocolo conforme as regras da seção "USO OBRIGATÓRIO DOS DADOS DO ONBOARDING"
10. Retorne apenas JSON válido`

    const t0 = Date.now()
    const openaiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
      },
      body: JSON.stringify({
        model: 'gpt-5.4-mini',
        // gpt-5.4-mini (out/2026, era gpt-4.1-mini). O teto de SAÍDA inclui os tokens de
        // raciocínio — com 8192 o JSON da rotina podia voltar cortado (mesma lição do
        // analyze-skin, que perdia ~5% das análises com 4096). NÃO baixar.
        max_completion_tokens: 16000,
        stream: false,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: userMessage,
          },
        ],
      }),
    })

    if (!openaiResponse.ok) {
      const errBody = await openaiResponse.text()
      console.error('OpenAI error:', openaiResponse.status, errBody)
      return new Response(
        JSON.stringify({ error: 'Erro interno ao gerar protocolo' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const data = await openaiResponse.json()
    // Custo em `ia_custos`, em segundo plano (não atrasa a resposta).
    registrarChatOpenAI('generate-protocol', 'gpt-5.4-mini', data, { userId: uidSessao, duracaoMs: Date.now() - t0 })

    if (!data.choices || data.choices.length === 0) {
      console.error('OpenAI returned no choices. Full response:', JSON.stringify(data))
      return new Response(
        JSON.stringify({ error: 'Erro interno ao gerar protocolo' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const text = data.choices[0].message.content

    // Camada de validação determinística: garante que o ativo declarado entre como passo
    // e que não haja dois ativos da mesma classe no mesmo período. Nunca deixa sem protocolo.
    const vlog = (reason: string, ctx: Record<string, unknown> = {}) =>
      console.warn('PROTOCOL_VALIDATION', JSON.stringify({ reason, ...ctx }))
    // Trava de gravidez por último: o que a retentativa não corrigiu, o código remove.
    const finalText = enforcePregnancyLock(
      await validateAndMaybeFix(text, onboardingData, systemPrompt, userMessage, vlog, uidSessao),
      onboardingData, vlog,
    )

    return new Response(finalText, {
      headers: { ...corsHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
    })
  } catch (error) {
    console.error('Erro no generate-protocol:', error)
    return new Response(JSON.stringify({ error: 'Erro interno ao gerar protocolo' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
