// recomendar-produtos
// Gera UMA vez (no primeiro scan) uma recomendação de produtos reais organizada por
// passo da rotina, e nunca regenera. Auto-guardada: se já existe linha para o user,
// retorna a existente. Fluxo: busca perfil + scan + protocolo no banco → classifica
// cada passo em uma categoria de produto (mesma lógica da tela Rotina) → filtro SQL
// de elegibilidade (generoso) com corte duro de alérgenos → camada de IA escolhe 1–3
// por passo, marca o principal e escreve a copy pt-BR → salva o JSON e retorna.

import { travaAssinatura } from '../_shared/assinatura.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { verifyJWT } from '../_shared/jwt.ts'
import { usaMotorNovo } from '../_shared/motor/gerar.ts'
import { montarProdutosV2 } from '../_shared/motor/recomendar.ts'
import { ativoLegivelEn, paraIdioma, SEM_PRODUTO_EN } from '../_shared/motor/ingles.ts'
import { avaliarProduto, lerReacoes } from '../_shared/motor/reacoes.ts'
import { registrarChatOpenAI } from '../_shared/ia-custos.ts'
import { usaRegua } from '../_shared/motor/regua-config.ts'
import { estanteTenho, listasDoCatalogo, notasDoCatalogo } from '../_shared/motor/regua-dados.ts'
import { notaSalva, pelaRegua } from '../_shared/motor/produtos.ts'

// Etapa 3 da tradução (nov/2026): com `idioma: 'en'` no corpo, os classificadores abaixo
// também entendem os nomes de passo em INGLÊS (rotina escrita em inglês) e os textos para
// ela saem em inglês. Sem o campo, nada muda: os termos em inglês só entram com `en = true`.
const EN_PROTETOR = ['sunscreen', 'sunblock', 'sun protection']
const EN_LIMPEZA = ['cleansing', 'face wash', 'facial wash', 'micellar', 'makeup remover']
const EN_OLEO_LIMPEZA = ['cleansing oil', 'cleansing balm']
const EN_TONICO = ['toner', 'essence']
const EN_BARREIRA = ['barrier']
const EN_HIDRATACAO = ['moisturi', 'ceramide', 'emollient', 'gel-cream', 'gel cream', 'hydrating', 'face cream', 'night cream', 'day cream', 'rich cream']
const EN_FINALIZACAO = ['occlusive', 'squalane', 'facial oil', 'face oil', 'petrolatum', 'vaseline']
const EN_TRATAMENTO = ['acid', 'retinoid', 'tretinoin', 'vitamin c', 'niacinamide', 'antioxidant', 'treatment', 'spot']
const EN_REPARADOR = ['repair', 'ceramide']
const EN_OLHOS = ['eye cream', 'eye serum', 'eye gel', 'eye area', 'under-eye', 'undereye', 'under eye', 'dark circle', 'periorbital', 'around the eyes']

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// ─────────────────────────────────────────────────────────────────────────────
// Classificação de passo → categoria de produto
// `classifyStep` é portado VERBATIM de app/(app)/protocolo.tsx (não reinventar):
// a categoria exibida na recomendação tem que bater com a que a tela Rotina mostra.
// ─────────────────────────────────────────────────────────────────────────────
type IconName = 'sun' | 'moon' | 'drop' | 'cleanser' | 'sparkle' | 'flask' | 'shield'

function classifyStep(name: string, ingredient: string, en = false): { category: string; icon: IconName } {
  const t = `${name} ${ingredient}`.toLowerCase()
  const has0 = (...ks: string[]) => ks.some((k) => t.includes(k))
  // `ingles`: termos acrescentados só quando a rotina está em inglês (en = true).
  const has = (...ks: (string | string[])[]) => has0(...ks.flatMap((k) => (Array.isArray(k) ? (en ? k : []) : [k])))

  if (has('protetor solar', 'protetor', 'fps', 'filtro solar', 'spf', EN_PROTETOR)) return { category: 'Proteção', icon: 'sun' }
  if (has('limpeza', 'cleanser', 'sabonete', 'espuma de limp', 'demaquilante', 'água micelar', 'agua micelar', EN_LIMPEZA)) {
    const oleoso = has('óleo', 'oleo', 'balm', 'bálsamo', 'balsamo', 'oil', EN_OLEO_LIMPEZA)
    return { category: 'Limpeza', icon: oleoso ? 'drop' : 'cleanser' }
  }
  if (has('tônico', 'tonico', 'essência', 'essencia', 'tônica', 'tonica', EN_TONICO)) return { category: 'Tônico', icon: 'drop' }
  if (has('barreira', EN_BARREIRA)) return { category: 'Barreira', icon: 'shield' }
  if (has('hidratante', 'ceramida', 'emoliente', 'gel-creme', 'gel creme', 'creme hidratante', 'hidrata', EN_HIDRATACAO)) {
    return { category: 'Hidratação', icon: 'flask' }
  }
  if (has('oclusivo', 'esqualano', 'óleo facial', 'oleo facial', 'vaselina', EN_FINALIZACAO)) return { category: 'Finalização', icon: 'drop' }
  if (has('sérum', 'serum', 'ácido', 'acido', 'retinol', 'retinoide', 'retinal', 'tretinoína', 'tretinoina',
          'vitamina c', 'niacinamida', 'azelaico', 'peptíde', 'peptide', 'antioxidante', 'aha', 'bha', 'tratamento', EN_TRATAMENTO)) {
    if (has('reparador', 'ceramida', EN_REPARADOR)) return { category: 'Tratamento', icon: 'flask' }
    return { category: 'Tratamento', icon: 'sparkle' }
  }
  return { category: 'Cuidado', icon: 'sparkle' }
}

