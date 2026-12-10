// O id da transação da última compra feita NESTE aparelho (10/dez/2026, 1.68 (2)).
//
// O Superwall entrega o `storeTransactionId` no evento `transactionComplete`
// (lib/mixpanel/superwallBridge.tsx). A `confirmar-compra` usa esse id quando a busca pelo id
// anônimo do aparelho não acha a compra — o caso de quem volta a assinar com o mesmo Apple ID
// ou reinstalou o app: o webhook vem com o id anônimo antigo. Vale por 60 min (a mesma janela
// do servidor com conta): cobre a espera no paywall, o cadastro e a retomada ao reabrir o app.
// Fica também no AsyncStorage, porque o cadastro pode vir depois de o app reabrir. Nunca lança.
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHAVE = 'compra:ultima_transacao';
const VALIDADE_MS = 60 * 60 * 1000;

let naMemoria: { id: string; em: number } | null = null;

export function guardarTransacaoDaCompra(id: string | null | undefined): void {
  const t = String(id ?? '').trim();
  if (!/^\d{1,32}$/.test(t)) return;
  naMemoria = { id: t, em: Date.now() };
  AsyncStorage.setItem(CHAVE, JSON.stringify(naMemoria)).catch(() => {});
}

export async function transacaoDaCompraRecente(): Promise<string | null> {
  try {
    let v = naMemoria;
    if (!v) {
      const raw = await AsyncStorage.getItem(CHAVE);
      v = raw ? JSON.parse(raw) : null;
    }
    if (!v || typeof v.id !== 'string' || typeof v.em !== 'number' || Date.now() - v.em > VALIDADE_MS) return null;
    return v.id;
  } catch {
    return null;
  }
}
