// Régua no scan de produto (dez/2026, só para quem cai na chave `nota_regua_config`).
// Roda DEPOIS do conferir.ts: veredito, nota e ressalvas passam a vir da régua
// (_shared/motor/regua.ts); a IA continua com os textos sobre o produto.

// deno-lint-ignore-file no-explicit-any
import { fichaDaLista, fichaEstimada, type Ficha } from '../_shared/motor/ficha.ts'
import { AVISO_GESTACAO_SEM_RESPOSTA, PESOS, notaRegua, type Historico, type NotaRegua } from '../_shared/motor/regua.ts'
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

export type NotaDoScan = NotaRegua & { listaNaoConfirmada?: 'gravidez' | 'isotretinoina' }

const AVISO_GESTACAO_EN = "If you're pregnant, trying to get pregnant or breastfeeding, don't use this product."

/**
 * Nota do scan. `listaTabela`: a lista da tabela quando a foto NÃO confirmou o produto (10/dez/2026).
 * Ela não entra na nota (que segue estimada), só nos bloqueios de segurança:
 * - gravidez/tentante/lactante → "com ressalva" com o aviso de gestação que já existe;
 * - isotretinoína → "evitaria" (não há nível de alerta com texto para isotretinoína).
 */
export function notaDoScan(result: any, ctx: ProductContext, lista: ListaDoProduto, h: Historico, idioma: 'pt' | 'en' = 'pt', listaTabela: ListaDoProduto = null): NotaDoScan {
  const entrada = { onboarding: ctx.profile ?? {}, scan: (ctx.lastScan as any)?.full_result ?? null, memorias: (ctx.memories ?? []) as any }
  const r = notaRegua(fichaDoScan(result, lista), entrada, h, idioma)
  if (lista || !listaTabela || listaTabela.inci.length < 5 || r.veredito === 'evitaria') return r
  const pelaLista = notaRegua(fichaDaLista(listaTabela.inci, listaTabela.nome, null), entrada, h, idioma)
  return segurancaPelaTabela(r, pelaLista, idioma)
}

/** Junta a nota estimada com os bloqueios de segurança da lista não confirmada. Pura (testável). */
export function segurancaPelaTabela(r: NotaRegua, pelaLista: NotaRegua, idioma: 'pt' | 'en' = 'pt'): NotaDoScan {
  const b = pelaLista.bloqueio
  if (r.veredito === 'evitaria' || !b) return r
  if (b.motivo === 'isotretinoina') return { ...pelaLista, listaNaoConfirmada: 'isotretinoina' }
  if (b.motivo !== 'gravidez') return r
  const texto = idioma === 'en' ? AVISO_GESTACAO_EN : AVISO_GESTACAO_SEM_RESPOSTA
  const motivos = [...r.motivos.filter((m) => m.texto !== texto), { codigo: 'gestacao_sem_resposta' as const, pontos: PESOS.gestacaoSemResposta, texto }]
  const tirar = motivos.reduce((s, m) => s + m.pontos, 0)
  const nota = Math.round(Math.min(70, Math.max(40, 62 + r.beneficio * 0.4 - tirar * 0.6)))
  return { ...r, veredito: 'com_ressalva', nota, motivos, protecao: null, listaNaoConfirmada: 'gravidez' }
}

// Textos novos: aprovados pelo produto em 09/dez/2026.
const TEXTO_LIBERADO = 'Pela composição, este produto combina com a sua pele.'
const TEXTO_LIBERADO_EN = 'Based on its ingredients, this product is a good match for your skin.'

function textoBloqueio(r: NotaRegua, en: boolean): string | null {
  const b = r.bloqueio
  if (!b) return null
  if (b.motivo === 'alergia' && b.reacao) return textoReacao(b.reacao, en)
  const nome = b.nome ? b.nome : b.ativo ? (en ? NOME_CURTO_EN : NOME_CURTO)[b.ativo] : (en ? 'hydroquinone or kojic acid' : 'hidroquinona ou ácido kójico')
  return (en ? MOTIVO_SEGURANCA_EN : MOTIVO_SEGURANCA)[b.motivo as keyof typeof MOTIVO_SEGURANCA]?.(nome) ?? null
}

/** Põe a nota da régua no resultado. Devolve o que mudou (para o log). */
export function aplicarRegua(resultIn: any, r: NotaDoScan, idioma: 'pt' | 'en' = 'pt'): { result: any; mudancas: string[] } {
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
  result.regua = { versao: r.versao, beneficio: r.beneficio, trata: r.trata, motivos: r.motivos.map((m) => m.codigo), bloqueio: r.bloqueio?.motivo ?? null, protecao: r.protecao, ...(r.orientacao ? { orientacao: r.orientacao.codigo } : {}), ...(r.listaNaoConfirmada ? { lista_nao_confirmada: r.listaNaoConfirmada } : {}) }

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
    if (r.orientacao && !avisos.includes(r.orientacao.texto)) avisos.unshift(r.orientacao.texto)
  }
  result.avisos = avisos
  return { result, mudancas }
}
