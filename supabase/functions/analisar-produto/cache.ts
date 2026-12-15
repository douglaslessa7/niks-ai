// Nota estável no scan (09/dez/2026): o mesmo produto, escaneado de novo pela mesma usuária com o
// mesmo perfil, devolve a análise já feita em vez de chamar a IA outra vez. Em 30 dias, 71% dos
// scans repetidos (mesmo produto, mesmo scan de pele) tinham saído com outra nota.
//
// - Chave do produto: marca + palavras do nome normalizadas (sem ordem, com sinônimos; 14/dez),
//   da identificação feita ANTES da análise. A busca acha também a chave antiga.
// - Hash do perfil: respostas do perfil que vão para a IA, flags de segurança, reações e o
//   último scan de pele. Mudou qualquer um → análise nova.
// - Validade: 90 dias. A usuária pode pedir análise nova de propósito (`novaAnalise: true`).
// A rotina NÃO entra no hash: a decisão de rotina do resultado guardado é conferida de novo
// contra a rotina de hoje (index.ts).

import { perfilMotor } from '../_shared/motor/perfil.ts'
import { lerReacoes } from '../_shared/motor/reacoes.ts'
import type { ProductContext } from './context.ts'
import { normMarca, palavraCanonica } from '../_shared/ingredientes.ts'

export const CACHE_DIAS = 90
/** Suba quando a regra da análise mudar a ponto de a nota antiga não valer mais. */
export const CACHE_VERSAO = 1

const norm = (s: unknown) =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()

/** Palavras do nome para a chave: sem acento e pontuação, sem o tamanho da embalagem ("50ml"),
 *  sem a marca repetida no começo, com os sinônimos e sem as palavras vazias, sem repetir e em
 *  ordem alfabética. Ficam, como na chave antiga, o texto entre parênteses e a concentração
 *  ("0,25mg/g", "20%"): "Sérum Anti-Aging (Retinal…)" ≠ "Sérum Anti-Aging (Matrixyl…)". */
export function palavrasDaChave(nome: unknown, marca: unknown): string[] {
  let n = ` ${String(nome ?? '')} `.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:spf|fps)\s*(\d+)/g, 'fps$1')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|l|oz|fl\.? ?oz|g|gr|kg|un|unid|unidades)\b(?!\s*\/)/g, ' ')
  n = norm(n)
  const m = String(marca ?? '')
  for (const pref of [norm(m), norm(normMarca(m))]) if (pref && n.startsWith(`${pref} `)) n = n.slice(pref.length + 1)
  // "Plus" fica: "Vitacid Plus" e "Vitacid" são produtos diferentes (no dicionário, "plus" é vazia).
  return [...new Set(n.split(' ').map((t) => (t === 'plus' ? t : palavraCanonica(t))).filter(Boolean))].sort()
}

/** Marca + nome normalizados. Sem marca ou sem nome → null (sem cache).
 *  14/dez/2026: a ordem das palavras do nome não importa mais, e valem os sinônimos e os
 *  apelidos de marca da tabela de ingredientes (`_shared/ingredientes.ts`): "Serum Niacinamida
 *  Boost NH+" e "NH+ Sérum Niacinamida Boost" são o mesmo produto. */
export function produtoChave(marca: unknown, nome: unknown): string | null {
  const m = normMarca(marca == null ? null : String(marca))
  const palavras = palavrasDaChave(nome, marca)
  if (!m || !palavras.length) return null
  return `${m}|${palavras.join(' ')}`
}

/** A chave de antes de 14/dez/2026 (marca + nome na ordem em que vieram). Só para achar as
 *  análises guardadas com ela nos 90 dias do cache; scans novos gravam a `produtoChave`. */
export function produtoChaveAntiga(marca: unknown, nome: unknown): string | null {
  const m = norm(marca)
  const n = norm(nome)
  if (!m || !n) return null
  // A marca repetida no começo do nome ("CeraVe CeraVe Loção") não muda o produto.
  const semMarca = n.startsWith(`${m} `) ? n.slice(m.length + 1) : n
  return `${m}|${semMarca}`
}

// FPS na chave (dez/2026): a identificação rápida às vezes devolve o nome curto, sem o FPS
// ("Protetor Solar PS-01"), e o mesmo protetor com FPS 60 e FPS 99 caía na mesma chave. O nome
// completo da análise (`resultado.produto.nome`) costuma trazer o FPS: a chave gravada leva o FPS
// dele, e a busca só aceita uma análise guardada cujo FPS seja o mesmo da chave procurada.
const RE_FPS = /\b(?:spf|fps)\s*(\d{1,3})\b/i

/** FPS escrito num nome ("FPS 50", "SPF50", "fps 50+") → 50; sem FPS → null. */
export function fpsDoNome(nome: unknown): number | null {
  const m = RE_FPS.exec(String(nome ?? ''))
  return m ? Number(m[1]) : null
}

/** A chave que vai para `product_scans.produto_chave`: a da identificação; se ela não tem FPS e o
 *  nome completo salvo da análise tem, acrescenta o FPS (na ordem das palavras da chave). */
