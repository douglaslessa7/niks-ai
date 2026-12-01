import { useEffect, useMemo, useRef, useState } from 'react';
import Sensivel from '../../components/Sensivel';
import {
  View, Text, Image, ScrollView, TouchableOpacity, Alert, Animated, useWindowDimensions,
} from 'react-native';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { StatusBar } from '../../components/StatusBarDaTela';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { haptics } from '../../lib/haptics';
import { requestAppReview } from '../../lib/storeReview';
import { useAppStore } from '../../store/onboarding';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { OB, OB_STEPS, useObFrame, obStep, useOnMount } from '../../components/onboarding/kit';
import { buildFindings, findingChips, REGION_INFO, Region } from '../../components/onboarding/scanFindings';
import { useImageSize, useFaceOval, fitFace, affineFit, CAM_OVAL_W, CAM_OVAL_H, Pt2 } from '../../lib/faceFrame';
import { MESH_FEATURES, faceMeshPoint } from '../../components/onboarding/FaceScanMesh';
import type { ScanResult } from '../../store/onboarding';
import { formatPriority, formatContraindication, barrierLabel, hydrationLabel, sebaceoLabel } from '../../lib/skinReportFormat';
import { t, emIngles, horaEn, MESES_CURTOS_EN } from '../../lib/i18n';

// Tela 8 do onboarding — RELATÓRIO do scan, réplica da tela 49d do Claude Design
// ("NIKS home redesign", componente `NiksSkinScanFlo.dc.html`, estágio `report`). Sem a
// máscara do scan por cima da foto (saiu em out/2026): só os pontinhos rosas, encaixados
// no rosto pelos `face_landmarks` (a conta da máscara continua dando as posições).
//
// Estrutura do 49d (frame 393 × 852):
//   • foto do rosto no topo (0–470), com pontinhos brancos de aro/brilho rosa nas
//     regiões dos achados — só os do chip selecionado aparecem;
//   • data em pílula de vidro claro + X branco (y 62);
//   • folha rosada #F9F2F5 a partir de y 430 (raio 28), que ROLA:
//       1. bloco branco: alça, chips de filtro, "Análise da pele" + lista de achados;
//       2. "Pontos fortes da pele" — cards na horizontal (`skin_strengths`);
//       3. "Com base no seu perfil de pele" — as preocupações dela (tela 4);
//       4. "Validação do objetivo principal" — miniaturas, selo e barra
//          (`concerns_alignment`); some se a análise não trouxe o campo;
//       5. "Recomendações pra …" — numeradas (`action_recommendations`);
//       6–8. três seções do relatório da versão B, no visual dos cards do 49d e com
//          os títulos de B: "Condição Geral" (Barreira/Hidratação/Oleosidade/
//          Fotótipo), "Por onde começar" (`prioridade_clinica`) e "Evitar para sua
//          pele" (`contraindicacoes`);
//   • véu rosado + botão "Próximo" de largura cheia (18 pt das bordas, 34 da base).
// ROLAGEM (pedido do produto): a tela inteira rola — a foto fica parada e a folha SOBE
// por cima dela; a data e o X somem enquanto ela sobe. O "Próximo" (e o véu) só
// aparecem, com fade, quando a seção "Pontos fortes da pele" chega a 80% da altura
// da tela (marcador logo antes dela); depois não somem mais.
// "Próximo" → "Sua rotina de skincare está pronta" (o loading da rotina esteve aqui e
// foi tirado a pedido do produto).
// X → refazer o scan.
//
// MODO APP (`?modo=app`, out/2026): é TAMBÉM o resultado do scan de dentro do app (a
// `(app)/skin-result`, de design antigo, saiu do fluxo). Muda: "Concluir" no lugar de
// "Próximo" e X = fechar, os dois → home com o pedido de avaliação da App Store (um dos 3
// "momentos de dopamina"); card "Atualizando sua rotina" no 1º scan do app
// (`routineUpdatingNotice`, ver `lib/regenerateProtocolInApp.ts`); sem os passos do funil
// do onboarding no Mixpanel. As seções que dependem das respostas do onboarding somem
// sozinhas quando elas não estão na memória.
//
// ENCAIXE (`buildFaceLayout`): com `face_landmarks` (a `analyze-skin` do onboarding
// devolve olhos, nariz, boca, queixo e testa) a foto é enquadrada pelo rosto real e a
// máscara é esticada para os 6 pontos; sem eles, enquadra pelo oval da câmera.
const BOX_W = 393;
const BOX_H = 470;                   // altura da foto no 49d
const BOX_TOP = 0;
const FACE_H = 390;                  // sem pontos: altura do OVAL da câmera no quadro
const FACE_CY = 200;
// Os pontos fixos de `REGION_INFO` foram marcados num rosto de oval ~350 pt com centro
// em y 262; sem `face_landmarks` eles são levados para o oval desta tela.
const REGION_OVAL_CY = 262;
const REGION_OVAL_H = 350;
const SHEET_TOP = 430;
// Com pontos do rosto: altura dos olhos e distância olhos→queixo (queixo logo acima da folha).
const EYE_Y = 205;
const EYE_TO_CHIN = 200;
const MONTHS = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];

