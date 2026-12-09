// Régua no scan de produto (dez/2026, só para quem cai na chave `nota_regua_config`).
// Roda DEPOIS do conferir.ts: veredito, nota e ressalvas passam a vir da régua
// (_shared/motor/regua.ts); a IA continua com os textos sobre o produto.

// deno-lint-ignore-file no-explicit-any
import { fichaDaLista, fichaEstimada, type Ficha } from '../_shared/motor/ficha.ts'
import { notaRegua, type Historico, type NotaRegua } from '../_shared/motor/regua.ts'
import { textoReacao } from '../_shared/motor/reacoes.ts'
import { MOTIVO_SEGURANCA, MOTIVO_SEGURANCA_EN, NOME_CURTO, NOME_CURTO_EN } from './conferir.ts'
import type { ProductContext } from './context.ts'

export type ListaDoProduto = { inci: string[]; nome: string } | null

/**
 * Ficha do produto escaneado: a lista confirmada pela IA, se houve (com o nome da LINHA da
 * tabela e sem categoria, igual à recomendação: o mesmo produto dá a mesma ficha nos dois);
 * senão os ativos lidos pela IA (estimada).
 */
export function fichaDoScan(result: any, lista: ListaDoProduto): Ficha {
  const p = result?.produto ?? {}
  const nome = String(p.nome ?? '')
  if (lista && lista.inci.length >= 5) return fichaDaLista(lista.inci, lista.nome, null)
  return fichaEstimada({ nome, categoria: p.categoria ?? null, textos: Array.isArray(p.ativos_detectados) ? p.ativos_detectados.map(String) : [] })
}

export function notaDoScan(result: any, ctx: ProductContext, lista: ListaDoProduto, h: Historico, idioma: 'pt' | 'en' = 'pt'): NotaRegua {
  return notaRegua(fichaDoScan(result, lista), {
    onboarding: ctx.profile ?? {}, scan: (ctx.lastScan as any)?.full_result ?? null, memorias: (ctx.memories ?? []) as any,
  }, h, idioma)
}

// Textos novos (PROPOSTOS — aguardam aprovação do produto).
const TEXTO_HIDROQUINONA = 'Este produto tem hidroquinona, que só deve ser usada com receita e acompanhamento. Eu evitaria.'
const TEXTO_HIDROQUINONA_EN = "This product has hydroquinone, which should only be used with a prescription and medical follow-up. I'd skip it."
const TEXTO_LIBERADO = 'Pela composição, este produto pode entrar na sua pele.'
const TEXTO_LIBERADO_EN = 'Based on its ingredients, this product can work for your skin.'

function textoBloqueio(r: NotaRegua, en: boolean): string | null {
  const b = r.bloqueio
  if (!b) return null
  if (b.motivo === 'alergia' && b.reacao) return textoReacao(b.reacao, en)
  if (b.motivo === 'hidroquinona') return en ? TEXTO_HIDROQUINONA_EN : TEXTO_HIDROQUINONA
  const nome = b.ativo ? (en ? NOME_CURTO_EN : NOME_CURTO)[b.ativo] : (en ? 'hydroquinone or kojic acid' : 'hidroquinona ou ácido kójico')
  return (en ? MOTIVO_SEGURANCA_EN : MOTIVO_SEGURANCA)[b.motivo as keyof typeof MOTIVO_SEGURANCA]?.(nome) ?? null
}

/** Põe a nota da régua no resultado. Devolve o que mudou (para o log). */
export function aplicarRegua(resultIn: any, r: NotaRegua, idioma: 'pt' | 'en' = 'pt'): { result: any; mudancas: string[] } {
  const en = idioma === 'en'
  const result = structuredClone(resultIn)
  const mudancas: string[] = []
  const antes = { v: result.veredito, n: result.compatibilidade }
  if (antes.v !== r.veredito) mudancas.push(`regua:veredito:${antes.v}->${r.veredito}`)
  if (antes.n !== r.nota) mudancas.push(`regua:nota:${antes.n}->${r.nota}`)
  result.veredito = r.veredito
  result.compatibilidade = r.nota
  result.ressalvas = r.motivos.map((m) => ({ codigo: m.codigo, texto: m.texto }))
  result.nota_estimada = r.estimada
  result.regua = { versao: r.versao, beneficio: r.beneficio, trata: r.trata, motivos: r.motivos.map((m) => m.codigo), bloqueio: r.bloqueio?.motivo ?? null, protecao: r.protecao }

  const avisos: string[] = Array.isArray(result.avisos) ? result.avisos.map(String) : []
  if (r.veredito === 'evitaria') {
    const t = textoBloqueio(r, en)
    if (antes.v !== 'evitaria' && t) { result.resumo = t; result.explicacao = null }
    if (t && !avisos.includes(t)) avisos.unshift(t)
    result.resultado_esperado_para_voce = null
    result.decisao_rotina = {
      tipo: 'manter_rotina', passo: null, periodo: null, produto_substituivel: null,
      depois_do_passo_id: null, substitui_passo_id: null, dias: null,
      justificativa: result.decisao_rotina?.justificativa ?? null,
    }
  } else {
    // A IA tinha cortado e a régua libera: o resumo dela dizia "evitaria".
    if (antes.v === 'evitaria') { result.resumo = en ? TEXTO_LIBERADO_EN : TEXTO_LIBERADO; result.explicacao = null }
    // A tela do scan mostra os avisos (não as ressalvas): o motivo vai para os avisos.
    for (const m of [...r.motivos].reverse()) if (!avisos.includes(m.texto)) avisos.unshift(m.texto)
  }
  result.avisos = avisos
  return { result, mudancas }
}
