// ─────────────────────────────────────────────────────────────────────────────
// Balão com ação (tutorial da Home v2, 1.72 — 15/dez/2026). Uma parada só: a tela escurece,
// um alvo fica aceso (o mesmo véu e recorte do `TutorialOverlay`) e um balão traz título,
// frase, um botão que FAZ a tarefa e links pequenos embaixo. Tocar no véu não faz nada: só
// os botões fecham.
//
// ⚠️ Como o `TutorialOverlay`, renderizar no `(app)/_layout.tsx`, depois da barra de abas,
// para o véu cobrir a barra (o zIndex do RN só vale entre irmãos).
// Sem o alvo na tela depois de 1,2 s, o balão aparece no meio, sem recorte (nunca trava).
// Passeio (várias paradas, `PasseioV2`): `contador` ("1 de 5") e `manterAberto` (o botão não
// fecha: quem chama troca o `alvo` e o texto, e o recorte desliza até o próximo alvo).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Reanimated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { Canvas, Fill } from '@shopify/react-native-skia';
import { haptics } from '../../lib/haptics';
import { requestCoachMeasure, requestCoachPrepare, useCoachTargets } from '../../lib/coachMarks';
import { Furo, SCRIM, boxOf, moveBox, useBoxAnim, type Box, type TutSpec } from './TutorialOverlay';

const PINK = '#FF5EA8';
const INK = '#121212';

export type LinkBalao = { label: string; onPress: () => void };

type Props = {
  alvo: TutSpec;
  titulo?: string;
  texto?: string;
  botao: string;
  onBotao: () => void;
  links?: LinkBalao[];
  /** Com ele, tocar no recorte (o alvo aceso) fecha o balão e chama esta função. */
  onAlvo?: () => void;
  /** "1 de 5", em cima da frase (passeio). */
  contador?: string;
  /** O botão não fecha o balão (o "Próximo" do passeio). */
  manterAberto?: boolean;
};