// Label do classifyStep (+ ícone p/ desambiguar Limpeza) → categoria da tabela produtos.
// 'Cuidado' (fallback = passo não reconhecido) retorna null → o passo é OMITIDO (na dúvida, omite).
function categoriaProduto(label: string, icon: IconName): string | null {
  switch (label) {
    case 'Proteção':    return 'protetor_solar'
    case 'Limpeza':     return icon === 'drop' ? 'limpeza_oleosa' : 'limpeza'
    case 'Tônico':      return 'tonico'
    case 'Hidratação':  return 'hidratante'
    case 'Finalização': return 'oclusivo'
    case 'Tratamento':  return 'serum'
    case 'Barreira':    return 'serum' // reparo de barreira = sérum de ativos
    case 'Cuidado':     return null    // não reconhecido → omitir o passo
    default:            return null
  }
}

// ── Passo de ÁREA DOS OLHOS ──────────────────────────────────────────────────
// Passos de olhos morriam em TRÊS caminhos distintos, todos silenciosos menos o 3º:
//   1. label 'Tratamento'  → detectTargetActive kind:'eye' → `continue`
//   2. label 'Cuidado'     → categoriaProduto devolve null
//   3. label 'Hidratação'  → virava 'hidratante' e recomendava CREME FACIAL para os olhos
// `isOlhos` resolve os três num ponto só, porque não depende do label.
//
// Vocabulário: as MESMAS keywords do branch 'eye' de detectTargetActive (fonte única).
// Exige expressão POSICIONAL composta — a palavra 'olhos' sozinha NÃO casa, senão
// "Demaquilante para os olhos" arrastaria passos que não são tratamento periocular.
// `norm` (definido logo abaixo) cobre caixa E acento: "Área dos Olhos", "área dos olhos"
// e "ÁREA DOS OLHOS" casam igual. Chamado só em runtime, então a ordem não é problema.
const OLHOS_KEYWORDS = [
  'olheira', 'periocular', 'area dos olhos', 'contorno dos olhos', 'para os olhos', 'para olhos',
]
function isOlhos(name: string, ingredient: string, en = false): boolean {
  const t = norm(`${name} ${ingredient}`)
  return OLHOS_KEYWORDS.some((k) => t.includes(k)) || (en && EN_OLHOS.some((k) => t.includes(k)))
}
// Só estes labels podem virar 'olhos' — são exatamente os três caminhos acima.
// Limpeza/Proteção/Tônico/Finalização/Barreira ficam de fora DE PROPÓSITO: é o que
// mantém "Demaquilante para os olhos" como limpeza (recebe demaquilante, não creme de olhos).
const OLHOS_LABELS = new Set(['Tratamento', 'Cuidado', 'Hidratação'])
//
// RANQUEAMENTO — dívida conhecida: ~75 das ~225 ocorrências de passo de olhos no banco
// pedem CAFEÍNA ("Cafeína + Niacinamida", "Cafeína + Peptídeos"), e só 4 dos 15 produtos
// da categoria têm `cafeina` em ativos_principais. O `stepIntent` não conhece 'cafeina',
// então o nudge de ordenação cai em niacinamida (7 produtos) e peptideos (6) — aceitável,
// mas não é o que o passo pede. Ensinar 'cafeina' ao stepIntent ficou FORA deste bloco de
// propósito: stepIntent é caminho compartilhado por TODAS as categorias, e mexer nele
// mudaria o ranqueamento de passos que não são de olhos.

// ─────────────────────────────────────────────────────────────────────────────
// Mapas PT → código (perfil da usuária → vocabulário da tabela produtos)
// ─────────────────────────────────────────────────────────────────────────────
const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

// Mapa 1 — concerns do onboarding (rótulos PT) → código produtos.concerns.
// 'Olheiras' e 'Outro' não têm código → ignorados graciosamente.
const CONCERN_LABEL_TO_CODE: Record<string, string> = {
  'acne/espinhas': 'acne',
  'manchas': 'manchas',
  'cravos': 'cravos',
  'oleosidade': 'oleosidade',
  'rugas': 'rugas',
  'poros dilatados': 'poros',
  'ressecamento': 'ressecamento',
  'textura irregular': 'textura',
}

// Mapa 2 — tipo de pele (label capitalizado) → código produtos.tipos_pele.
const SKIN_TYPE_TO_CODE: Record<string, string> = {
  'oleosa': 'oleosa', 'seca': 'seca', 'mista': 'mista', 'normal': 'normal',
}

// Mapa 4 — keyword em allergy_description → código alergeno. NA DÚVIDA, CORTA
// (segurança > completude): se qualquer keyword casar, o produto com esse alérgeno é removido.
// 'acido' genérico foi propositalmente removido de aha_bha p/ não cortar ácido hialurônico.
const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  fragrancia:       ['fragr', 'perfum', 'aroma'],
  // aha_bha: por ingrediente em _shared/motor/reacoes.ts (23/nov/2026), não por palavra.
  oleos_essenciais: ['oleo essencial', 'oleos essenciais', 'essential oil'],
  vitamina_c:       ['vitamina c', 'vit c', 'ascorbico'],
  centella:         ['centella', 'cica', 'gotu kola'],
  alcool:           ['alcool', 'alcohol'],
  niacinamida_alta: ['niacinamida', 'niacin', 'vitamina b3'],
  propolis:         ['propolis', 'propole'],
  retinoides:       ['retino', 'tretinoina', 'retinal', 'adapaleno', 'vitamina a', 'vitacid', 'vitaminacid', 'vitanol', 'differin', 'epiduo'],
}

// Os mesmos alérgenos, escritos em inglês (descrição em inglês; só com en = true).
const ALLERGEN_KEYWORDS_EN: Record<string, string[]> = {
  fragrancia:       ['fragrance', 'perfume', 'scent'],
  oleos_essenciais: ['essential oil'],
  vitamina_c:       ['vitamin c', 'ascorbic'],
  centella:         ['centella', 'cica', 'gotu kola'],
  alcool:           ['alcohol'],
  niacinamida_alta: ['niacinamide', 'niacin', 'vitamin b3'],
  propolis:         ['propolis'],
  retinoides:       ['retino', 'tretinoin', 'retinal', 'adapalene', 'vitamin a', 'retin-a', 'differin', 'epiduo'],
}

