// ─────────────────────────────────────────────────────────────────────────────
// Cartão da rotina nova como proposta (14/dez/2026, depois do "Completar perfil";
// `lib/propostaRotina.ts`). Mesmo visual e mesmas regras de quando aparecer do aviso de versão
// nova (`components/AvisoAtualizacao.tsx`): só na Home carregada, assinante, fora dos tutoriais —
// quem decide é o `(app)/_layout` (prop `liberado`).
// Textos aprovados pelo Felipe (14/dez/2026); em inglês, "Entra"/"Sai" = "Added"/"Removed".
// Tocar fora do cartão não decide nada (a escolha troca a rotina dela).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import { carregarProposta, manterRotinaAtual, ouvirProposta, propostaAtual, usarProposta, type PropostaRotina as Proposta } from '../../lib/propostaRotina';

const PINK = '#FF5EA8';
const INK = '#121212';
const BODY = '#5C5458';
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
let carregada = false; // uma conferência por abertura do app

export default function PropostaRotina({ liberado }: { liberado: boolean }) {
  const [p, setP] = useState<Proposta | null>(propostaAtual());
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState(false);
  const rm = useReducedMotion();
  const v = useSharedValue(0);

  useEffect(() => ouvirProposta(() => setP(propostaAtual())), []);
  useEffect(() => {
    if (!liberado || carregada) return;
    carregada = true;
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user?.id) void carregarProposta(session.user.id);
    });
  }, [liberado]);

  const mostrar = !!p && liberado;
  useEffect(() => {
    if (mostrar) v.set(withTiming(1, { duration: rm ? 200 : 260, easing: EASE_OUT }));
    else v.set(0);
  }, [mostrar, rm, v]);
  const veuSt = useAnimatedStyle(() => ({ opacity: v.get() }));
  const cardSt = useAnimatedStyle(() => (rm
    ? { opacity: v.get() }
    : { opacity: v.get(), transform: [{ scale: 0.94 + 0.06 * v.get() }] }), [rm]);

  if (!p || !liberado) return null;

  const usar = async () => {
    if (gravando) return;
    haptics.action();
    setGravando(true); setErro(false);
    try { await usarProposta(p); haptics.success(); } catch (e) {
      console.warn('[PropostaRotina] usar falhou:', e);
      setErro(true);
    } finally { setGravando(false); }
  };
  const manter = () => {
    if (gravando) return;
    haptics.tap();
    void manterRotinaAtual(p);
  };

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 999 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veu, veuSt]} />
      <View style={styles.centro} pointerEvents="box-none">
        <Animated.View style={[styles.card, cardSt]}>
          <Text style={styles.titulo}>{t('Sua nova rotina está pronta')}</Text>
          <Text style={styles.texto}>{t('Com as suas respostas, ajustamos a sua rotina. Você escolhe se quer usar.')}</Text>
          <ScrollView style={{ maxHeight: 180, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
            {p.entram.length > 0 && <Lista rotulo={t('Entra')} itens={p.entram} cor={PINK} />}
            {p.saem.length > 0 && <Lista rotulo={t('Sai')} itens={p.saem} cor={BODY} />}
          </ScrollView>
          {erro && <Text style={styles.erro}>{t('Não conseguimos trocar agora. Tente de novo.')}</Text>}
          <View style={styles.botoes}>
            <TouchableOpacity activeOpacity={0.85} onPress={usar} disabled={gravando} style={[styles.btn, styles.btnPrincipal]} accessibilityRole="button" accessibilityLabel={t('Usar a nova rotina')}>
              {gravando ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnT}>{t('Usar a nova rotina')}</Text>}
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.7} onPress={manter} disabled={gravando} style={[styles.btn, { backgroundColor: '#F4F4F4' }]} accessibilityRole="button" accessibilityLabel={t('Manter a atual')}>
              <Text style={styles.btn2T}>{t('Manter a atual')}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

function Lista({ rotulo, itens, cor }: { rotulo: string; itens: string[]; cor: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={[styles.rotulo, { color: cor }]}>{rotulo}</Text>
      {itens.map((it) => <Text key={it} style={styles.item}>• {it}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  veu: { backgroundColor: 'rgba(26,8,18,0.45)' },
  centro: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', paddingHorizontal: 24 },
  card: { paddingTop: 30, paddingHorizontal: 22, paddingBottom: 22, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', gap: 12 },
  titulo: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: INK, textAlign: 'center' },
  texto: { fontSize: 15, lineHeight: 21, color: BODY, textAlign: 'center' },
  rotulo: { fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  item: { fontSize: 15, lineHeight: 21, color: INK },
  erro: { fontSize: 14, lineHeight: 19, color: '#C0392B', textAlign: 'center' },
  botoes: { alignSelf: 'stretch', gap: 8, marginTop: 6 },
  btn: { height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  btnPrincipal: { backgroundColor: PINK },
  btnT: { fontSize: 17, fontWeight: '600', color: '#fff' },
  btn2T: { fontSize: 17, fontWeight: '600', color: INK },
});