// Tokens do 49d.
const R = {
  sheet: '#F9F2F5', handle: '#EADFE4', line: '#F3EDF0', border: '#EFE7EA',
  muted: '#8A8385', body: '#6E6468', text2: '#3D3639', zone: '#E8468F',
  pillBg: '#FFE3EE', pillInk: '#C0206A', chipOff: '#F7F1F4',
};

function scanDateLabel(d: Date) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (emIngles) return `${MESES_CURTOS_EN[d.getMonth()]} ${d.getDate()}, ${horaEn(d.getHours(), d.getMinutes())}`;
  return `${d.getDate()} de ${MONTHS[d.getMonth()]}, ${hh}:${mm}`;
}

// Ícones dos "Pontos fortes" (`skin_strengths[].icon`); os 3 primeiros são os do design.
const STRENGTH_ICON: Record<string, string> = {
  sparkle: 'M12 3l1.8 4.6L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.4zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  shield: 'M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z',
  leaf: 'M5 19c8 0 14-6 14-14-8 0-14 6-14 14zM5 19l7-7',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
};

// Selo + barra da "Validação do objetivo principal" por `concerns_alignment.alinhamento`.
const ALIGN: Record<string, { label: string; pct: number }> = {
  confirmado: { label: t('Bom alinhamento com a análise'), pct: 0.78 },
  parcial: { label: t('Alinhamento parcial com a análise'), pct: 0.55 },
  divergente: { label: t('A análise sugere outra prioridade'), pct: 0.3 },
};

/** ['a','b','c'] → "a, b e c" */
const joinPt = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? '' : t('{{lista}} e {{ultimo}}', { lista: xs.slice(0, -1).join(', '), ultimo: xs[xs.length - 1] }));
const cap = (x: string) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);