function allergenCutCodes(allergyDescription: string | null | undefined, en = false): string[] {
  if (!allergyDescription) return []
  const t = norm(allergyDescription)
  const cut = new Set<string>()
  for (const [code, kws] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (kws.some((k) => t.includes(k))) cut.add(code)
    if (en && (ALLERGEN_KEYWORDS_EN[code] ?? []).some((k) => t.includes(k))) cut.add(code)
  }
  return [...cut]
}

// Enriquecimento pelo scan (skin_scans.full_result) → códigos produtos.concerns
// (cobre vermelhidao_rosacea / barreira_comprometida / cicatrizes que o onboarding não captura).
function scanConcernCodes(scan: any): string[] {
  if (!scan || typeof scan !== 'object') return []
  const c = new Set<string>()
  if (scan.rosacea?.present === true) c.add('vermelhidao_rosacea')
  if (scan.barrier_status && scan.barrier_status !== 'integra') c.add('barreira_comprometida')
  if (scan.cicatrizes?.present === true) c.add('cicatrizes')
  if (scan.pigmentacao?.present === true) c.add('manchas')
  if (scan.acne?.present === true) c.add('acne')
  if (scan.envelhecimento?.present === true) c.add('rugas')
  if (scan.skin_hydration === 'desidratada') c.add('ressecamento')
  const brilho = norm(scan.brilho_sebaceo?.intensity ?? '')
  if (brilho.includes('alta') || brilho.includes('moderada') || brilho.includes('intens')) c.add('oleosidade')
  const poros = norm(scan.textura_poros?.pore_visibility ?? '')
  if (poros.includes('dilatad') || poros.includes('visiv') || poros.includes('alto') || poros.includes('alta')) c.add('poros')
  const textura = norm(scan.textura_poros?.texture ?? '')
  if (textura.includes('irregular') || textura.includes('aspera') || textura.includes('rugos')) c.add('textura')
  return [...c]
}

function resolveSkinTypeCode(tipoPele: string | null | undefined, scan: any): string | null {
  const direct = SKIN_TYPE_TO_CODE[norm(tipoPele ?? '')]
  if (direct) return direct
  // 'Não sei' (ou vazio) → cai no que o scan detectou.
  const seb = norm(scan?.skin_type_sebaceous ?? '')
  if (SKIN_TYPE_TO_CODE[seb]) return SKIN_TYPE_TO_CODE[seb]
  const det = norm(scan?.skin_type_detected ?? '')
  for (const code of Object.keys(SKIN_TYPE_TO_CODE)) {
    if (det.includes(code)) return code
  }
  return null // indefinido → sem gate de tipo de pele (generoso)
}

// Ativo-alvo de um passo de TRATAMENTO (só aplicado quando classifyStep = 'Tratamento').
// Detector ORDENADO sobre name+ingredient. Retorna:
//   kind 'eye'     → passo de olhos/olheiras (sem produto de olhos no catálogo) → OMITIR em silêncio
//   kind 'unknown' → tratamento com ativo que não temos (BPO, bakuchiol, thiamidol, clindamicina) → sem_produto
//   kind 'known'   → ativo reconhecido; `codes` = ativos_principais que satisfazem o gate.
//                    AHA é CLASSE (mandélico/glicólico/láctico/aha/pha se substituem). BHA e azelaico são EXATOS.
type Target = { kind: 'eye' | 'unknown' | 'known'; label?: string; codes?: string[] }
function detectTargetActive(name: string, ingredient: string, en = false): Target {
  const t = norm(`${name} ${ingredient}`)
  const has0 = (...ks: string[]) => ks.some((k) => t.includes(k))
  // Listas entre colchetes: termos em inglês, só com en = true (mesma ordem de prioridade).
  const has = (...ks: (string | string[])[]) => has0(...ks.flatMap((k) => (Array.isArray(k) ? (en ? k : []) : [k])))
  // Olhos / olheiras → omitir silenciosamente (regra de olheiras).
  if (has('olheira', 'periocular', 'area dos olhos', 'contorno dos olhos', 'para os olhos', 'para olhos', EN_OLHOS)) return { kind: 'eye' }
  // Bakuchiol: NUNCA vira retinoide (retinol é contraindicado em gestante) → sem produto.
  if (has('bakuchiol')) return { kind: 'unknown', label: 'bakuchiol' }
  // Retinoides → retinol (único do catálogo).
  if (has('retinol', 'retinal', 'retinaldeido', 'tretinoina', 'retinoide', 'adapaleno', ' hpr', 'hidroxipinacolona', ['tretinoin', 'retinoid', 'adapalene', 'hydroxypinacolone'])) return { kind: 'known', label: 'retinoide', codes: ['retinol'] }
  // Azelaico — EXATO (não entra na classe AHA).
  if (has('azelaico', 'azelaic')) return { kind: 'known', label: 'azelaico', codes: ['acido_azelaico'] }
  // BHA / salicílico — EXATO (não vaza para AHA).
  if (has('salicilico', ' bha', 'betaidroxi', ' lha', ['salicylic', 'beta hydroxy', 'beta-hydroxy'])) return { kind: 'known', label: 'bha', codes: ['acido_salicilico'] }
  // AHA — CLASSE: mandélico/glicólico/láctico/aha/pha satisfazem uns aos outros.
  if (has('mandelico', 'glicolico', 'lactico', 'latico', ' aha', ' pha', 'esfoliante quimico', 'esfoliacao quimica', ['mandelic', 'glycolic', 'lactic', 'gluconolactone', 'chemical exfoliant', 'alpha hydroxy', 'alpha-hydroxy'])) return { kind: 'known', label: 'aha', codes: ['acido_mandelico', 'acido_glicolico', 'aha', 'pha'] }
  // Tranexâmico — EXATO.
  if (has('tranexamico', ['tranexamic'])) return { kind: 'known', label: 'tranexamico', codes: ['acido_tranexamico'] }
  // Niacinamida (pega 'niacinamide' EN também).
  if (has('niacinamid')) return { kind: 'known', label: 'niacinamida', codes: ['niacinamida'] }
  // Peptídeos.
  if (has('peptide', 'peptideo')) return { kind: 'known', label: 'peptideos', codes: ['peptideos'] }
  // Calmante / centella / pantenol.
  if (has('centella', 'cica ', 'pantenol', 'calmante', 'madecassoside', ['panthenol', 'soothing', 'calming'])) return { kind: 'known', label: 'centella', codes: ['centella'] }
  // PDRN.
  if (has('pdrn')) return { kind: 'known', label: 'pdrn', codes: ['pdrn'] }
  // Mucina de caracol.
  if (has('mucina', 'snail', 'caracol', ['mucin'])) return { kind: 'known', label: 'mucina', codes: ['mucina_de_caracol'] }
  // Ácido hialurônico (sérum de hidratação).
  if (has('hialuronico', 'hialuronato', ['hyaluronic', 'hyaluronate'])) return { kind: 'known', label: 'hialuronico', codes: ['acido_hialuronico'] }
  // Vitamina C / antioxidante — POR ÚLTIMO ('antioxidante' é amplo; ativos específicos vêm antes).
  if (has('vitamina c', 'vit c', 'ascorb', 'antioxidante', ['vitamin c', 'antioxidant'])) return { kind: 'known', label: 'vitamina_c', codes: ['vitamina_c'] }
  // Tratamento com ativo que não mapeamos (peróxido de benzoíla, thiamidol, clindamicina...).
  return { kind: 'unknown' }
}

