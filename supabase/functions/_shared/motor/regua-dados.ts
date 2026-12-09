// Dados que a régua precisa do banco: a estante dela (já usa sem reação) e as listas de
// ingredientes dos produtos do catálogo. Falha de leitura = sem o dado (a régua segue).

// deno-lint-ignore-file no-explicit-any
import { chaveProduto } from '../ingredientes.ts'
import { notaRegua, usaSemReacao, type EntradaPerfil, type NotaRegua } from './regua.ts'
import { fichaDaLista, fichaEstimada } from './ficha.ts'

type Memoria = { type?: string; value?: string }

/** Itens "tenho" da estante dela, com a chave normalizada do produto. */
export async function estanteTenho(db: any, uid: string): Promise<any[]> {
  try {
    const { data, error } = await db.from('colecao_produtos')
      .select('produto_id, marca, nome, origem, status, created_at, marcado_em')
      .eq('user_id', uid).eq('status', 'tenho')
    if (error) throw error
    return (data ?? []).map((i: any) => ({ ...i, chave: chaveProduto(i.marca, i.nome).chave }))
  } catch (e) {
    console.error('[regua] estante ilegível', String((e as Error)?.message ?? e))
    return []
  }
}

/** Ela usa ESTE produto (pelo id do catálogo ou pela marca + nome) sem reação? */
export function usaSemReacaoNaEstante(itens: any[], memorias: Memoria[], p: { produtoId?: string | null; marca?: string | null; nome?: string | null }, agora = Date.now()): boolean {
  const chave = p.marca && p.nome ? chaveProduto(p.marca, p.nome).chave : null
  const mesmos = itens.filter((i) => (p.produtoId && i.produto_id === p.produtoId) || (chave && i.chave === chave))
  return mesmos.length > 0 && usaSemReacao(mesmos, memorias, p.marca, p.nome, agora)
}

/** Listas de ingredientes conferidas (status ok) dos produtos do catálogo, por produto_id. */
export async function listasDoCatalogo(db: any, ids: string[]): Promise<Map<string, { inci: string[]; nome: string }>> {
  const out = new Map<string, { inci: string[]; nome: string }>()
  if (!ids.length) return out
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await db.from('produtos_ingredientes').select('produto_id, nome, inci')
        .in('produto_id', ids.slice(i, i + 200)).eq('status', 'ok')
      if (error) throw error
      for (const l of data ?? []) if (l.produto_id && Array.isArray(l.inci) && l.inci.length >= 5 && !out.has(l.produto_id)) out.set(l.produto_id, { inci: l.inci, nome: l.nome ?? '' })
    }
  } catch (e) {
    console.error('[regua] listas do catálogo ilegíveis', String((e as Error)?.message ?? e))
  }
  return out
}

/**
 * Nota da régua de cada produto do catálogo para ela (recomendação). A MESMA função do scan:
 * com lista, a ficha da lista (nome da linha da tabela, sem categoria); sem lista, a ficha
 * pelos códigos e alérgenos do catálogo (estimada).
 */
export function notasDoCatalogo(
  catalogo: { id: string; marca: string; nome: string; categoria?: string | null; ativos_principais?: string[] | null; alergenos?: string[] | null }[],
  listas: Map<string, { inci: string[]; nome: string }>,
  entrada: EntradaPerfil, estante: any[], agora = Date.now(),
): Map<string, NotaRegua> {
  const out = new Map<string, NotaRegua>()
  const memorias = entrada.memorias ?? []
  for (const p of catalogo) {
    const l = listas.get(p.id)
    const ficha = l ? fichaDaLista(l.inci, l.nome, null) : fichaEstimada({ nome: p.nome, categoria: p.categoria ?? null, codigos: p.ativos_principais ?? [], alergenos: p.alergenos ?? [] })
    out.set(p.id, notaRegua(ficha, entrada, { usaSemReacao: usaSemReacaoNaEstante(estante, memorias, { produtoId: p.id, marca: p.marca, nome: p.nome }, agora) }))
  }
  return out
}
