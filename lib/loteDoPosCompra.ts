// ─────────────────────────────────────────────────────────────────────────────
// O lote do PÓS-COMPRA (fluxo guiado, 10/dez/2026 — docs/plano-rotina-estante.md, "Fluxo
// guiado"). Quando a fila dos produtos de casa (lib/filaProdutosCasa.ts) cria o lote no
// servidor, o código dele fica guardado aqui, por conta. Serve para:
//   1. a tela de espera (`(onboarding)/loading-rotina`) esperar ESSE lote e abrir o resultado
//      como "primeira rotina" (`lote-resultado?primeira=1`);
//   2. refazer a recomendação de produtos depois que ele termina (`refazerRecomendacaoDoLote`):
//      a primeira recomendação (`recomendacoes_produtos`) foi feita com a estante VAZIA, antes
//      de o lote pôr os produtos dela na estante. Uma vez por lote. O `regenerate` aplica direto
//      (origem 'geracao', modo 'aplicar' da `aplicar_rotina`): não vira proposta, e o
//      `recomendar-produtos` não manda push. Vai com o `lote_id`: o que o lote deixou de fora não
//      volta na recomendação (a função lê o `fora_da_rotina` dele).
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { idioma } from './i18n';
import { invalidateCache } from './cache';

const CHAVE = 'pos_compra_lote';

export type LoteDoPosCompra = {
  loteId: string;
  userId: string;
  /** Quantas fotos (produtos) foram no lote. */
  total: number;
  enviadoEm: string;
  /** A recomendação já foi refeita depois do lote (uma vez só). */
  recomendacaoRefeita?: boolean;
};

export async function guardarLoteDoPosCompra(l: Omit<LoteDoPosCompra, 'enviadoEm' | 'recomendacaoRefeita'>): Promise<void> {
  try {
    await AsyncStorage.setItem(CHAVE, JSON.stringify({ ...l, enviadoEm: new Date().toISOString() }));
  } catch (e) {
    console.warn('[loteDoPosCompra] não guardou:', e);
  }
}

export async function lerLoteDoPosCompra(): Promise<LoteDoPosCompra | null> {
  try {
    const bruto = await AsyncStorage.getItem(CHAVE);
    const l = bruto ? JSON.parse(bruto) : null;
    return l?.loteId ? (l as LoteDoPosCompra) : null;
  } catch {
    return null;
  }
}

let refazendo: string | null = null;

/**
 * O lote do pós-compra terminou (status 'pronto'): pede ao `recomendar-produtos` uma
 * recomendação nova (`regenerate`), agora com a estante dela. Só para o lote guardado aqui e
 * uma vez por lote. Nunca lança e não segura nada (roda em segundo plano).
 */
export async function refazerRecomendacaoDoLote(lote: { id: string; status: string; rotina_status?: string | null } | null): Promise<void> {
  if (!lote || lote.status !== 'pronto' || refazendo === lote.id) return;
  // Proposta (ela decide), recusada ou vazia (nenhum produto entrou): a estante e a rotina não
  // mudaram pelo lote, ou a decisão é dela. Não refaz.
  if (lote.rotina_status && lote.rotina_status !== 'aplicada' && lote.rotina_status !== 'igual') return;
  const guardado = await lerLoteDoPosCompra();
  if (!guardado || guardado.loteId !== lote.id || guardado.recomendacaoRefeita) return;
  refazendo = lote.id;
  try {
    // Marca ANTES de chamar: duas telas lendo o lote ao mesmo tempo não pedem duas vezes.
    await AsyncStorage.setItem(CHAVE, JSON.stringify({ ...guardado, recomendacaoRefeita: true }));
    const { error } = await supabase.functions.invoke('recomendar-produtos', { body: { regenerate: true, idioma, lote_id: lote.id } });
    if (error) throw error;
    invalidateCache(`minharotina:${guardado.userId}`);
    invalidateCache(`produtos:recomendacao:${guardado.userId}`); // lib/produtosTela.ts
  } catch (e) {
    console.warn('[loteDoPosCompra] recomendação não refeita:', e);
  } finally {
    refazendo = null;
  }
}