const SEM_PRODUTO_MSG = 'Ainda não temos um produto no catálogo para este passo.'

// Copy mínima determinística a partir dos dados do produto — usada SEMPRE que a IA
// não devolver copy. NUNCA salvar string vazia (regra dura).
const ativoLegivel = (a: string) => (a ?? '').replace(/_/g, ' ').replace(/\bacido\b/g, 'ácido')
function synthCopy(p: any, en = false): string {
  if (!p) return en ? 'A great pick for your routine.' : 'Boa opção para a sua rotina.'
  const ativo = Array.isArray(p.ativos_principais) && p.ativos_principais[0] ? (en ? ativoLegivelEn(p.ativos_principais[0]) : ativoLegivel(p.ativos_principais[0])) : ''
  const para = (p.ideal_para || '').trim()
  let s = ativo ? (en ? `${p.marca} with ${ativo}` : `${p.marca} com ${ativo}`) : `${p.marca} ${p.nome}`
  if (para) s += ` — ${para}`
  s = s.trim()
  s = s.charAt(0).toUpperCase() + s.slice(1)
  return s.length > 160 ? s.slice(0, 159).trimEnd() + '…' : s
}

// PREFERÊNCIA de intenção do passo (nudge de ranqueamento, NUNCA corte). Genérico p/
// qualquer categoria — usado para desempatar passos-irmãos da mesma categoria staple
// (ex.: "Hidratante Leve" vs "Hidratante com Ceramidas"). Retorna códigos de
// ativos_principais preferidos + se o passo pede textura leve.
function stepIntent(name: string, ingredient: string, en = false): { codes: string[]; light: boolean } {
  const t = norm(`${name} ${ingredient}`)
  // Inglês (só com en = true): os mesmos ativos/texturas com o nome em inglês.
  const e = (...ks: string[]) => en && ks.some((k) => t.includes(k))
  const codes = new Set<string>()
  const add = (cond: boolean, ...cs: string[]) => { if (cond) cs.forEach((c) => codes.add(c)) }
  add(t.includes('ceramida') || e('ceramide'), 'ceramidas')
  add(t.includes('hialuron') || e('hyaluron'), 'acido_hialuronico')
  add(t.includes('niacinamid'), 'niacinamida')
  add(t.includes('salicilico') || t.includes(' bha') || e('salicylic'), 'acido_salicilico')
  add(t.includes('glicolico') || e('glycolic'), 'acido_glicolico', 'aha')
  add(t.includes('mandelico') || e('mandelic'), 'acido_mandelico', 'aha')
  add(t.includes(' aha') || t.includes(' pha'), 'aha', 'pha')
  add(t.includes('centella') || t.includes('cica ') || t.includes('pantenol') || t.includes('calmante') || t.includes('madecass') || e('panthenol', 'soothing', 'calming'), 'centella', 'pantenol')
  add(t.includes('propolis'), 'propolis')
  add(t.includes('mucina') || t.includes('snail') || t.includes('caracol'), 'mucina_de_caracol')
  add(t.includes('tea tree') || t.includes('melaleuca'), 'tea_tree')
  add(t.includes('esqualano') || t.includes('squalane'), 'esqualano')
  add(t.includes('vaselina') || t.includes('petrolato') || e('petrolatum', 'vaseline'), 'petrolato')
  const light = e('light', 'lightweight') || t.includes('leve') || t.includes('gel') || t.includes('oil-free') || t.includes('oil free') ||
    t.includes('oilfree') || t.includes('matte') || t.includes('fluido') || t.includes('aquoso') || t.includes('livre de oleo')
  return { codes: [...codes], light }
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenAI (mesmo padrão do generate-protocol: gpt-5.4-mini, json_object, retry 3x)
// ─────────────────────────────────────────────────────────────────────────────
async function callOpenAI(systemPrompt: string, userPrompt: string, uid: string | null = null): Promise<any> {
  let lastErr: unknown = null
  for (let attempt = 1; attempt <= 3; attempt++) {
    const t0 = Date.now()
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
      },
      body: JSON.stringify({
        model: 'gpt-5.4-mini',
        // gpt-5.4-mini (out/2026, era gpt-4.1-mini): o teto inclui o raciocínio — com
        // 4096 a escolha podia voltar cortada. NÃO baixar.
        max_completion_tokens: 16000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
    if (!res.ok) {
      const body = await res.text()
      lastErr = new Error(`OpenAI ${res.status}: ${body}`)
      if ((res.status === 500 || res.status === 503) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 2000))
        continue
      }
      throw lastErr
    }
    const data = await res.json()
    // Custo em `ia_custos`, em segundo plano (não atrasa a resposta).
    registrarChatOpenAI('recomendar-produtos', 'gpt-5.4-mini', data, { userId: uid, duracaoMs: Date.now() - t0 })
    const content = data?.choices?.[0]?.message?.content ?? ''
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')
    if (start === -1 || end === -1) throw new Error('OpenAI: resposta sem JSON')
    return JSON.parse(content.slice(start, end + 1))
  }
  throw lastErr ?? new Error('OpenAI: falha desconhecida')
}

