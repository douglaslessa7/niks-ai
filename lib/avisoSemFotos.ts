// ─────────────────────────────────────────────────────────────────────────────
// Aviso "Montei com sugestões do catálogo" (fluxo guiado, 10/dez/2026): quem tocou "Não tenho
// produtos agora" no pós-compra (lib/posCompraV2.ts, `semProdutos`) termina a compra sem lote,
// com a rotina montada só com o catálogo. Na 1ª abertura da aba Rotina, no lugar do tutorial, ela
// vê o aviso (components/rotina/AvisoSemFotos.tsx), com o botão para o lote.
// Marca no aparelho, por conta: 'pendente' (gravada ao concluir a compra, lib/concluirCompra.ts)
// → 'visto' (assim que o aviso aparece: é um aviso da 1ª abertura, não volta).
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';

const chave = (uid: string) => `rotina:aviso_sem_fotos:${uid}`;

export async function marcarAvisoSemFotos(uid: string): Promise<void> {
  try { await AsyncStorage.setItem(chave(uid), 'pendente'); } catch { /* segue */ }
}

export async function avisoSemFotosPendente(uid: string): Promise<boolean> {
  try { return (await AsyncStorage.getItem(chave(uid))) === 'pendente'; } catch { return false; }
}

export async function avisoSemFotosVisto(uid: string): Promise<void> {
  try { await AsyncStorage.setItem(chave(uid), 'visto'); } catch { /* segue */ }
}