export default function ResultadoScan() {
  const router = useRouter();
  const { track } = useMixpanel();
  const { modo } = useLocalSearchParams<{ modo?: string }>();
  const inApp = modo === 'app';
  // (modo app) Card "Atualizando sua rotina": a regeneração do 1º scan do app liga a flag
  // depois dos guards dela; reage a ela virar true, não só na montagem.
  const routineUpdatingNotice = useAppStore((s) => s.routineUpdatingNotice);
  const [showRoutineCard, setShowRoutineCard] = useState(false);
  useEffect(() => {
    if (!inApp || !routineUpdatingNotice) return;
    useAppStore.getState().setRoutineUpdatingNotice(false);
    setShowRoutineCard(true);
  }, [inApp, routineUpdatingNotice]);
  const scanResult = useAppStore((s) => s.scanResult);
  const photoUri = useAppStore((s) => s.skinImageUri);
  // Pontos do rosto achados pelo iPhone na própria foto (precisos); sem eles, os da IA.
  const deviceLandmarks = useAppStore((s) => s.skinFaceLandmarks);
  const concerns = useAppStore((s) => s.onboarding.concerns);
  const { width, height } = useWindowDimensions();
  const { insets, y } = useObFrame();
  const photoSize = useImageSize(photoUri);
  const oval = useFaceOval(photoSize);
  const [filter, setFilter] = useState('Todos');
  // Rolagem da tela inteira: a folha sobe por cima da foto. O "Próximo" só aparece
  // quando a seção "Pontos fortes da pele" entra na tela (e não some mais).
  const scrollY = useRef(new Animated.Value(0)).current;
  const strengthsY = useRef<number | null>(null);
  const [showNext, setShowNext] = useState(false);
  const nextOpacity = useRef(new Animated.Value(0)).current;
  const scannedAt = useRef(scanDateLabel(new Date())).current;

  useOnMount(() => { if (!inApp) track('onboarding_step_viewed', obStep(OB_STEPS.resultadoScan, 'Resultado do Scan')); });

  const findings = useMemo(() => buildFindings(scanResult), [scanResult]);
  useOnMount(() => track('resultado_visto', {
    contexto: inApp ? 'app' : 'onboarding',
    skin_score: typeof scanResult?.skin_score === 'number' ? scanResult.skin_score : null,
    achados: findings.length,
  }));
  const chips = useMemo(() => findingChips(findings), [findings]);
  const shown = filter === 'Todos' ? findings : findings.filter((f) => f.category === filter);

  // ── Enquadramento ──────────────────────────────────────────────────────────
  const u = width / BOX_W;
  // A foto começa no topo da TELA (passa por trás da status bar) e vai até a folha.
  const boxTop = BOX_TOP;
  const boxH = y(BOX_H);
  const layout = useMemo(
    () => buildFaceLayout(photoSize, oval, deviceLandmarks ?? scanResult?.face_landmarks ?? null, width, boxH, u),
    [photoSize, oval, scanResult, deviceLandmarks, width, boxH, u],
  );
  const fit = layout?.photo ?? null;


  // ── Dados das seções de baixo ───────────────────────────────────────────────
  const strengths = scanResult?.skin_strengths ?? [];
  const recs = scanResult?.action_recommendations ?? [];
  const align = scanResult?.concerns_alignment;
  const priority = scanResult?.prioridade_clinica;
  const avoid = scanResult?.contraindicacoes ?? [];
  const condition = [
    { label: t('Barreira'), value: barrierLabel(scanResult?.barrier_status) },
    { label: t('Hidratação'), value: hydrationLabel(scanResult?.skin_hydration) },
    { label: t('Oleosidade'), value: sebaceoLabel(scanResult?.brilho_sebaceo?.intensity) },
    { label: t('Fotótipo'), value: scanResult?.skin_phototype ? `Fitzpatrick ${scanResult.skin_phototype}` : '—' },
  ];
  const goalLabels = concerns.filter((c) => c !== 'Outro');
  const mainGoal = joinPt(goalLabels.slice(0, 2).map((c, i) => (i ? t(c).toLowerCase() : t(c))));
  const vThumbs = layout ? [layout.anchors.nariz_zona_t[0], layout.anchors.bochechas[1] ?? layout.anchors.bochechas[0], layout.anchors.queixo_mandibula[0]] : [];

  const revealNext = () => {
    if (showNext) return;
    setShowNext(true);
    Animated.timing(nextOpacity, { toValue: 1, duration: 250, useNativeDriver: true }).start();
  };
  // A seção "Pontos fortes" (ou, sem ela, o que vem logo depois da análise) chegou a
  // 80% da altura da tela → mostra o botão.
  const onSheetScroll = (offsetY: number) => {
    if (showNext || strengthsY.current == null) return;
    if (offsetY + height * 0.8 >= y(SHEET_TOP) + strengthsY.current) revealNext();
  };

  // (modo app) Sai para a home; o pedido de avaliação é um dos 3 "momentos de dopamina".
  const leaveToHome = () => {
    requestAppReview();
    router.replace('/(app)/home');
  };

  const handleNext = () => {
    haptics.action();
    if (inApp) { leaveToHome(); return; }
    track('onboarding_step_completed', obStep(OB_STEPS.resultadoScan, 'Resultado do Scan'));
    router.push('/(onboarding)/rotina-pronta');
  };

  // X = refazer o scan (no onboarding não há "fora" para onde ir); no app, fechar.
  const handleClose = () => {
    haptics.tap();
    if (inApp) { leaveToHome(); return; }
    Alert.alert(t('Refazer o scan?'), t('Você vai tirar as fotos de novo.'), [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Refazer'), onPress: () => router.replace('/(scan)/camera?retake=1' as any) },
    ]);
  };

  /** Recorte da foto centrado em `p` (px do quadro), ampliado `zoom` vezes. */
  const crop = (p: Pt2 | undefined, size: number, zoom: number, radius: number) => (
    <Sensivel style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: R.sheet }}>
      {photoUri && fit && p && (
        <Image
          source={{ uri: photoUri }}
          style={{
            position: 'absolute', width: fit.w * zoom, height: fit.h * zoom,
            left: size / 2 - (p.x - fit.left) * zoom, top: size / 2 - (p.y - fit.top) * zoom,
          }}
        />
      )}
    </Sensivel>
  );

  const sectionTitle = { fontSize: 20, fontWeight: '600' as const, lineHeight: 24, letterSpacing: -0.5, color: OB.ink };

  return (
    <View style={{ flex: 1, backgroundColor: R.sheet }}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <StatusBar style="dark" />

      {/* Foto + máscara + pontinhos */}
      <Sensivel pointerEvents="none" style={{ position: 'absolute', left: 0, top: boxTop, width, height: boxH, overflow: 'hidden' }}>
        {photoUri && fit && (
          <Image source={{ uri: photoUri }} style={{ position: 'absolute', left: fit.left, top: fit.top, width: fit.w, height: fit.h }} />
        )}
        {photoUri && !fit && (
          <Image source={{ uri: photoUri }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        )}
        {/* Sem pontinhos nem máscara sobre a foto (13/out/2026, pedido do produto). */}
      </Sensivel>

      {/* Folha */}
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        contentContainerStyle={{ paddingTop: y(SHEET_TOP) }}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true, listener: (e: any) => onSheetScroll(e.nativeEvent.contentOffset.y) },
        )}
        onContentSizeChange={(_, h) => { if (h <= height + 20) revealNext(); }}
      >
        <View style={{
          minHeight: height, paddingBottom: 120 + insets.bottom,
          borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: R.sheet, overflow: 'hidden',
        }}>
          {/* 1. Achados */}
          <View style={{ backgroundColor: '#FFFFFF', borderBottomLeftRadius: 26, borderBottomRightRadius: 26, paddingBottom: 8 }}>
            <View style={{ alignSelf: 'center', marginTop: 8, width: 36, height: 5, borderRadius: 3, backgroundColor: R.handle }} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 16, flexGrow: 0 }}
              contentContainerStyle={{ paddingHorizontal: 18, gap: 6 }}
            >
              {chips.map((c) => {
                const on = c === filter;
                return (
                  <TouchableOpacity
                    key={c}
                    activeOpacity={0.8}
                    onPress={() => { haptics.select(); setFilter(c); }}
                    style={{ height: 34, paddingHorizontal: 15, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? R.pillBg : R.chipOff }}
                  >
                    <Text style={{ fontSize: 15, letterSpacing: -0.2, fontWeight: on ? '600' : '500', color: on ? R.pillInk : R.body }}>{t(c)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={{ marginTop: 20, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Text style={sectionTitle}>{t('Análise da pele')}</Text>
              <Text style={{ fontSize: 15, letterSpacing: -0.2, color: R.muted }}>{shown.length === 1 ? t('1 ponto') : t('{{n}} pontos', { n: shown.length })}</Text>
            </View>

            <View style={{ marginTop: 6, paddingHorizontal: 18 }}>
              {shown.map((f, i) => (
                <View key={f.key} style={{ flexDirection: 'row', gap: 14, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: R.line }}>
                  {crop(f.region && layout ? layout.anchors[f.region][0] : undefined, 64, 1.4, 14)}
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: OB.pink }} />
                        <Text style={{ fontSize: 13, fontWeight: '600', color: R.zone }}>{t(f.zone)}</Text>
                      </View>
                      {f.level && (
                        <View style={{ height: 22, paddingHorizontal: 9, borderRadius: 11, backgroundColor: R.pillBg, justifyContent: 'center' }}>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: R.pillInk }}>{t(f.level)}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={{ fontSize: 17, fontWeight: '600', lineHeight: 22, letterSpacing: -0.35, color: OB.ink }}>{f.title}</Text>
                    {!!f.text && <Text style={{ fontSize: 15, lineHeight: 20, letterSpacing: -0.2, color: R.body }}>{f.text}</Text>}
                  </View>
                </View>
              ))}
              {shown.length === 0 && (
                <Text style={{ paddingVertical: 14, fontSize: 15, lineHeight: 20, color: R.body }}>
                  {t('Sua pele não mostrou nenhum ponto de atenção importante nesta foto.')}
                </Text>
              )}
            </View>
          </View>

          {/* Marcador: daqui para baixo começa "Pontos fortes" — é o que libera o "Próximo". */}
          <View onLayout={(e) => { strengthsY.current = e.nativeEvent.layout.y; }} />
          {/* 2. Pontos fortes */}
          {strengths.length > 0 && (
            <View style={{ marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 26, paddingVertical: 20 }}>
              <Text style={[sectionTitle, { paddingHorizontal: 18 }]}>{t('Pontos fortes da pele')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 10 }}>
                {strengths.map((st, i) => (
                  <View key={i} style={{ width: 262, borderRadius: 20, borderWidth: 1, borderColor: R.border, padding: 14, gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: OB.pink, alignItems: 'center', justifyContent: 'center' }}>
                        <Svg width={16} height={16} viewBox="0 0 24 24">
                          <Path d={STRENGTH_ICON[st.icon] ?? STRENGTH_ICON.sparkle} fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                        </Svg>
                      </View>
                      <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', letterSpacing: -0.35, color: OB.ink }}>{st.title}</Text>
                    </View>
                    <View style={{ flex: 1, borderRadius: 14, backgroundColor: R.sheet, paddingVertical: 12, paddingHorizontal: 13 }}>
                      <Text style={{ fontSize: 15, lineHeight: 20, letterSpacing: -0.2, color: R.body }}>{st.body}</Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 3. Com base no perfil de pele */}
          {goalLabels.length > 0 && (
            <>
              <Text style={[sectionTitle, { marginTop: 28, paddingHorizontal: 18 }]}>{t('Com base no seu perfil de pele')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 4, gap: 26 }}>
                {goalLabels.map((g, i) => (
                  <View key={g} style={{ gap: 8 }}>
                    <View style={{
                      width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
                      shadowColor: '#783C48', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 7,
                    }}>
                      <Svg width={22} height={22} viewBox="0 0 24 24">
                        <Circle cx={12} cy={12} r={9} fill="none" stroke={OB.pink} strokeWidth={1.9} />
                        <Circle cx={12} cy={12} r={5} fill="none" stroke={OB.pink} strokeWidth={1.9} />
                        <Circle cx={12} cy={12} r={1.6} fill={OB.pink} />
                      </Svg>
                    </View>
                    <View style={{ gap: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: -0.3, color: OB.ink }}>{t(g)}</Text>
                      <Text style={{ fontSize: 14, color: R.muted }}>{i === 0 ? t('Objetivo principal') : t('Preocupação adicional')}</Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </>
          )}

          {/* 4. Validação do objetivo principal */}
          {align && ALIGN[align.alinhamento] && (
            <View style={{ marginTop: 26, backgroundColor: '#FFFFFF', borderRadius: 26, paddingVertical: 20, paddingHorizontal: 18 }}>
              <Text style={sectionTitle}>{t('Validação do objetivo principal')}</Text>
              <View style={{ marginTop: 14, borderRadius: 20, borderWidth: 1, borderColor: R.border, paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {vThumbs.map((p, i) => <View key={i}>{crop(p, 88, 1.16, 18)}</View>)}
                </View>
                {align.regioes_afetadas?.length > 0 && (
                  <Text style={{ marginTop: 14, fontSize: 13, fontWeight: '600', color: R.zone, textAlign: 'center' }}>
                    {cap(joinPt(align.regioes_afetadas))}
                  </Text>
                )}
                {!!mainGoal && (
                  <Text style={{ marginTop: 3, fontSize: 17, fontWeight: '600', letterSpacing: -0.35, color: OB.ink, textAlign: 'center' }}>{mainGoal}</Text>
                )}
                <View style={{
                  marginTop: 10, height: 30, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 9, paddingRight: 13,
                  borderRadius: 15, backgroundColor: OB.pink,
                }}>
                  <Svg width={15} height={15} viewBox="0 0 24 24">
                    <Circle cx={12} cy={12} r={9} fill="none" stroke="#FFFFFF" strokeWidth={2.4} />
                    <Path d="M8 12.5l2.8 2.8L16.5 9.5" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={{ fontSize: 14, fontWeight: '600', letterSpacing: -0.2, color: '#FFFFFF' }}>{ALIGN[align.alinhamento].label}</Text>
                </View>
                <View style={{ marginTop: 16, alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: '#F3EDF0' }}>
                  <LinearGradient
                    colors={['#FFD3E5', OB.pink]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${ALIGN[align.alinhamento].pct * 100}%`, borderRadius: 3 }}
                  />
                  <View style={{ position: 'absolute', left: `${ALIGN[align.alinhamento].pct * 100}%`, top: -5, width: 4, height: 16, marginLeft: -2, borderRadius: 2, backgroundColor: R.pillInk }} />
                </View>
                <View style={{ marginTop: 6, alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 12, color: R.muted }}>{t('Baixo')}</Text>
                  <Text style={{ fontSize: 12, color: R.muted }}>{t('Alto')}</Text>
                </View>
              </View>
              {!!align.mensagem && (
                <Text style={{ marginTop: 16, fontSize: 16, lineHeight: 22, letterSpacing: -0.3, color: R.text2 }}>{align.mensagem}</Text>
              )}
            </View>
          )}

          {/* 5. Recomendações */}
          {recs.length > 0 && (
            <View style={{ marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 26, paddingTop: 20, paddingHorizontal: 18, paddingBottom: 8 }}>
              <Text style={sectionTitle}>{mainGoal ? t('Recomendações pra {{objetivo}}', { objetivo: mainGoal.toLowerCase() }) : t('Recomendações pra sua pele')}</Text>
              <View style={{ marginTop: 8 }}>
                {recs.map((r, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 14, paddingVertical: 14 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: R.pillBg, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 18, fontWeight: '600', color: R.pillInk }}>{i + 1}</Text>
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ fontSize: 14, fontWeight: '500', color: R.muted }}>{r.category}</Text>
                      <Text style={{ fontSize: 16, lineHeight: 21, letterSpacing: -0.3, color: OB.ink }}>{r.text}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* 6. Condição Geral (versão B) — grade 2 × 2 */}
          {scanResult && (
            <View style={{ marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 26, paddingVertical: 20, paddingHorizontal: 18 }}>
              <Text style={sectionTitle}>{t('Condição Geral')}</Text>
              <View style={{ marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {condition.map((c) => (
                  <View key={c.label} style={{ width: '48.5%', borderRadius: 16, backgroundColor: R.sheet, paddingVertical: 14, paddingHorizontal: 14, gap: 4 }}>
                    <Text style={{ fontSize: 13, fontWeight: '500', color: R.muted }}>{c.label}</Text>
                    <Text style={{ fontSize: 17, fontWeight: '600', letterSpacing: -0.35, color: OB.ink }}>{c.value}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* 7. Por onde começar (versão B) */}
          {!!priority?.primaria && (
            <View style={{ marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 26, paddingVertical: 20, paddingHorizontal: 18 }}>
              <Text style={sectionTitle}>{t('Por onde começar')}</Text>
              <View style={{ marginTop: 14, gap: 12 }}>
                {[priority.primaria, priority.secundaria].filter(Boolean).map((item, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: i === 0 ? OB.pink : R.pillBg, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: i === 0 ? '#FFFFFF' : R.pillInk }}>{i === 0 ? '01' : '02'}</Text>
                    </View>
                    <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', letterSpacing: -0.35, color: OB.ink }}>{formatPriority(item)}</Text>
                  </View>
                ))}
              </View>
              {!!priority.justificativa && (
                <Text style={{ marginTop: 14, fontSize: 16, lineHeight: 22, letterSpacing: -0.3, color: R.text2 }}>{priority.justificativa}</Text>
              )}
            </View>
          )}

          {/* 8. Evitar para sua pele (versão B) */}
          {avoid.length > 0 && (
            <View style={{ marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 26, paddingTop: 20, paddingHorizontal: 18, paddingBottom: 8 }}>
              <Text style={sectionTitle}>{t('Evitar para sua pele')}</Text>
              <View style={{ marginTop: 6 }}>
                {avoid.map((item, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: R.line }}>
                    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: R.pillBg, alignItems: 'center', justifyContent: 'center' }}>
                      <Svg width={10} height={10} viewBox="0 0 10 10">
                        <Path d="M1.5 1.5 L8.5 8.5 M8.5 1.5 L1.5 8.5" stroke={R.pillInk} strokeWidth={1.8} strokeLinecap="round" />
                      </Svg>
                    </View>
                    <Text style={{ flex: 1, fontSize: 16, lineHeight: 21, letterSpacing: -0.3, color: OB.ink }}>{formatContraindication(item)}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
      </Animated.ScrollView>

      {/* Topo: data (vidro claro) + X */}
      <Animated.View
        pointerEvents="box-none"
        style={{
          position: 'absolute', top: y(62), left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          // some enquanto a folha sobe até ele
          opacity: scrollY.interpolate({ inputRange: [0, Math.max(1, y(SHEET_TOP) - y(62) - 60)], outputRange: [1, 0], extrapolate: 'clamp' }),
        }}
      >
        <View style={{ width: 36 }} />
        <View style={{
          height: 34, paddingHorizontal: 16, borderRadius: 17, justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)',
        }}>
          <Text style={{ fontSize: 15, fontWeight: '500', letterSpacing: -0.2, color: OB.ink }}>{scannedAt}</Text>
        </View>
        <TouchableOpacity
          onPress={handleClose}
          activeOpacity={0.85}
          style={{
            width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
            shadowColor: '#783C48', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 7,
          }}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24">
            <Path d="M6 6l12 12M18 6L6 18" fill="none" stroke={OB.ink} strokeWidth={2.4} strokeLinecap="round" />
          </Svg>
        </TouchableOpacity>
      </Animated.View>


      {/* Faixa da cor da folha atrás da barra de status: aparece quando a folha chega ao
          topo, para o conteúdo não passar por baixo do relógio. */}
      <Animated.View pointerEvents="none" style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: R.sheet,
        opacity: scrollY.interpolate({
          inputRange: [Math.max(0, y(SHEET_TOP) - insets.top - 12), Math.max(1, y(SHEET_TOP) - insets.top)],
          outputRange: [0, 1], extrapolate: 'clamp',
        }),
      }} />

      {/* Véu + "Próximo": só depois que "Pontos fortes da pele" entra na tela */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120, opacity: nextOpacity }}>
        <LinearGradient
          colors={['rgba(249,242,245,0)', R.sheet]}
          locations={[0, 0.55]}
          style={{ flex: 1 }}
        />
      </Animated.View>

      <Animated.View
        pointerEvents={showNext ? 'box-none' : 'none'}
        style={{ position: 'absolute', left: 18, right: 18, bottom: Math.max(34, insets.bottom), opacity: nextOpacity }}
      >
      <TouchableOpacity
        onPress={handleNext}
        activeOpacity={0.85}
        style={{
          height: 50, borderRadius: 25,
          backgroundColor: OB.pink, alignItems: 'center', justifyContent: 'center',
          shadowColor: OB.pink, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 8,
        }}
      >
        <Text style={{ fontSize: 17, fontWeight: '600', letterSpacing: -0.3, color: '#FFFFFF' }}>{inApp ? t('Concluir') : t('Próximo')}</Text>
      </TouchableOpacity>
      </Animated.View>

      {/* (modo app) Card "Atualizando sua rotina" — 1º scan feito dentro do app. */}
      {showRoutineCard && (
        <View style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50,
          alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(18,18,18,0.25)',
        }}>
          <View style={{
            width: '100%', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 22,
            shadowColor: OB.ink, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 10,
          }}>
            <Text style={{ fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.4, color: OB.ink, textAlign: 'center', marginBottom: 8 }}>
              {t('Atualizando sua rotina')}
            </Text>
            <Text style={{ fontSize: 16, lineHeight: 22, color: OB.sub, textAlign: 'center', marginBottom: 20 }}>
              {t('Estamos atualizando sua rotina com base neste novo scan.')}
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => { haptics.tap(); setShowRoutineCard(false); }}
              style={{ height: 50, borderRadius: 25, backgroundColor: OB.pink, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 17, fontWeight: '600', color: '#FFFFFF' }}>{t('OK')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

// ── Encaixe do rosto ──────────────────────────────────────────────────────────
type FaceLayout = {
  photo: { left: number; top: number; w: number; h: number };
  /** Máscara: desenhada em (0,0) com `rx`/`ry`/`yaw` e levada ao rosto por `matrix`. */
  mesh: { cx: number; cy: number; rx: number; ry: number; yaw: number; matrix: number[] | null };
  anchors: Record<Region, Pt2[]>;   // centros dos brilhos (px do quadro)
  sparkR: number;                   // raio de cada aglomerado
  scanTop: number;                  // faixa que a linha de scan percorre (px do quadro)
  scanBottom: number;
};

type Landmarks = NonNullable<ScanResult['face_landmarks']>;
const LANDMARK_KEYS = ['eye_left', 'eye_right', 'nose_tip', 'mouth_center', 'chin', 'forehead'] as const;
const LANDMARK_W = [3, 3, 1.5, 2, 1, 1];          // olhos e boca mandam mais no encaixe
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function buildFaceLayout(
  size: { w: number; h: number } | null, oval: ReturnType<typeof useFaceOval>, lm: Landmarks | null,
  W: number, H: number, u: number,
): FaceLayout | null {
  if (!size) return null;

  if (lm) {
    const px = (p: Pt2) => ({ x: p.x * size.w, y: p.y * size.h });
    const eyeMid = { x: (lm.eye_left.x + lm.eye_right.x) / 2 * size.w, y: (lm.eye_left.y + lm.eye_right.y) / 2 * size.h };
    const chin = px(lm.chin);
    const d = Math.hypot(chin.x - eyeMid.x, chin.y - eyeMid.y);
    if (d > 1) {
      // Foto: olhos na altura do design, olhos→queixo com tamanho fixo; sempre cobrindo o quadro.
      const k = Math.max((EYE_TO_CHIN * u) / d, W / size.w, H / size.h);
      const left = clamp(W / 2 - eyeMid.x * k, W - size.w * k, 0);
      const top = clamp(EYE_Y * u - eyeMid.y * k, H - size.h * k, 0);
      const T = Object.fromEntries(LANDMARK_KEYS.map((key) => [key, {
        x: left + lm[key].x * size.w * k, y: top + lm[key].y * size.h * k,
      }])) as Record<(typeof LANDMARK_KEYS)[number], Pt2>;
      const E1 = T.eye_left, E2 = T.eye_right, N = T.nose_tip, M = T.mouth_center, C = T.chin, F = T.forehead;
      const ed = Math.hypot(E2.x - E1.x, E2.y - E1.y);
      const mid = { x: (E1.x + E2.x) / 2, y: (E1.y + E2.y) / 2 };
      // Lado do rosto: nariz deslocado do meio dos olhos → máscara girada para esse lado.
      const yaw = clamp(((N.x - mid.x) / Math.max(1, ed)) * 1.4, -0.5, 0.5);
      // Máscara num tamanho em que a distância entre os olhos já bate (escala ~1 no
      // encaixe → traço da malha com a espessura de sempre).
      const ratio = CAM_OVAL_H / CAM_OVAL_W;
      const canon = (rx: number, key: (typeof LANDMARK_KEYS)[number]) =>
        faceMeshPoint(0, 0, rx, rx * ratio, yaw, MESH_FEATURES[key].phi, MESH_FEATURES[key].theta);
      const ed100 = Math.abs(canon(100, 'eye_right').x - canon(100, 'eye_left').x) || 1;
      const rx = 100 * (ed / ed100);
      const src = LANDMARK_KEYS.map((key) => canon(rx, key));
      const matrix = affineFit(src, LANDMARK_KEYS.map((key) => T[key]), LANDMARK_W);
      const o = (p: Pt2, dx: number, dy: number) => ({ x: p.x + dx * ed, y: p.y + dy * ed });
      return {
        photo: { left, top, w: size.w * k, h: size.h * k },
        mesh: { cx: 0, cy: 0, rx, ry: rx * ratio, yaw, matrix },
        anchors: {
          testa: [F, o(F, -0.3, 0.05), o(F, 0.3, 0.05)],
          nariz_zona_t: [{ x: (mid.x + N.x) / 2, y: (mid.y + N.y) / 2 }, N],
          bochechas: [o(E1, -0.12, 0.62), o(E2, 0.12, 0.62)],
          queixo_mandibula: [{ x: M.x + (C.x - M.x) * 0.42, y: M.y + (C.y - M.y) * 0.42 }],
          area_periocular: [o(E1, 0, 0.24), o(E2, 0, 0.24)],
        },
        sparkR: ed * 0.11,   // aglomerado pequeno: lê como ÁREA, não como "espinhas aqui"
        scanTop: F.y - ed * 0.6,
        scanBottom: C.y + ed * 0.1,
      };
    }
  }

  // Sem pontos: enquadra pelo oval da câmera e usa as posições fixas do design.
  if (!oval) return null;
  const f = fitFace(size, oval, FACE_H * u, W / 2, FACE_CY * u);
  const ry = (FACE_H / 2) * u;
  const anchors = Object.fromEntries((Object.keys(REGION_INFO) as Region[]).map((r) => [
    r, REGION_INFO[r].dots.map(([x, yy]) => {
      const k = FACE_H / REGION_OVAL_H;
      return { x: (BOX_W / 2 + (x - BOX_W / 2) * k) * u, y: (FACE_CY + (yy - REGION_OVAL_CY) * k) * u };
    }),
  ])) as Record<Region, Pt2[]>;
  return {
    photo: { left: f.left, top: f.top, w: f.width, h: f.height },
    mesh: { cx: W / 2, cy: FACE_CY * u, rx: ry * (CAM_OVAL_W / CAM_OVAL_H), ry, yaw: 0, matrix: null },
    anchors,
    sparkR: 9 * u,
    scanTop: FACE_CY * u - ry * 0.85,
    scanBottom: FACE_CY * u + ry,
  };
}