// ─────────────────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const corpo = await req.json().catch(() => ({}))
    const { scan_id, regenerate } = corpo
    // Idioma do celular (etapa 3 da tradução). Sem o campo (app antigo) → português.
    const idioma = paraIdioma(corpo?.idioma)
    const en = idioma === 'en'

    // Segurança (08/nov/2026): só com sessão válida, e a conta é sempre a do token. O
    // `user_id` que o app ainda manda no corpo é ignorado.
    const auth = req.headers.get('authorization') ?? ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    const sessao = token ? await verifyJWT(token) : null
    if (!sessao?.sub) {
      console.warn('RECOMENDAR_RECUSADO', JSON.stringify({ motivo: 'sem-sessao' }))
      return json({ error: 'Unauthorized' }, 401)
    }
    const user_id = sessao.sub
    const bloqueio = await travaAssinatura(user_id, 'recomendar-produtos')
    if (bloqueio) return bloqueio

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    // Motor da rotina v2 (nov/2026): produtos por ATIVO, casa primeiro, orçamento como
    // preferência e a Minha rotina já com produto. Só para quem `usa_motor_novo` libera.
    // Falha inesperada → segue no caminho antigo.
    if (await usaMotorNovo(supabase, user_id)) {
      try {
        const r = await montarProdutosV2(supabase, user_id, { scanId: scan_id ?? null, regenerate: regenerate === true, idioma, loteId: typeof corpo?.lote_id === 'string' ? corpo.lote_id : null })
        return json({ recomendacao: r.recomendacao, ...(('cached' in r && r.cached) ? { cached: true } : {}) })
      } catch (e: any) {
        if (e?.status === 404 || e?.status === 409) return json({ error: String(e.message) }, e.status)
        console.error('MOTOR_V2_PRODUTOS_FALHOU', String(e))
      }
    }

    // ── Guarda "gerar uma vez" ────────────────────────────────────────────────
    const { data: existing } = await supabase
      .from('recomendacoes_produtos')
      .select('recomendacao, scan_id, created_at')
      .eq('user_id', user_id)
      .maybeSingle()
    // `regenerate` (regeneração no 1º scan in-app): pula o guard e sobrescreve a linha,
    // para as recomendações baterem com o protocolo novo. Muda a regra "gera uma vez" —
    // intencional: recomendação apontando para passo que não existe mais é pior que uma nova.
    if (existing && !regenerate) {
      return json({ recomendacao: existing.recomendacao, cached: true })
    }

    // ── Busca perfil + scan + protocolo (todos já persistidos no disparo) ─────
    const { data: user } = await supabase
      .from('users')
      .select('tipo_pele, concerns, dor_principal, isotretinoina, allergy_type, allergy_description, pregnancy_status, skincare_routine_description')
      .eq('id', user_id)
      .maybeSingle()
    if (!user) return json({ error: 'usuária não encontrada' }, 404)

    let scanQuery = supabase.from('skin_scans').select('id, full_result').eq('user_id', user_id)
    scanQuery = scan_id ? scanQuery.eq('id', scan_id) : scanQuery.order('created_at', { ascending: false }).limit(1)
    const { data: scanRows } = await scanQuery
    const scanRow = Array.isArray(scanRows) ? scanRows[0] : scanRows
    const scan = scanRow?.full_result ?? null
    const resolvedScanId = scanRow?.id ?? scan_id ?? null

    let protoQuery = supabase
      .from('protocolos')
      .select('rotina_am, rotina_pm, skin_scan_id, updated_at')
      .eq('user_id', user_id)
      .order('updated_at', { ascending: false })
      .limit(1)
    const { data: protoRows } = await protoQuery
    const proto = Array.isArray(protoRows) ? protoRows[0] : protoRows
    if (!proto) return json({ error: 'protocolo ainda não disponível' }, 409)

    // ── Perfil normalizado ───────────────────────────────────────────────────
    const skinTypeCode = resolveSkinTypeCode(user.tipo_pele, scan)
    const onboardingConcerns = (user.concerns ?? [])
      .map((l: string) => CONCERN_LABEL_TO_CODE[norm(l)])
      .filter(Boolean)
    const concernCodes = [...new Set<string>([...onboardingConcerns, ...scanConcernCodes(scan)])]
    const cutCodes = allergenCutCodes(user.allergy_description, en)
    const reacoes = lerReacoes(user.allergy_description)
    const isSensitive = user.allergy_type === 'sensitive'
    // "Tentando engravidar" entra no MESMO filtro de gestação e amamentação (04/nov/2026) — como
    // na generate-protocol, na Minha rotina e nos avisos de produto. ⚠️ Só vale depois do deploy.
    // 14/dez/2026: sem resposta de gravidez conta como gestante (perfil incompleto; a regra do banco,
    // migration 20261231310000, e do motor, `_shared/motor/perfil.ts`).
    const isPregnant = ['pregnant', 'breastfeeding', 'trying'].includes(String(user.pregnancy_status ?? ''))
      || String(user.pregnancy_status ?? '').trim() === ''

    // ── Passos únicos do protocolo (AM+PM), dedupe por nome ───────────────────
    type Step = { name: string; ingredient: string; categoria: string; label: string; periodos: Set<string> }
    const stepsByName = new Map<string, Step>()
    const collect = (arr: any[], periodo: 'am' | 'pm') => {
      for (const raw of arr ?? []) {
        const name = (raw?.name ?? '').trim()
        const ingredient = (raw?.ingredient ?? '').trim()
        if (!name) continue
        const { category, icon } = classifyStep(name, ingredient, en)
        // Olhos resolve ANTES do mapa de categorias e cobre os três caminhos de uma vez.
        // `category` (o label) NÃO muda: é ele que a tela exibe e tem que bater com a Rotina.
        const cat = (OLHOS_LABELS.has(category) && isOlhos(name, ingredient, en))
          ? 'olhos'
          : categoriaProduto(category, icon)
        if (!cat) continue // 'Cuidado' / não reconhecido → omite o passo
        const key = norm(name)
        const found = stepsByName.get(key)
        if (found) { found.periodos.add(periodo); continue }
        stepsByName.set(key, { name, ingredient, categoria: cat, label: category, periodos: new Set([periodo]) })
      }
    }
    collect(proto.rotina_am, 'am')
    collect(proto.rotina_pm, 'pm')
    const steps = [...stepsByName.values()]

    // ── Filtro SQL de elegibilidade (generoso) + corte de alérgeno + GATE de ativo ──
    const overlaps = (a: string[] | null | undefined, b: string[]) =>
      Array.isArray(a) && a.some((x) => b.includes(x))

    const isLight = (p: any) => {
      const i = norm(p.intensidade ?? '')
      return i.includes('suave') || i.includes('leve')
    }
    // Ranqueia por: PREFERÊNCIA de intenção do passo (nudge, opcional) → overlap de concern
    // (generoso: prioriza, não filtra) → favorece sensível. A preferência é só ordenação.
    const rank = (arr: any[], pref?: { codes: string[]; light: boolean }) => arr
      .map((p) => ({
        p,
        prefHit: pref ? ((overlaps(p.ativos_principais, pref.codes) ? 2 : 0) + (pref.light && isLight(p) ? 1 : 0)) : 0,
        concernHits: (p.concerns ?? []).filter((c: string) => concernCodes.includes(c)).length,
        sens: isSensitive && p.indicado_pele_sensivel ? 1 : 0,
      }))
      .sort((a, b) => (b.prefHit - a.prefHit) || (b.concernHits - a.concernHits) || (b.sens - a.sens))
      .map((x) => x.p)

    // Pool elegível de uma categoria; `gateCodes` exige ativo-alvo (só Tratamento);
    // `pref` reordena por intenção do passo (staples com passos-irmãos).
    // Régua da nota (dez/2026, só com a chave `nota_regua_config`): a MESMA nota do scan decide
    // quem entra (≥ 75) e a ordem do pool. Falhou → segue sem a régua.
    let regua: { estante: any[]; memorias: any[] } | null = null
    if (await usaRegua(user_id)) {
      try {
        const [estante, { data: mems }] = await Promise.all([
          estanteTenho(supabase, user_id),
          supabase.from('coach_memories').select('type, value').eq('user_id', user_id).eq('is_active', true),
        ])
        regua = { estante, memorias: mems ?? [] }
      } catch (e) { console.error('REGUA_FALHOU', String(e)) }
    }
    // Nota de cada produto que passou pela régua: vai salva junto do produto (C1/C2, dez/2026).
    const notasSalvas = new Map<string, { nota: number; notaParaOrdem?: number }>()
    const comRegua = async (ordem: any[]) => {
      if (!regua) return ordem
      try {
        const listas = await listasDoCatalogo(supabase, ordem.map((p) => p.id))
        const notas = notasDoCatalogo(ordem, listas, { onboarding: user, scan, memorias: regua.memorias }, regua.estante)
        for (const [id, r] of notas) notasSalvas.set(id, r)
        // Sem o teto de 90 do "comece devagar" na ordem (11/dez/2026), igual ao motor v2.
        return pelaRegua(ordem, new Map([...notas].map(([id, r]) => [id, r.notaParaOrdem ?? r.nota])))
      } catch (e) { console.error('REGUA_FALHOU', String(e)); return ordem }
    }

    const poolFor = async (categoria: string, gateCodes?: string[], pref?: { codes: string[]; light: boolean }) => {
      let q = supabase
        .from('produtos')
        .select('id, marca, nome, categoria, ativos_principais, tipos_pele, concerns, alergenos, ideal_para, intensidade, indicado_pele_sensivel, seguro_gestante, porque_e_especial')
        .eq('ativo', true)
        .eq('categoria', categoria)
      if (skinTypeCode) q = q.contains('tipos_pele', [skinTypeCode]) // gate suave: quase todos listam 3–4 tipos
      if (isPregnant) q = q.eq('seguro_gestante', true)
      const { data: prods } = await q
      let elig = (prods ?? []).filter((p) => !overlaps(p.alergenos, cutCodes)) // corte DURO de alérgeno
        // Reação por ingrediente (23/nov/2026): glicólico leve não tira BHA/PHA/lático suave.
        .filter((p) => avaliarProduto({ codigos: p.ativos_principais, alergenos: p.alergenos, texto: p.nome, intensidade: p.intensidade }, reacoes)?.tipo !== 'bloqueia')
      if (gateCodes) elig = elig.filter((p) => overlaps(p.ativos_principais, gateCodes)) // GATE de ingrediente
      return await comRegua(rank(elig, pref))
    }

    // Resolve cada passo → 'ia' (vai pra IA), 'sem_produto' (mensagem honesta) ou omitido (nem entra).
    type Resolved =
      | { kind: 'ia'; step: Step; produtos: any[]; iaIndex: number }
      | { kind: 'sem_produto'; step: Step; ingrediente_alvo: string }
    const resolved: Resolved[] = []
    let iaCounter = 0
    // Quantos passos caem em cada categoria de produto (p/ decidir se há passos-irmãos).
    const catCount = new Map<string, number>()
    for (const s of steps) catCount.set(s.categoria, (catCount.get(s.categoria) ?? 0) + 1)

    for (const step of steps) {
      const pref = stepIntent(step.name, step.ingredient, en) // preferência de intenção (nudge)
      // `olhos` é STAPLE (sem gate), mesmo classificando como 'Tratamento': o gate existe
      // para o colapso de escolha num pool de 70 séruns; com 15 produtos numa categoria
      // própria ele só produziria pool vazio (aha/bha/tranexamico/azelaico = 0 produtos),
      // e pool vazio em Tratamento vira card `sem_produto` VISÍVEL — pior que o silêncio.
      if (step.label === 'Tratamento' && step.categoria !== 'olhos') {
        // Só passos de Tratamento são gateados por ingrediente.
        const target = detectTargetActive(step.name, step.ingredient, en)
        // Inalcançável desde que 'olhos' virou staple (as keywords de isOlhos cobrem as
        // deste branch). Mantido como rede: se os dois vocabulários divergirem, o passo
        // volta a ser omitido em silêncio em vez de cair no pool errado.
        if (target.kind === 'eye') continue
        if (target.kind === 'unknown') { resolved.push({ kind: 'sem_produto', step, ingrediente_alvo: step.ingredient }); continue }
        const elig = await poolFor(step.categoria, target.codes, pref) // gate pelo ativo-alvo
        // Ativo-alvo conhecido e nada casou (não existe ou tudo cortado por alergia/gestante) → sem_produto honesto.
        if (elig.length === 0) { resolved.push({ kind: 'sem_produto', step, ingrediente_alvo: step.ingredient }); continue }
        resolved.push({ kind: 'ia', step, produtos: elig, iaIndex: iaCounter++ })
      } else {
        // Staples (limpeza/tonico/hidratante/oclusivo/protetor) e 'Barreira' → SEM gate.
        // Nudge por intenção só quando há passos-irmãos na mesma categoria (desempate).
        const sibling = (catCount.get(step.categoria) ?? 0) > 1
        const elig = await poolFor(step.categoria, undefined, sibling ? pref : undefined)
        if (elig.length === 0) continue // lacuna estrutural → omite em silêncio (sem mensagem, NUNCA sem_produto em staple)
        resolved.push({ kind: 'ia', step, produtos: elig, iaIndex: iaCounter++ })
      }
    }

    const iaSteps = resolved.filter((r): r is Extract<Resolved, { kind: 'ia' }> => r.kind === 'ia')

    if (resolved.length === 0) {
      // Nada a recomendar: salva vazio (mantém a guarda de "gerar uma vez") e retorna.
      await supabase.from('recomendacoes_produtos')
        .upsert({ user_id, scan_id: resolvedScanId, recomendacao: [] }, { onConflict: 'user_id', ignoreDuplicates: !regenerate })
        .select().maybeSingle()
      return json({ recomendacao: [], empty: true })
    }

    // ── Camada de IA: escolhe 1–3 por passo, marca principal, escreve copy ────
    const systemPrompt = `Você é uma dermatologista consultora brasileira. Sua tarefa é montar a lista de produtos recomendados para a usuária, passo a passo, escolhendo APENAS dentro do conjunto de produtos elegíveis que já passaram por um filtro de segurança. Toda saída em português brasileiro.

REGRAS INVIOLÁVEIS:
1. Para cada passo, escolha de 1 a 3 produtos SOMENTE da lista "produtos_elegiveis" daquele passo. NUNCA invente produto nem use um id que não esteja na lista. Use exatamente o "produto_id" fornecido.
2. Marque EXATAMENTE 1 produto como principal (o melhor para ela naquele passo). Os demais são alternativas.
3. Traga de 1 a 3 produtos por passo. Quando o pool tiver alternativas genuinamente boas e DISTINTAS entre si, PREFIRA trazer 2 ou 3 (1 principal + 1–2 alternativas) para a usuária ter opções na tela. Não force: se só houver 1 produto realmente adequado, traga 1 — e jamais inclua um produto ruim ou redundante só para chegar a 3.
4. NÃO recomende um produto que a usuária já disse usar (ver "ja_usa"). Compare por marca e nome.
5. Incompatibilidade: dentro de um mesmo passo, não coloque um produto com GHK-Cu / cobre (ex.: linhas "PDRN", "Medicube") junto de vitamina C ou de ácidos/AHA/BHA. Se o passo é de vitamina C ou ácido, evite produtos de cobre/GHK-Cu.
6. Se a usuária é sensível, prefira produtos com "indicado_pele_sensivel": true e intensidade suave.
7. "copy": uma frase curta (máx ~18 palavras), pessoal, em pt-BR, dizendo por que ESTE produto combina com ELA — cite o tipo de pele, um concern real dela ou um ativo. Nada genérico. Não repita a copy entre produtos.

Responda SOMENTE com JSON no formato:
{ "passos": [ { "index": <número do passo>, "produtos": [ { "produto_id": "<uuid>", "principal": true|false, "copy": "<frase>" } ] } ] }`

    const perfil = {
      tipo_pele: skinTypeCode ?? 'indefinido',
      concerns: concernCodes,
      sensivel: isSensitive,
      gestante_ou_lactante: isPregnant,
      alergia_descricao: user.allergy_description ?? null,
      ja_usa: user.skincare_routine_description ?? null,
    }
    const passosInput = iaSteps.map((e) => ({
      index: e.iaIndex,
      passo: e.step.name,
      // Rótulo p/ a IA. Em olhos, `label` seria 'Hidratação'/'Tratamento' e induziria copy
      // de produto facial ("ótimo hidratante para você") sobre um creme de olhos.
      // NÃO afeta o JSON salvo nem a tela: a exibição continua vindo de `step.label`.
      categoria: e.step.categoria === 'olhos' ? 'Olhos' : e.step.label,
      ingrediente_alvo: e.step.ingredient,
      produtos_elegiveis: e.produtos.map((p: any) => ({
        produto_id: p.id,
        marca: p.marca,
        nome: p.nome,
        ativos: p.ativos_principais,
        trata: p.concerns,
        intensidade: p.intensidade,
        sensivel_ok: p.indicado_pele_sensivel,
        ideal_para: p.ideal_para,
      })),
    }))
    // Nos passos de tratamento o pool já vem pré-filtrado pelo ativo que o passo pede;
    // basta escolher e ranquear dentro dele.
    const userPrompt = `PERFIL DA USUÁRIA:\n${JSON.stringify(perfil, null, 2)}\n\nPASSOS E PRODUTOS ELEGÍVEIS (já compatíveis com o ativo que cada passo pede):\n${JSON.stringify(passosInput, null, 2)}`

    // Só chama a IA se houver passos com produto. (Pode haver só passos sem_produto.)
    // Inglês: o mesmo pedido + a instrução de idioma no fim (só a copy é texto para ela).
    const systemPromptIdioma = en
      ? systemPrompt + '\n\nLANGUAGE — OVERRIDES THE OUTPUT LANGUAGE ABOVE: the user reads the app in English. Write every "copy" in natural American English, warm and personal (same rules: short, ~18 words, specific to her). Keep the JSON format and the ids exactly as specified.'
      : systemPrompt
    const aiOut = iaSteps.length > 0 ? await callOpenAI(systemPromptIdioma, userPrompt, user_id) : { passos: [] }

    // ── Validação: só ids elegíveis, exatamente 1 principal, 1–3 por passo ───
    const aiByIndex = new Map<number, any>()
    for (const p of (aiOut?.passos ?? [])) {
      if (typeof p?.index === 'number') aiByIndex.set(p.index, p)
    }

    // Monta na ORDEM original dos passos; sem_produto vira entrada honesta (sem IA).
    const recomendacao: any[] = []
    const byId = (pool: any[], id: string) => pool.find((p) => p.id === id)
    // Principais já usados por categoria de produto → desempate entre passos-irmãos.
    const usedPrincipalByCat = new Map<string, Set<string>>()

    for (const r of resolved) {
      const periodo = [...r.step.periodos].sort().join('+') // 'am' | 'pm' | 'am+pm'
      if (r.kind === 'sem_produto') {
        recomendacao.push({
          categoria: r.step.label,
          passo: r.step.name,
          periodo,
          ingrediente_alvo: r.ingrediente_alvo,
          produtos: [],
          sem_produto: true,
          motivo: en ? SEM_PRODUTO_EN : SEM_PRODUTO_MSG,
        })
        continue
      }
      const cat = r.step.categoria
      const used = usedPrincipalByCat.get(cat) ?? new Set<string>()
      const eligibleIds = new Set(r.produtos.map((p: any) => p.id))
      let list = (aiByIndex.get(r.iaIndex)?.produtos ?? [])
        .filter((x: any) => eligibleIds.has(x?.produto_id))
        .slice(0, 3)
        .map((x: any) => ({
          produto_id: x.produto_id,
          principal: x.principal === true,
          copy: typeof x.copy === 'string' ? x.copy.trim() : '',
        }))

      // Fallback: IA não retornou nada válido → usa o 1º elegível (já ranqueado por
      // intenção/gate/concern; nos Tratamentos já é o ingrediente certo).
      if (list.length === 0) list = [{ produto_id: r.produtos[0].id, principal: true, copy: '' }]

      // Garante EXATAMENTE 1 principal.
      if (list.filter((x: any) => x.principal).length !== 1) {
        list.forEach((x: any, idx: number) => { x.principal = idx === 0 })
      }

      // Desempate entre passos-irmãos da mesma categoria: se o principal já foi usado
      // por um passo anterior, troca pelo melhor elegível ainda não usado (o pool já vem
      // ranqueado pela intenção deste passo). Só troca se houver alternativa distinta.
      const principal = list.find((x: any) => x.principal)!
      if (used.has(principal.produto_id)) {
        const alt = r.produtos.find((p: any) => !used.has(p.id) && !list.some((x: any) => x.produto_id === p.id))
        if (alt) {
          const others = list
            .filter((x: any) => x.produto_id !== principal.produto_id && x.produto_id !== alt.id)
            .map((x: any) => ({ ...x, principal: false }))
          list = [{ produto_id: alt.id, principal: true, copy: '' }, ...others]
        }
      }

      // Copy NUNCA vazia: se a IA não deu copy (ou trocamos o produto), sintetiza dos dados.
      list = list.map((x: any) => (x.copy && x.copy.length > 0)
        ? x
        : { ...x, copy: synthCopy(byId(r.produtos, x.produto_id), en) })

      used.add(list.find((x: any) => x.principal)!.produto_id)
      usedPrincipalByCat.set(cat, used)

      recomendacao.push({
        categoria: r.step.label,           // rótulo de exibição (bate com a tela Rotina)
        passo: r.step.name,                // nome do passo (desambigua passos de mesma categoria)
        periodo,
        produtos: list.map((x: any) => ({ ...x, ...notaSalva(x.produto_id, notasSalvas) })),
      })
    }

    // ── Salva (on conflict user_id do nothing) e retorna ─────────────────────
    const { data: inserted } = await supabase
      .from('recomendacoes_produtos')
      .upsert({ user_id, scan_id: resolvedScanId, recomendacao }, { onConflict: 'user_id', ignoreDuplicates: !regenerate })
      .select('recomendacao')
      .maybeSingle()

    // Corrida: se outra chamada inseriu primeiro, `inserted` vem null → lê a existente.
    if (!inserted) {
      const { data: row } = await supabase
        .from('recomendacoes_produtos')
        .select('recomendacao')
        .eq('user_id', user_id)
        .maybeSingle()
      return json({ recomendacao: row?.recomendacao ?? recomendacao, cached: true })
    }

    return json({ recomendacao: inserted.recomendacao })
  } catch (err) {
    console.error('[recomendar-produtos] erro:', err)
    return json({ error: String(err instanceof Error ? err.message : err) }, 500)
  }
})
