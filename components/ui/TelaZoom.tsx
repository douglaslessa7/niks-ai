// ─────────────────────────────────────────────────────────────────────────────
// Casca de tela com foto de ponta a ponta e transição de zoom (14/dez/2026). Saiu do detalhe do
// check-in (`app/(app)/checkin-detalhe.tsx`, 12/nov/2026) para ser usada também pela ficha do
// produto da Rotina (`app/(app)/ficha-produto.tsx`). O comportamento é o mesmo de antes:
//  • Abrir: o cartão nasce do tamanho e no lugar da miniatura tocada (`lib/origemZoom`) e cresce
//    até a tela cheia numa mola. Sem miniatura: fade + escala curta.
//  • Arrastar para baixo (no topo da rolagem): só a foto vai junto. Ela encolhe e segue o dedo
//    para qualquer lado; o texto e o fundo somem e a tela de trás aparece.
//  • Soltar (passou do limite ou num puxão): o cartão volta voando para dentro da miniatura, com a
//    velocidade do dedo. Senão, a mola o devolve à tela cheia. O voltar faz o mesmo voo.
// Tudo na thread de UI (gesto + valores compartilhados), sem re-render por quadro.
// A rota que usa a casca abre como `transparentModal` sem animação (ver `app/(app)/_layout.tsx`).
//
// Uso: `const z = useTelaZoom({ origem, fotoH, onSair })` + `<CascaZoom z={z} ...>`; o conteúdo
// rola dentro de `<Rolagem>` (com `z.arrasto`, `z.rola`, `z.rolar`). `z.info` = opacidade do texto,
// botões e sombra (somem com a puxada).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Gesture, GestureDetector, State, type GestureType } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from '../StatusBarDaTela';
import { haptics } from '../../lib/haptics';
import type { Origem } from '../../lib/origemZoom';

const EO = Easing.bezier(0.23, 1, 0.32, 1);