export function chaveComFps(chave: string | null, nomeCompleto: unknown): string | null {
  if (!chave || fpsDoNome(chave) != null) return chave
  const fps = fpsDoNome(nomeCompleto)
  if (fps == null) return chave
  const i = chave.indexOf('|')
  const palavras = [...new Set([...chave.slice(i + 1).split(' ').filter(Boolean), `fps${fps}`])].sort()
  return `${chave.slice(0, i)}|${palavras.join(' ')}`
}

/** A análise guardada serve para esta chave? O FPS do nome completo salvo tem de ser o da chave
 *  (sem FPS na chave e com FPS no nome salvo = pode ser outro FPS do mesmo produto: não serve). */
export function mesmoFps(chave: string, resultadoGuardado: any): boolean {
  const salvo = fpsDoNome(resultadoGuardado?.produto?.nome)
  return salvo == null || salvo === fpsDoNome(chave)
}

/** As chaves a procurar no cache: a nova e, se for diferente, a antiga. Vazio → sem cache. */
export function chavesDoCache(marca: unknown, nome: unknown): string[] {
  const nova = produtoChave(marca, nome)
  if (!nova) return []
  const antiga = produtoChaveAntiga(marca, nome)
  return antiga && antiga !== nova ? [nova, antiga] : [nova]
}

const REACAO_MEMORIA = /sens[ií]vel|sensibilidade|reativ|reag|rea[cç][aã]o|irrit|ard[eê]ncia|alergi|isotretino|roacutan/i
const TIPOS_REACAO = ['sensitivity', 'product_reaction', 'allergy']

const ordenado = (v: unknown) => Array.isArray(v) ? [...v].map(String).sort() : v ?? null

/** O que da pele e do perfil dela muda a análise (sem a rotina). */
export function perfilParaHash(ctx: ProductContext, idioma: string) {
  const p = (ctx.profile ?? {}) as Record<string, unknown>
  const memorias = (ctx.memories ?? []) as { type?: string; value?: string }[]
  const scan = (ctx.lastScan ?? null) as Record<string, unknown> | null
  const m = perfilMotor(scan, p, memorias)
  return {
    v: CACHE_VERSAO,
    idioma,
    perfil: {
      genero: p.genero ?? null, idade: p.idade ?? null, tipo_pele: p.tipo_pele ?? null,
      concerns: ordenado(p.concerns), dor_principal: p.dor_principal ?? null,
      allergy_type: p.allergy_type ?? null, allergy_description: p.allergy_description ?? null,
      pregnancy_status: p.pregnancy_status ?? null, isotretinoina: p.isotretinoina ?? null,
      sun_exposure: p.sun_exposure ?? null, sunscreen: p.sunscreen ?? null,
      skincare_routine_type: p.skincare_routine_type ?? null,
      skincare_routine_description: p.skincare_routine_description ?? null,
    },
    seguranca: {
      gravida: m.gravida, isotretinoina: m.isotretinoina, amamentando: m.amamentando ?? false,
      barreira: m.barreiraComprometida, rosacea: m.rosacea, alergia: ordenado(m.alergiaCorta),
    },
    // Reação por ingrediente (lida da descrição, como na conferência) e a lista nova da 1.64.
    reacoes: lerReacoes(p.allergy_description),
    reacoes_lista: p.reacoes ?? null,
    memorias_reacao: memorias
      .filter((x) => TIPOS_REACAO.includes(String(x?.type ?? '')) || REACAO_MEMORIA.test(String(x?.value ?? '')))
      .map((x) => `${x.type ?? ''}:${x.value ?? ''}`).sort(),
    scan_pele: scan?.id ?? null,
  }
}

/** JSON com as chaves em ordem (o mesmo objeto sempre dá o mesmo texto). */
function estavel(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estavel).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${estavel((v as any)[k])}`).join(',')}}`
  }
  return JSON.stringify(v ?? null)
}

export async function perfilHash(ctx: ProductContext, idioma: string): Promise<string> {
  const bytes = new TextEncoder().encode(estavel(perfilParaHash(ctx, idioma)))
  const h = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface ScanGuardado { id: string; resultado: any; created_at: string }

/** Último scan da mesma usuária, mesmo produto, mesmo perfil, nos últimos 90 dias, com análise ok. */
export async function buscarNoCache(
  supabase: any, userId: string, chave: string | string[], hash: string, agora = new Date(),
): Promise<ScanGuardado | null> {
  const desde = new Date(agora.getTime() - CACHE_DIAS * 86_400_000).toISOString()
  const chaves = Array.isArray(chave) ? chave : [chave]
  if (!chaves.length) return null
  const { data, error } = await supabase
    .from('product_scans')
    .select('id, resultado, created_at')
    .eq('user_id', userId)
    .in('produto_chave', chaves)
    .eq('perfil_hash', hash)
    .gte('created_at', desde)
    .eq('resultado->>status', 'ok')
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) { console.error('analisar-produto: CACHE_BUSCA', error); return null }
  // A mais recente com o mesmo FPS (as chaves de uma busca vêm do mesmo nome: mesmo FPS).
  return ((data ?? []) as ScanGuardado[]).find((r) => mesmoFps(chaves[0], r.resultado)) ?? null
}

/** Pedido de análise nova de propósito (botão "Analisar de novo" no app). */
export const pediuAnaliseNova = (body: unknown) => (body as any)?.novaAnalise === true
