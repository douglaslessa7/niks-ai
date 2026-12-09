// ─────────────────────────────────────────────────────────────────────────────
// Scanner (item 7 da build 1.68): "Identificamos X. É esse?" e a variante na estante.
//   · `CORRIGIR_PRODUTO_NO_SERVIDOR`: o `analisar-produto` aceita `produtoCorrigido` e devolve
//     `alternativas` (pedido S4, `docs/em-aberto.md`). Desligado: a pergunta não aparece
//     (só o "Analisar de novo", que o servidor já aceita).
//   · `VARIANTE_NA_ESTANTE`: coluna `colecao_produtos.variante` (pedido S5). Desligado: o campo
//     não aparece e a coluna não entra em select/update (o PostgREST recusaria a consulta).
// Ligue cada um só depois de o servidor publicar o pedido.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from './supabase';

export const CORRIGIR_PRODUTO_NO_SERVIDOR = false;
export const VARIANTE_NA_ESTANTE = false;

export type ProdutoAlternativo = { produto_id: string | null; marca: string | null; nome: string };

/** `alternativas` da resposta do scan (S4), no formato certo; sem o campo, []. */
export function alternativasDoScan(r: any): ProdutoAlternativo[] {
  const lista = Array.isArray(r?.alternativas) ? r.alternativas : [];
  return lista
    .filter((a: any) => typeof a?.nome === 'string' && a.nome.trim())
    .slice(0, 3)
    .map((a: any) => ({ produto_id: typeof a.produto_id === 'string' ? a.produto_id : null, marca: typeof a.marca === 'string' ? a.marca : null, nome: a.nome.trim() }));
}

/** Busca por nome no catálogo (`produtos`, leitura que o app já faz). Até 20. */
export async function buscarNoCatalogo(texto: string): Promise<ProdutoAlternativo[]> {
  const q = texto.replace(/[%_,()]/g, ' ').trim();
  if (q.length < 2) return [];
  const termo = `%${q.split(/\s+/).join('%')}%`;
  const { data, error } = await supabase.from('produtos').select('id, marca, nome')
    .or(`nome.ilike.${termo},marca.ilike.${termo}`).limit(20);
  if (error || !Array.isArray(data)) return [];
  return data.map((p: any) => ({ produto_id: p.id, marca: p.marca ?? null, nome: p.nome }));
}