export function useTelaZoom({ origem, fotoH, onSair }: { origem: Origem | null; fotoH: number; onSair: () => void }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const rm = useReducedMotion();
  /** Onde o cartão fica para coincidir com a miniatura (foto cortada ao centro, como `cover`). */
  const alvo = (o: Origem) => {
    'worklet';
    const s = o.w / W;
    return { x: o.x, y: o.y, s, h: o.h / s, r: o.r / s };
  };
  const ini = origem && !rm ? alvo(origem) : null;
  const gx = useSharedValue(ini?.x ?? 0);
  const gy = useSharedValue(ini?.y ?? 0);
  const gs = useSharedValue(ini?.s ?? (rm ? 1 : 0.94));
  const gh = useSharedValue(ini?.h ?? H);
  const gr = useSharedValue(ini?.r ?? 0);
  const info = useSharedValue(ini ? 0 : 1);   // texto, botões e sombra da foto
  const fundo = useSharedValue(0);            // o fundo rosado da tela (cobre a de trás)
  const alfa = useSharedValue(ini ? 1 : 0);   // o cartão inteiro (só sem miniatura)
  const rola = useSharedValue(0);             // rolagem vertical (barra de status, gesto)
  const [rolar, setRolar] = useState(true);   // a rolagem para enquanto a foto é arrastada
  const saindo = useRef(false);

  // Volta para a miniatura: crítica (chega sem quicar). `energyThreshold` maior que o padrão
  // (6e-9) encerra a mola quando falta menos de ~1 pt, em vez de seguir na "cauda" invisível por
  // ~0,5 s com o cartão parado em cima da miniatura antes de a tela fechar (14/dez/2026).
  const MOLA = { damping: 32, stiffness: 300, mass: 1, energyThreshold: 2e-5 };
  const MOLA_ABRE = { damping: 30, stiffness: 260, mass: 1 };
  const cheia = (vx = 0, vy = 0) => {
    'worklet';
    gx.set(withSpring(0, { ...MOLA_ABRE, velocity: vx }));
    gy.set(withSpring(0, { ...MOLA_ABRE, velocity: vy }));
    gs.set(withSpring(1, MOLA_ABRE));
    gh.set(withSpring(H, MOLA_ABRE));
    gr.set(withSpring(0, MOLA_ABRE));
    info.set(withTiming(1, { duration: 260, easing: EO }));
    fundo.set(withTiming(1, { duration: 260, easing: EO }));
  };

  // A entrada começa no quadro DEPOIS de a tela estar montada e medida (montar a foto grande e o
  // conteúdo no mesmo quadro do 1º passo da animação dava um tranco).
  const abriu = useRef(false);
  const comecarEntrada = () => {
    if (abriu.current) return;
    abriu.current = true;
    requestAnimationFrame(() => {
      if (ini) { cheia(); return; }
      alfa.set(withTiming(1, { duration: rm ? 200 : 300, easing: EO }));
      gs.set(withTiming(1, { duration: rm ? 200 : 320, easing: EO }));
      fundo.set(withTiming(1, { duration: rm ? 200 : 300, easing: EO }));
    });
  };
  useEffect(() => {
    const t = setTimeout(comecarEntrada, 120);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sairJs = () => { saindo.current = true; onSair(); };
  const marcarSaindo = () => { saindo.current = true; };
  const tocar = () => haptics.tap();
  /** O voo de volta (da posição atual), com a velocidade do dedo. Worklet: roda no gesto. */
  const voar = (vx: number, vy: number) => {
    'worklet';
    info.set(withTiming(0, { duration: 140 }));
    fundo.set(withTiming(0, { duration: 220, easing: EO }));
    if (origem && !rm) {
      const a = alvo(origem);
      gs.set(withSpring(a.s, MOLA));
      gh.set(withSpring(a.h, MOLA));
      gr.set(withSpring(a.r, MOLA));
      gx.set(withSpring(a.x, { ...MOLA, velocity: vx }));
      // Pousou: o cartão some na hora (a miniatura de verdade está embaixo) e a rota fecha em
      // seguida — sem o cartão parado sobre a miniatura enquanto a navegação acontece.
      gy.set(withSpring(a.y, { ...MOLA, velocity: vy }, (fim) => { if (fim) { alfa.set(0); scheduleOnRN(sairJs); } }));
    } else {
      gs.set(withTiming(gs.get() * 0.8, { duration: 220, easing: EO }));
      alfa.set(withTiming(0, { duration: 220, easing: EO }, (fim) => { if (fim) scheduleOnRN(sairJs); }));
    }
  };
  const animarSaida = () => {
    if (saindo.current) return;
    saindo.current = true;
    voar(0, 0);
  };
  /** Voltar (botão): o mesmo voo do arrasto. */
  const voltar = () => { haptics.tap(); animarSaida(); };
  /** Sair sem o toque (ação que já deu o seu, ex.: "Ok, entendi"). */
  const sair = () => animarSaida();

  // Arrastar para sair: só começa puxando PARA BAIXO com a rolagem no topo (de lado é a troca de
  // página; para cima, a rolagem). O ponto tocado fica sob o dedo enquanto a foto encolhe.
  const t0 = useSharedValue({ x: 0, y: 0 });
  const ancora = useSharedValue({ x: 0, y: 0 });
  const arrasto = Gesture.Pan()
    .maxPointers(1)
    .manualActivation(true)
    .onTouchesDown((e) => { const t = e.allTouches[0]; if (t) t0.set({ x: t.absoluteX, y: t.absoluteY }); })
    .onTouchesMove((e, gerente) => {
      const t = e.allTouches[0];
      if (!t) return;
      const dx = t.absoluteX - t0.get().x;
      const dy = t.absoluteY - t0.get().y;
      if (e.state === State.ACTIVE) return;   // já arrastando: subir de volta não cancela
      if (rola.get() > 1 || dy < -8 || Math.abs(dx) > 12) { gerente.fail(); return; }
      if (dy > 8 && dy > Math.abs(dx) * 1.2) gerente.activate();
    })
    .onStart((e) => {
      ancora.set({ x: e.absoluteX, y: Math.min(e.absoluteY, fotoH * 0.85) });
      t0.set({ x: e.absoluteX, y: e.absoluteY });
      scheduleOnRN(setRolar, false);
    })
    .onUpdate((e) => {
      const tx = e.absoluteX - t0.get().x;
      const ty = e.absoluteY - t0.get().y;
      const d = Math.max(0, ty);
      const s = 1 - 0.5 * Math.min(1, d / (H * 0.55));
      const a = ancora.get();
      gs.set(s);
      gh.set(H - (H - fotoH) * Math.min(1, d / 70));
      gr.set((30 * Math.min(1, d / 40)) / s);
      gx.set(a.x + tx - a.x * s);
      gy.set(a.y + ty - a.y * s);
      info.set(1 - Math.min(1, d / 60));
      fundo.set(1 - Math.min(1, d / 140));
    })
    .onEnd((e) => {
      const ty = e.absoluteY - t0.get().y;
      if ((ty > 110 && e.velocityY > -300) || (ty > 24 && e.velocityY > 700)) {
        scheduleOnRN(tocar);
        scheduleOnRN(marcarSaindo);
        voar(e.velocityX, e.velocityY);
      } else {
        cheia(e.velocityX, e.velocityY);
        scheduleOnRN(setRolar, true);
      }
    })
    .onFinalize((_e, ok) => { if (!ok) scheduleOnRN(setRolar, true); });

  const fundoSt = useAnimatedStyle(() => ({ opacity: fundo.get() }));
  const cartaoSt = useAnimatedStyle(() => ({
    opacity: alfa.get(),
    height: gh.get(),
    borderRadius: gr.get(),
    transform: [{ translateX: gx.get() }, { translateY: gy.get() }, { scale: gs.get() }],
  }));
  const infoSt = useAnimatedStyle(() => ({ opacity: info.get() }));
  // A foto cortada ao centro quando o cartão fica mais baixo que ela (miniatura quadrada).
  const conteudoSt = useAnimatedStyle(() => ({
    transform: [{ translateY: gh.get() < fotoH ? -(fotoH - gh.get()) / 2 : 0 }],
  }));

  // Barra de status: clara sobre a foto, escura quando o conteúdo rosado chega ao topo.
  const [barraEscura, setBarraEscura] = useState(false);
  const limiteFoto = fotoH - insets.top - 20;
  useAnimatedReaction(() => rola.get() > limiteFoto, (agora, antes) => { if (agora !== antes) scheduleOnRN(setBarraEscura, agora); }, [limiteFoto]);

  return {
    W, H, rm, arrasto, rola, rolar, info, voltar, sair, comecarEntrada,
    fundoSt, cartaoSt, infoSt, conteudoSt, barraEscura,
  };
}

export type TelaZoom = ReturnType<typeof useTelaZoom>;

/** O cartão que cresce/encolhe. `children` = o conteúdo (altura fixa da tela, só cortado);
 *  `sobre` = o que fica por cima dele dentro do cartão (folhas, avisos). */
export function CascaZoom({ z, fundo, fotoClara, children, sobre }: {
  z: TelaZoom; fundo: string; fotoClara: boolean; children: ReactNode; sobre?: ReactNode;
}) {
  return (
    <View style={{ flex: 1 }} onLayout={z.comecarEntrada}>
    {/* Fundo da tela: some com a puxada e deixa ver a tela de trás (modal transparente). */}
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fundo }, z.fundoSt]} />
    <GestureDetector gesture={z.arrasto}>
    <Animated.View style={[styles.cartao, { width: z.W, backgroundColor: fundo }, z.cartaoSt]}>
      {/* Clara só sobre a foto (`fotoClara`); arrastando (`!rolar`), a barra fica sobre a tela de
          trás, que é clara. */}
      <StatusBar style={z.barraEscura || !z.rolar || !fotoClara ? 'dark' : 'light'} />

      {/* Altura fixa da tela: o cartão só CORTA (gh), o conteúdo nunca refaz o layout. */}
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: z.W, height: z.H }, z.conteudoSt]}>
        {children}
      </Animated.View>

      {sobre}
    </Animated.View>
    </GestureDetector>
    </View>
  );
}

/** Rolagem vertical do conteúdo. Sem o repique no topo: puxar para baixo ali é o gesto de sair,
 *  que leva a foto junto com o dedo. */
export function Rolagem({ largura, rola, rolar, arrasto, bottom, children }: {
  largura: number; rola: SharedValue<number>; rolar: boolean; arrasto: GestureType; bottom: number; children: ReactNode;
}) {
  const handler = useAnimatedScrollHandler({ onScroll: (e) => { rola.set(e.contentOffset.y); } });
  // A rolagem nativa e o arrasto de sair andam juntos (senão a rolagem pega o toque e o arrasto
  // nunca começa); enquanto a foto é arrastada, a rolagem fica parada (`rolar`).
  const nativo = Gesture.Native().simultaneousWithExternalGesture(arrasto);
  return (
    <GestureDetector gesture={nativo}>
    <Animated.ScrollView
      style={{ width: largura }}
      onScroll={handler}
      scrollEventThrottle={16}
      bounces={false}
      scrollEnabled={rolar}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: bottom }}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </Animated.ScrollView>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  cartao: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', transformOrigin: 'top left' },
});
