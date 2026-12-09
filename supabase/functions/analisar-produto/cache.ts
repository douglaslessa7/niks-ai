// Nota estável no scan (09/dez/2026): o mesmo produto, escaneado de novo pela mesma usuária com o
// mesmo perfil, devolve a análise já feita em vez de chamar a IA outra vez. Em 30 dias, 71% dos
// scans repetidos (mesmo produto, mesmo scan de pele) tinham saído com outra nota.
//
// - Chave do produto: marca + nome normalizados, da identificação feita ANTES da análise.
// - Hash do perfil: respostas do perfil que vão para a IA, flags de segurança, reações e o
//   último scan de pele. Mudou qualquer um → análise nova.
// - Validade: 90 dias. A usuária pode pedir análise nova de propósito (`novaAnalise: true`).
// A rotina NÃO entra no hash: a decisão de rotina do resultado guardado é conferida de novo
// contra a rotina de hoje (index.ts).

import { perfilMotor } from '../_shared/motor/perfil.ts'
import { lerReacoes } from '../_shared/motor/reacoes.ts'
import type { ProductContext } from './context.ts'

export const CACHE_DIAS = 90
/** Suba quando a regra da análise mudar a ponto de a nota antiga não valer mais. */
export const CACHE_VERSAO = 1

const norm = (s: unknown) =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()

/** Marca + nome normalizados. Sem marca ou sem nome → null (sem cache). */
export function produtoChave(marca: unknown, nome: unknown): string | null {
  const m = norm(marca)
  const n = norm(nome)
  if (!m || !n) return null
  // A marca repetida no começo do nome ("CeraVe CeraVe Loção") não muda o produto.
  const semMarca = n.startsWith(`${m} `) ? n.slice(m.length + 1) : n
  return `${m}|${semMarca}`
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
  supabase: any, userId: string, chave: string, hash: string, agora = new Date(),
): Promise<ScanGuardado | null> {
  const desde = new Date(agora.getTime() - CACHE_DIAS * 86_400_000).toISOString()
  const { data, error } = await supabase
    .from('product_scans')
    .select('id, resultado, created_at')
    .eq('user_id', userId)
    .eq('produto_chave', chave)
    .eq('perfil_hash', hash)
    .gte('created_at', desde)
    .eq('resultado->>status', 'ok')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) { console.error('analisar-produto: CACHE_BUSCA', error); return null }
  return data ?? null
}

/** Pedido de análise nova de propósito (botão "Analisar de novo" no app). */
export const pediuAnaliseNova = (body: unknown) => (body as any)?.novaAnalise === true
