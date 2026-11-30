// ─────────────────────────────────────────────────────────────────────────────
// Regra dos PONTOS por produto de casa (pós-compra v2, 30/nov/2026, decisão do produto).
// Função pura, sem React — testada em lib/regraProdutoCasa_test.ts.
//
//   • Ponto só para produto de skincare RECONHECIDO e ÚNICO: +20 cada, no máximo 7 (o limite
//     de fotos do lote, MAX_PRODUTOS_LOTE).
//   • Repetido (mesma marca + nome de um já aceito, pela regra de lib/productMatch — a mesma do
//     lote no servidor): a câmera avisa "Você já escaneou esse produto", a foto sai do lote e
//     não dá ponto.
//   • Não reconhecido (a IA não leu marca e nome): fica no lote, sem ponto.
//   • Corpo ou categoria "outro": fica no lote, sem ponto.
//   • Falha de rede/timeout: sem ponto, com "Tentar de novo" na miniatura (estado `falhou`, que
//     esta função não decide — é a camada de rede, lib/produtosCasa.ts).
// O servidor confere tudo de novo antes de creditar (função `cartas` → `boas_vindas_com_produtos`):
// esta regra é a da tela; a que vale para os pontos na conta é a do servidor.
// ─────────────────────────────────────────────────────────────────────────────
import { sameProduct, type BrandName } from './productMatch';

export const PONTOS_POR_PRODUTO = 20;
/** Produtos pontuados no máximo (= MAX_PRODUTOS_LOTE; o servidor usa o mesmo teto). */
export const PRODUTOS_PONTUADOS_MAX = 7;

/** O que a função `identificar-produto-casa` devolve. */
export type RespostaIdentCasa = {
  status: 'ok' | 'repetido' | 'nao_skincare' | 'nao_reconhecido';
  id?: string | null;
  marca?: string | null;
  nome?: string | null;
  categoria?: string | null;
  corpo?: boolean | null;
};

export type ResultadoCasa = 'aceito' | 'repetido' | 'nao_skincare' | 'nao_reconhecido';

export function ehSkincare(r: { categoria?: string | null; corpo?: boolean | null }): boolean {
  return !!r.categoria && r.categoria !== 'outro' && r.corpo !== true;
}

/**
 * Decide o que a câmera faz com a foto. `aceitos` = os produtos que já deram ponto NESTE
 * pós-compra. Nesta ordem: não reconhecido → repetido → não é skincare → aceito.
 */
export function avaliarProdutoCasa(r: RespostaIdentCasa | null | undefined, aceitos: BrandName[]): ResultadoCasa {
  if (!r) return 'nao_reconhecido';
  if (r.status === 'repetido') return 'repetido';
  if (r.status === 'nao_reconhecido' || !r.marca?.trim() || !r.nome?.trim()) return 'nao_reconhecido';
  if (aceitos.some((a) => sameProduct(a, { marca: r.marca, nome: r.nome }))) return 'repetido';
  if (r.status === 'nao_skincare' || !ehSkincare(r)) return 'nao_skincare';
  // Sem id o servidor não guardou o produto: no cadastro ele não valeria ponto.
  return r.status === 'ok' && r.id ? 'aceito' : 'nao_reconhecido';
}

export function pontosDosProdutos(aceitos: number): number {
  return Math.min(Math.max(0, Math.trunc(aceitos) || 0), PRODUTOS_PONTUADOS_MAX) * PONTOS_POR_PRODUTO;
}
