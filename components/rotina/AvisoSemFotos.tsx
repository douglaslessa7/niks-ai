// ─────────────────────────────────────────────────────────────────────────────
// Aviso da 1ª abertura da Rotina para quem não mandou fotos no pós-compra (fluxo guiado,
// 10/dez/2026; regra em lib/avisoSemFotos.ts). Mesmo visual do AvisoLote (cartão branco que desce
// do topo, "NIKS · agora", pílula rosa): "Montei com sugestões do catálogo. Tem produtos em casa?
// Escaneie e eu reorganizo sua rotina com eles." + "Escanear" (abre o lote). Deslizar para cima
// dispensa. Quem decide o que cada ação grava é a Rotina (`onEscanear` / `onDispensar`).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, Animated, Easing, PanResponder, Image } from 'react-native';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';

const INK = '#121212';
const SOFT = '#6E6468';
const LOGO = require('../../assets/home/score-logo-pink.png');

export default function AvisoSemFotos({ onEscanear, onDispensar }: { onEscanear: () => void; onDispensar: () => void }) {
  const anim = useRef(new Animated.Value(0)).current;
  const arraste = useRef(new Animated.Value(0)).current;

  // Entrada como a do AvisoLote (.6s, passa um pouco e volta).
  useEffect(() => {
    haptics.action();
    Animated.timing(anim, { toValue: 1, duration: 600, easing: Easing.bezier(0.2, 0.9, 0.25, 1.12), useNativeDriver: true }).start();
  }, [anim]);

  const sair = (depois: () => void) => {
    Animated.timing(arraste, { toValue: -220, duration: 200, useNativeDriver: true }).start(depois);
  };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy < -6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => arraste.setValue(Math.min(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy < -40 || g.vy < -0.5) { haptics.tap(); sair(onDispensar); }
      else Animated.spring(arraste, { toValue: 0, useNativeDriver: true }).start();
    },
  }), [arraste, onDispensar]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[st.toast, { transform: [{ translateY: Animated.add(anim.interpolate({ inputRange: [0, 1], outputRange: [-170, 0] }), arraste) }] }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Image source={LOGO} style={{ width: 16, height: 16 }} resizeMode="contain" />
        <Text style={st.origem}>{t('NIKS · agora')}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={st.titulo}>{t('Montei com sugestões do catálogo.')}</Text>
          <Text style={st.sub}>{t('Tem produtos em casa? Escaneie e eu reorganizo sua rotina com eles.')}</Text>
        </View>
        <TouchableOpacity activeOpacity={0.85} onPress={() => { haptics.tap(); onEscanear(); }} style={st.ver} accessibilityRole="button">
          <Text style={st.verTxt}>{t('Escanear')}</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

// Estilos do AvisoLote (components/rotina/AvisoLote.tsx).
const st = {
  toast: {
    position: 'absolute' as const, left: 10, right: 10, top: 50, zIndex: 60, backgroundColor: '#FFFFFF', borderRadius: 22,
    paddingTop: 12, paddingBottom: 12, paddingRight: 12, paddingLeft: 14, gap: 8,
    shadowColor: '#781E46', shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.22, shadowRadius: 20, elevation: 12,
  },
  origem: { fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.2, color: '#8A8387' },
  titulo: { fontSize: 16, fontWeight: '600' as const, letterSpacing: -0.35, color: INK },
  sub: { fontSize: 14, letterSpacing: -0.2, color: SOFT },
  ver: { height: 34, paddingHorizontal: 16, borderRadius: 100, backgroundColor: '#FF5EA8', alignItems: 'center' as const, justifyContent: 'center' as const },
  verTxt: { fontSize: 15, fontWeight: '600' as const, letterSpacing: -0.25, color: '#FFFFFF' },
};