export default function BalaoAcao({ alvo, titulo, texto, botao, onBotao, links = [], onAlvo, contador, manterAberto }: Props) {
  const targets = useCoachTargets();
  const reduzir = useReducedMotion();
  const { width: W, height: H } = useWindowDimensions();

  // Mede o alvo algumas vezes na abertura (a Home pode estar assentando) e de leve depois; de
  // novo a cada troca de alvo (passeio).
  const chaveAlvo = alvo.u.join('|');
  const [semAlvo, setSemAlvo] = useState(false);
  useEffect(() => {
    setSemAlvo(false);
    requestCoachPrepare('top');
    const medir = [60, 200, 450, 800].map((ms) => setTimeout(() => requestCoachMeasure(alvo.u), ms));
    const desiste = setTimeout(() => setSemAlvo(true), 1200);
    const iv = setInterval(() => requestCoachMeasure(alvo.u), 1000);
    return () => { medir.forEach(clearTimeout); clearTimeout(desiste); clearInterval(iv); };
  }, [chaveAlvo]); // eslint-disable-line react-hooks/exhaustive-deps

  // A última medida vale só para o MESMO alvo (no passeio, o recorte nunca fica no anterior).
  const ultimo = useRef<{ chave: string; box: Box } | null>(null);
  const A = boxOf(alvo, targets, W, null) ?? (ultimo.current?.chave === chaveAlvo ? ultimo.current.box : null);
  if (A) ultimo.current = { chave: chaveAlvo, box: A };

  const av = useBoxAnim();
  const op = useSharedValue(0);
  const tipY = useSharedValue(reduzir ? 0 : 8);
  const primeiro = useRef(true);
  const aKey = A ? `${A.x},${A.y},${A.w},${A.h},${A.r}` : '';
  // Já apareceu uma vez (passeio trocando de alvo): nunca some enquanto mede o próximo.
  const pronto = !!A || semAlvo || !primeiro.current;
  useEffect(() => {
    if (!pronto) return;
    if (A) moveBox(av, A, primeiro.current || reduzir);
    if (primeiro.current) {
      primeiro.current = false;
      op.set(withTiming(1, { duration: 350, easing: Easing.ease }));
      tipY.set(withTiming(0, { duration: 450, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
    }
  }, [aKey, pronto]); // eslint-disable-line react-hooks/exhaustive-deps

  const [fechando, setFechando] = useState(false);
  const fechar = (fn: () => void) => {
    if (fechando) return;
    setFechando(true);
    op.set(withTiming(0, { duration: 250, easing: Easing.ease }));
    setTimeout(fn, 250);
  };

  const rootSt = useAnimatedStyle(() => ({ opacity: op.get() }));
  const tipSt = useAnimatedStyle(() => ({ transform: [{ translateY: tipY.get() }] }));

  if (!pronto) return <View style={[StyleSheet.absoluteFill, { zIndex: 40 }]} />;

  // Balão abaixo do alvo se couber (~230 pt), senão acima; sem alvo, no meio.
  const ALTURA = 230;
  const below = A ? A.y + A.h + 16 + ALTURA <= H - 40 : false;
  const pos = !A
    ? { top: H / 2 - ALTURA / 2 }
    : below ? { top: A.y + A.h + 16 } : { bottom: H - A.y + 16 };
  const ax = A ? Math.max(22, Math.min(W - 40 - 36, A.x + A.w / 2 - 20 - 7)) : 0;

  return (
    <Reanimated.View
      style={[StyleSheet.absoluteFill, { zIndex: 40 }, rootSt]}
      pointerEvents={fechando ? 'none' : 'auto'}
      accessibilityViewIsModal
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Canvas style={StyleSheet.absoluteFill}>
          <Fill color={SCRIM} />
          {A && <Furo v={av} />}
        </Canvas>
      </View>
      {A && onAlvo && (
        <Pressable
          onPress={() => { haptics.tap(); fechar(onAlvo); }}
          style={{ position: 'absolute', left: A.x, top: A.y, width: A.w, height: A.h }}
          accessibilityRole="button"
        />
      )}
      <Reanimated.View style={[styles.tip, pos, tipSt]}>
        {A && <View style={[styles.arrow, { left: ax }, below ? { top: -6 } : { bottom: -6 }]} />}
        {!!contador && <Text style={styles.contador}>{contador}</Text>}
        {!!titulo && <Text style={styles.titulo} accessibilityRole="header">{titulo}</Text>}
        {!!texto && <Text style={[styles.texto, !titulo && styles.textoSo]}>{texto}</Text>}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => { haptics.action(); if (manterAberto) onBotao(); else fechar(onBotao); }}
          style={styles.botao}
          accessibilityRole="button"
        >
          <Text style={styles.botaoTxt}>{botao}</Text>
        </TouchableOpacity>
        {links.length > 0 && (
          <View style={styles.links}>
            {links.map((l) => (
              <TouchableOpacity
                key={l.label}
                activeOpacity={0.6}
                hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
                onPress={() => { haptics.tap(); fechar(l.onPress); }}
                accessibilityRole="button"
              >
                <Text style={styles.link}>{l.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </Reanimated.View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  tip: {
    position: 'absolute', left: 20, right: 20,
    paddingTop: 20, paddingHorizontal: 20, paddingBottom: 14, borderRadius: 24, backgroundColor: '#FFFFFF',
    shadowColor: '#000000', shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.28, shadowRadius: 20, elevation: 16,
  },
  arrow: {
    position: 'absolute', width: 14, height: 14, backgroundColor: '#FFFFFF', borderRadius: 3,
    transform: [{ rotate: '45deg' }],
  },
  contador: { marginBottom: 6, fontSize: 13, fontWeight: '600', letterSpacing: -0.1, color: '#8A8387' },
  titulo: { fontSize: 20, fontWeight: '700', lineHeight: 25, letterSpacing: -0.5, color: INK },
  texto: { marginTop: 6, fontSize: 16, fontWeight: '400', lineHeight: 22, letterSpacing: -0.3, color: '#4A4448' },
  // Balão só com frase (balões 2 e 3 do caminho "conhecer"): a frase faz o papel do título.
  textoSo: { marginTop: 0, fontSize: 17, fontWeight: '500', lineHeight: 23, color: INK },
  botao: {
    marginTop: 16, height: 50, borderRadius: 100, backgroundColor: PINK,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20,
    ...(Platform.OS === 'ios' ? { boxShadow: '0px 10px 22px rgba(255,94,168,0.35)' } : {}),
  },
  botaoTxt: { color: '#FFFFFF', fontSize: 17, fontWeight: '600', letterSpacing: -0.4 },
  links: { marginTop: 10, flexDirection: 'row', justifyContent: 'center', gap: 28 },
  link: { paddingVertical: 6, fontSize: 15, fontWeight: '600', letterSpacing: -0.2, color: '#8A8387' },
});
