// ─────────────────────────────────────────────────────────────────────────────
// `compra_confirmada` com `primeira` (01/dez/2026, varredura). O portão manda o evento a cada
// confirmação (paywall, cadastro, reabertura, cadeado), e algumas usuárias tinham 2 a 4
// eventos com ~26 h entre eles: contar eventos superestimava as compras. Agora todo
// `compra_confirmada` sai por aqui, com `primeira: true` só no 1º deste aparelho (instalação) e
// `primeira: false` nos seguintes. Nos relatórios: `primeira = true` = compras novas.
//
// A marca fica no AsyncStorage (some ao reinstalar). Os envios entram em fila: dois seguidos
// na mesma abertura não saem os dois como "primeira".
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { trackFora } from './MixpanelProvider';

const CHAVE = 'niks:compra_confirmada_enviada_v1';

type Enviar = (evento: string, props?: Record<string, unknown>) => void;

/** `true` quando já houve um `compra_confirmada` neste aparelho (a fila garante a ordem). */
let jaHouve: Promise<boolean> | null = null;

export function enviarCompraConfirmada(props: Record<string, unknown>, enviar: Enviar = trackFora): void {
  const anterior = jaHouve ?? AsyncStorage.getItem(CHAVE).then((v) => v === '1').catch(() => false);
  jaHouve = anterior.then(() => true);
  void anterior.then((houve) => {
    enviar('compra_confirmada', { ...props, primeira: !houve });
    if (!houve) AsyncStorage.setItem(CHAVE, '1').catch(() => {});
  });
}
