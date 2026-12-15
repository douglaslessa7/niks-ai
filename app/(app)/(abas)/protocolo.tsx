import { aoTocarPasso1, publicarRotinaLivre, useTutorialHomeV2 } from '../../../lib/tutorialHomeV2';
import { useCoachMark } from '../../../lib/coachMarks';
import { preCarregarPorQue } from '../../../lib/porQueRotina';
import { useAbaVista } from '../../../lib/mixpanel/useScreenTracking';
// ─────────────────────────────────────────────────────────────────────────────
// Rotina de Skincare — réplica do design 41d do Claude Design (projeto "NIKS home
// redesign — rotina skincare", NiksRoutineFlo2.dc.html com v="timeline"): cabeçalho
// com foto + "Sua rotina" + sequência, seletor Manhã/Noite, herói com "Iniciar
// rotina", passos em linha do tempo com o produto escolhido, "O que esperar" (cards
// que viram), "Como introduzir os ativos" e a rotina passo a passo (com a tela de
// concluída). "Escolher/Trocar produto" abre a folha "Escolher produto" (Fase 2 do
// plano da Rotina — components/rotina/EscolherProdutoSheet).
// Fonte = SF Pro (sistema), rosa #FF5EA8. Medidas do frame 393×852: o topo do
// conteúdo (69) = barra de status do frame (54) + 15 → `insets.top + 15`.
// DADOS: os PASSOS vêm da "Minha rotina" (`minha_rotina_passos`, lib/minhaRotina — a
// rotina que ela faz; nasce como cópia da ideal). A ROTINA IDEAL (`protocolos`) segue
// carregada como antes: dá os textos de "O que esperar"/"Como introduzir", cobre o vão
// antes de a Minha rotina existir (store como fallback) e a geração sob demanda para
// usuária legada — lógica intacta. A ideal nunca é alterada por esta tela.
// ─────────────────────────────────────────────────────────────────────────────
import Sensivel from '../../../components/Sensivel';
import { erroDaAba } from '../../../components/ErroAba';
import { useState, useRef, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, Image, TouchableOpacity, Animated, Easing, Modal, Alert,
  ActivityIndicator, StyleSheet, LayoutAnimation, Platform, UIManager, useWindowDimensions,
  type StyleProp, type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from '../../../components/StatusBarDaTela';
import { Image as ExpoImage } from 'expo-image';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Device from 'expo-device';
import Svg, { Path, Line, Circle, Rect, Ellipse } from 'react-native-svg';
import { agoraSeMudou, seMudou } from '../../../lib/seMudou';
import { useAppStore, type OnboardingData, type ScanResult, type ProtocolResult } from '../../../store/onboarding';
import { useFaceScan } from '../../../hooks/useFaceScan';
import { supabase } from '../../../lib/supabase';
import { generateAndSaveProtocol } from '../../../lib/generateProtocol';
import { buildOnboardingDataFromUserRow } from '../../../lib/buildOnboardingDataFromUserRow';
import {
  markStepCompleted, markRoutineDone, getCompletedSteps, getRoutineHistory, routineDayStreak,
  sessionDate, dateKey, type RoutineHistory, type StepKey,
  getRoutineFlow, saveRoutineFlow, clearRoutineFlow, type RoutineFlowState,
} from '../../../lib/routineProgress';
import { reagendarLembretes } from '../../../lib/routineReminders';
import { requestAppReview } from '../../../lib/storeReview';
import {
  listarMinhaRotina, garantirMinhaRotina, temProdutosNoCelular, diaDaSemana, passoValeNoDia,
  reordenarPassos, removerPasso, nomeDoPasso, type MinhaRotina, type PassoRotina,
  type ProdutoDoPasso,
} from '../../../lib/minhaRotina';
import SeletorPeriodo from '../../../components/rotina/SeletorPeriodo';
import EscolherProdutoSheet, { preaquecerEscolherProduto } from '../../../components/rotina/EscolherProdutoSheet';
import StepIcon from '../../../components/rotina/StepIcon';
import RotinaIdealSheet from '../../../components/rotina/RotinaIdealSheet';
import RotinaTutorial, { type EscolhaIntro } from '../../../components/rotina/RotinaTutorial';
import MontandoComProdutos from '../../../components/rotina/MontandoComProdutos';
import AvisoSemFotos from '../../../components/rotina/AvisoSemFotos';
import { avisoSemFotosPendente, avisoSemFotosVisto } from '../../../lib/avisoSemFotos';
import { tentarEnviarFila, useFilaCasa } from '../../../lib/filaProdutosCasa';
import { tipoDoPasso, focoDoPeriodo, ROTULO_TIPO } from '../../../lib/tipoPasso';
import { emIngles, horaEn, t } from '../../../lib/i18n';
import { diasDoPasso, fraseFrequencia, diaCurto } from '../../../lib/frequencia';
import { loteDeHoje } from '../../../lib/rotinaLotes';
import { abrirMontarRotina } from '../../../lib/abrirMontarRotina';
import { carregarRotinaIdeal, marcarIdealVista, calcularCobertura, type RotinaIdeal } from '../../../lib/rotinaIdeal';
import ListaEditavel, { type ItemEditavel } from '../../../components/rotina/ListaEditavel';
import PassoSheet, { type PassoSheetModo } from '../../../components/rotina/PassoSheet';
import { getFotoPerfilUrl } from '../../../lib/facePhoto';
import { saveRoutinePhoto } from '../../../lib/routinePhotos';
import { useCachedQuery, invalidateCache, peekCache } from '../../../lib/cache';
import { comTeto } from '../../../lib/esperaDaRotina';
import { useIsFocused } from '@react-navigation/native';
import { usePuxarParaAtualizar } from '../../../hooks/usePuxarParaAtualizar';
import { getUserId, useUserId } from '../../../lib/currentUser';
import { haptics } from '../../../lib/haptics';
import { abrirSuporteComErro } from '../../../lib/suporte';
import { useEstadoCartas, concluirRotina } from '../../../lib/cartasServidor';
import FolhaCompartilhar from '../../../components/grupos/FolhaCompartilhar';
import BalancedText from '../../../components/BalancedText';
import { trackFora } from '../../../lib/mixpanel/MixpanelProvider';
import { noiteAntesDoHorario, periodoDoMomento } from '../../../lib/concluirSkincare';
import { useContaTeste } from '../../../lib/contaTeste';
import AlvoGuia from '../../../components/coach/AlvoGuia';
import { avancarGuiaDe, onAtalhoGuia, useGuia } from '../../../lib/guia';
import { verificarDesafios } from '../../../lib/missoes';
import InicialAvatar from '../../../components/InicialAvatar';
import { textoDaDica } from '../../../lib/textoDaDica';
import { numerarDoDia } from '../../../lib/numeroDoPasso';
import { abrirFicha } from '../../../lib/fichaProduto';
import { abrirComOrigem } from '../../../lib/origemZoom';

// LayoutAnimation no Android (iOS já vem ligado) — expandir "Como introduzir os ativos".
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const INK = '#121212';
const PINK = '#FF5EA8';
const PINK_TEXT = '#E8468F';
const PINK_DEEP = '#C0206A';
const MUTED = '#8A8387';
const BODY = '#3D3A3C';
const SOFT = '#6E6468';

// Degradês do design (BG.am / BG.pm) — mesmas paradas da home.
const BG = {
  am: ['#FFE3EF', '#FFD3E5', '#FFC6DC', '#FDDFEB', '#FBEEF3', '#F9F2F5'],
  pm: ['#EADCF4', '#F0D9EE', '#F6D3E5', '#F9E3EE', '#FBEFF4', '#F9F3F6'],
} as const;
const BG_STOPS = [0, 0.28, 0.5, 0.64, 0.8, 1] as const;


// Fundo da foto do produto: BRANCO para todos (pedido do usuário — só o produto, sem
// a cor por categoria do design). O quadrado "+" de quem ainda não escolheu produto
// segue rosado.
const PRODUCT_BG = '#FFFFFF';
const NO_PRODUCT_BG = '#FFF5F9';
// Card da rotina ideal recolhido: o quanto ele fica deslocado para a direita (a borda
// esquerda vai de 18 a 104 pt da tela).

// "Carregando…" sem fim (09/dez/2026): leitura da rotina com tempo-limite. Estourou → a mesma
// tela de erro de sempre ("Não conseguimos carregar sua rotina" + "Tentar novamente").
const TETO_LEITURA_MS = 20_000;
const TETO_MINHA_MS = 30_000;
const TETO_GERAR_MS = 90_000;

const DEFAULT_AM = 7 * 60;
const DEFAULT_PM = 21 * 60;
// Regras novas das cartas (05/nov/2026): o "Iniciar skincare" daqui abre o mesmo caminho da
// home (`(app)/skincare`) e o checklist/guia antigo não reabre sozinho. `false` = como antes.
const CAMINHO_UNICO = true;

// ── Tipos + mapeamento dos DADOS REAIS ───────────────────────────────────────
// Passo cru salvo pelo generate-protocol (ver README → mapeamento generate-protocol).
type RawStep = {
  id?: number; name?: string; ingredient?: string; instruction?: string;
  steps?: string[]; color?: string; waitTime?: string | null; product_suggestions?: string[];
};

// Leitura tolerante do que vem do banco/cache (1.64): um campo fora do formato esperado
// não pode derrubar a tela — lista que não é lista vira vazia, item que não é objeto sai,
// dica que não é texto vira null.
// 01/dez/2026 (erro_tela "undefined is not a function" na Rotina): os CAMPOS de cada passo
// também são normalizados. O JSON da IA às vezes traz `instruction`/`ingredient` como lista
// ou objeto, e a tela chamava `.trim()` neles (no bytecode de release o Hermes não diz o
// nome do método: só "undefined is not a function").
const textoCru = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' || typeof x === 'number').join(' ');
  return undefined;
};
const passosCrus = (v: unknown): RawStep[] =>
  (Array.isArray(v)
    ? v.filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && !Array.isArray(s)).map((s) => ({
      id: typeof s.id === 'number' ? s.id : undefined,
      name: textoCru(s.name),
      ingredient: textoCru(s.ingredient),
      instruction: textoCru(s.instruction),
      steps: Array.isArray(s.steps) ? s.steps.filter((x): x is string => typeof x === 'string') : undefined,
      color: typeof s.color === 'string' ? s.color : undefined,
      waitTime: s.waitTime === null ? null : textoCru(s.waitTime),
      product_suggestions: Array.isArray(s.product_suggestions)
        ? s.product_suggestions.filter((x): x is string => typeof x === 'string') : undefined,
    }))
    : []);
// Dica que não é texto (a IA às vezes manda o cronograma como objeto) vira texto pelos valores.
const dicasCruas = (v: unknown): (string | null)[] =>
  (Array.isArray(v) ? v.map((d) => textoDaDica(d)) : []);

// "Como fazer": prioriza a instruction clínica; se ausente, junta os steps.
function howOf(raw: RawStep): string {
  return (raw?.instruction ?? '').trim()
    || (Array.isArray(raw?.steps) ? raw.steps.join(' ').trim() : '');
}

// Reconstrói o array `dicas` a partir do store (a tabela guarda `dicas` como coluna
// `text[]`; o store guarda os campos soltos). Usado só no ramo de fallback do store.
function storeDicas(r: ProtocolResult): (string | null)[] {
  return r.dicas?.length ? r.dicas : [
    r.introduction_warnings ?? null,
    r.expected_timeline?.two_weeks ?? null,
    r.expected_timeline?.one_month ?? null,
    r.expected_timeline?.three_months ?? null,
    r.introduction_schedule ?? null,
  ];
}

// Quebra o texto de "introdução gradual" (dicas[4]) em blocos por semana.
// Regex idêntico ao da tela antiga (ver README → parsing de dicas[4]).
// Rótulos no formato do design: "Semanas 1–2", "Semana 5+".
function parseCronograma(valor?: unknown): { week: string; body: string }[] {
  // 1.67 (3): `dicas[4]` pode chegar como lista ou objeto (caminho do store) — `raw.matchAll`
  // derrubava a tela ("undefined is not a function", erros_app da 1.66 (3)).
  const raw = textoDaDica(valor);
  if (!raw) return [];
  const re = /(?:(?:Nas\s+)?Semanas?\s+([\d][\d\-–—]*\+?(?:\s+em diante)?)|A partir da semana\s+(\d+))\s*[,:]/gi;
  const matches = [...raw.matchAll(re)];
  if (matches.length < 2) return [{ week: t('Introdução gradual'), body: raw }];
  return matches.map((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = matches[i + 1]?.index ?? raw.length;
    const rawLabel = (m[1] ?? m[2] ?? '').trim().replace(/\s+em diante/, '').replace('-', '–');
    const label = m[2] ? `${m[2]}+` : rawLabel;
    const plural = /[–—]/.test(label);
    return { week: plural ? t('Semanas {{n}}', { n: label }) : t('Semana {{n}}', { n: label }), body: raw.slice(start, end).trim().replace(/\.$/, '') + '.' };
  });
}

function parseTime(v: unknown, fallback: number): number {
  if (typeof v !== 'string') return fallback;
  const m = v.match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
}
// ── Ícones ───────────────────────────────────────────────────────────────────
function Chevron({ open, size = 18, color = '#A39A9F' }: { open: boolean; size?: number; color?: string }) {
  const rot = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(rot, { toValue: open ? 1 : 0, duration: 250, useNativeDriver: true }).start();
  }, [open, rot]);
  return (
    <Animated.View style={{ transform: [{ rotate: rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M6 9l6 6 6-6" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}
function PlusIcon({ size, sw = 2.2 }: { size: number; sw?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 5v14M5 12h14" fill="none" stroke={PINK_TEXT} strokeWidth={sw} strokeLinecap="round" />
    </Svg>
  );
}

// Linha pontilhada vertical da linha do tempo (`2px dotted` do design). Em SVG porque
// borda pontilhada de um lado só não é confiável no Fabric.
function DottedLine({ color, hidden }: { color: string; hidden: boolean }) {
  const [h, setH] = useState(0);
  return (
    <View style={{ flex: 1, width: 2, marginTop: 4, opacity: hidden ? 0 : 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      {h > 0 && (
        // Absoluta: o desenho não pode entrar no cálculo da altura (senão a linha
        // aumenta o card, que aumenta a linha… em ciclo).
        <Svg width={2} height={h} style={{ position: 'absolute', top: 0, left: 0 }}>
          <Line x1={1} y1={1} x2={1} y2={h} stroke={color} strokeWidth={2} strokeDasharray={[0.001, 4]} strokeLinecap="round" />
        </Svg>
      )}
    </View>
  );
}

// Card "O que esperar" (frente colorida). No toque ele sai do lugar, cresce até o meio
// da tela girando e mostra o verso com o texto INTEIRO (antes o verso era do tamanho do
// card e cortava o texto). Fechar (X ou toque fora) gira de volta e pousa no lugar.
const FLIP_CARD_W = 160;
const FLIP_CARD_H = 176;

function FlipFront({ label }: { label: string }) {
  return (
    <>
      <View style={{ gap: 1 }}>
        <Text style={styles.flipEm}>{t('Em')}</Text>
        <Text style={styles.flipLabel}>{label}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={styles.flipEm}>{t('Toque para ver')}</Text>
        <View style={styles.flipBtn}>
          <Svg width={15} height={15} viewBox="0 0 24 24">
            {['M3 12a9 9 0 0 1 15.5-6.2L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-15.5 6.2L3 16', 'M3 21v-5h5'].map((d) => (
              <Path key={d} d={d} fill="none" stroke={PINK_TEXT} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </Svg>
        </View>
      </View>
    </>
  );
}

// Cores de cada card de "O que esperar": `bg` = fundo (frente E verso), `bd` = borda do
// verso, `tom` = "Em …" e o X — sempre o mesmo matiz do card (rosa, lilás, verde).
type FlipCores = { bg: string; bd: string; tom: string };

// 2 semanas (rosa) · 1 mês (lilás) · 3 meses (verde). `bg` são os fundos que os cards já tinham.
const FLIP_CORES: FlipCores[] = [
  { bg: '#FFE3EE', bd: '#F4A6C6', tom: PINK_DEEP },
  { bg: '#F1E4F7', bd: '#CDAEDE', tom: '#7A4A94' },
  { bg: '#E2F1EF', bd: '#A6D3CC', tom: '#2E7A6E' },
];

// Tamanhos de letra tentados, do maior para o menor, até o texto caber no quadrado.
const FLIP_FONTES = [17, 16, 15, 14, 13, 12, 11];

// Conteúdo do verso. Usado duas vezes: invisível, para MEDIR a altura do texto antes
// de animar, e no card aberto.
function FlipBackContent({ label, body, tom, fonte }: { label: string; body: string; tom: string; fonte: number }) {
  return (
    <View style={{ paddingTop: 20, paddingHorizontal: 20, paddingBottom: 20 }}>
      <Text style={{ fontSize: 15, fontWeight: '600', color: tom, marginRight: 44 }}>{t('Em {{label}}', { label })}</Text>
      <Text style={{ marginTop: 10, fontSize: fonte, lineHeight: Math.round(fonte * 1.4), letterSpacing: -0.3, color: INK }} lineBreakStrategyIOS="push-out">
        {body}
      </Text>
    </View>
  );
}

type FlipOrigem = { x: number; y: number; w: number; h: number };

function FlipCardAberto({ origem, label, body, cores, onFechado }: {
  origem: FlipOrigem; label: string; body: string; cores: FlipCores; onFechado: () => void;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // QUADRADO e sem rolagem (pedido do produto): o texto inteiro cabe no lado do
  // quadrado — se não couber, a letra diminui (FLIP_FONTES) até caber.
  const lado = Math.min(W - 48, 360, H - insets.top - insets.bottom - 80);
  const [iFonte, setIFonte] = useState(0);
  const [pronto, setPronto] = useState(false);
  const v = useRef(new Animated.Value(0)).current;
  const fechando = useRef(false);

  const finalX = (W - lado) / 2;
  const finalY = (H - lado) / 2;

  // Abre só depois de achar a letra que cabe. Tamanho e posição animam no JS (layout),
  // então o giro vai no mesmo driver.
  useEffect(() => {
    if (!pronto) return;
    Animated.timing(v, { toValue: 1, duration: 600, easing: Easing.bezier(0.3, 0.7, 0.2, 1), useNativeDriver: false }).start();
  }, [pronto, v]);

  const fechar = (comToque: boolean) => {
    if (fechando.current) return;
    fechando.current = true;
    if (comToque) haptics.tap();
    Animated.timing(v, { toValue: 0, duration: 500, easing: Easing.bezier(0.3, 0.7, 0.2, 1), useNativeDriver: false })
      .start(() => onFechado());
  };

  const faixa = (de: number, para: number) => v.interpolate({ inputRange: [0, 1], outputRange: [de, para] });
  const front = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const back = v.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const raio = faixa(13, 22);

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => fechar(false)}>
      {/* Fundo escurecido: tocar fora fecha (sem vibração — é o backdrop). */}
      <TouchableOpacity activeOpacity={1} onPress={() => fechar(false)} style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(26,8,18,0.5)', opacity: v }]} />
      </TouchableOpacity>

      {/* Medição invisível: remonta (key) a cada tamanho de letra, até caber no quadrado. */}
      {!pronto && (
        <View
          key={iFonte}
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: 0, width: lado - 4, opacity: 0 }}
          onLayout={(e) => {
            const cabe = e.nativeEvent.layout.height <= lado - 4;
            if (cabe || iFonte >= FLIP_FONTES.length - 1) setPronto(true);
            else setIFonte(iFonte + 1);
          }}
        >
          <FlipBackContent label={label} body={body} tom={cores.tom} fonte={FLIP_FONTES[iFonte]} />
        </View>
      )}

      <Animated.View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: faixa(origem.x, finalX), top: faixa(origem.y, finalY), width: faixa(origem.w, lado), height: faixa(origem.h, lado) }}
      >
        <Animated.View style={[styles.flipFace, { borderRadius: raio, backgroundColor: cores.bg, padding: 14, justifyContent: 'space-between', transform: [{ perspective: 900 }, { rotateY: front }] }]}>
          <FlipFront label={label} />
        </Animated.View>
        <Animated.View style={[styles.flipFace, { borderRadius: raio, backgroundColor: cores.bg, borderWidth: 2, borderColor: cores.bd, overflow: 'hidden', transform: [{ perspective: 900 }, { rotateY: back }] }]}>
          {/* Tamanho fixo (o final): o texto não muda de quebra enquanto o card cresce. */}
          <View style={{ width: lado - 4, height: lado - 4 }}>
            <FlipBackContent label={label} body={body} tom={cores.tom} fonte={FLIP_FONTES[iFonte]} />
            <TouchableOpacity
              onPress={() => fechar(true)}
              hitSlop={10}
              accessibilityLabel={t('Fechar')}
              style={{ position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Svg width={14} height={14} viewBox="0 0 24 24">
                <Path d="M6 6l12 12M18 6L6 18" fill="none" stroke={cores.tom} strokeWidth={2.6} strokeLinecap="round" />
              </Svg>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

function FlipCard({ label, body, cores }: { label: string; body: string; cores: FlipCores }) {
  const ref = useRef<View>(null);
  const [aberto, setAberto] = useState<FlipOrigem | null>(null);
  const abrir = () => {
    haptics.tap();
    ref.current?.measureInWindow((x, y, w, h) => setAberto({ x, y, w: w || FLIP_CARD_W, h: h || FLIP_CARD_H }));
  };
  return (
    <>
      <TouchableOpacity activeOpacity={1} onPress={abrir} style={{ width: FLIP_CARD_W, height: FLIP_CARD_H }}>
        {/* O card do lugar some enquanto a cópia está aberta e reaparece quando ela pousa. */}
        <View ref={ref} collapsable={false} style={[styles.flipFace, { backgroundColor: cores.bg, padding: 14, justifyContent: 'space-between', opacity: aberto ? 0 : 1 }]}>
          <FlipFront label={label} />
        </View>
      </TouchableOpacity>
      {aberto && <FlipCardAberto origem={aberto} label={label} body={body} cores={cores} onFechado={() => setAberto(null)} />}
    </>
  );
}

export default function Protocolo() {
  useAbaVista('/protocolo'); // Mixpanel: Screen Viewed no foco da aba
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Fim da lista acima da barra flutuante (R8, 14/dez/2026): a barra tem 64 pt e fica a
  // `max(16, insets.bottom - 8)` da base (app/(app)/_layout.tsx); + 32 pt de folga. Antes era
  // 112 fixo, que no iPhone com a barra de gestos deixava o último passo encostado na barra.
  const fimDaLista = Math.max(16, insets.bottom - 8) + 64 + 32;

  // Abre no período de agora (1.71, mesma regra da home): das 04:00 às 17:00, manhã; das
  // 17:00 às 04:00, noite. O seletor troca para o outro, que também pode ser feito.
  const [period, setPeriod] = useState<'am' | 'pm'>(() => periodoDoMomento(new Date()));
  const am = period === 'am';

  // A navbar desta tela é sempre clara (o design não tem versão escura).
  const setTabBarTheme = useAppStore((s) => s.setTabBarTheme);
  const setTabBarVisible = useAppStore((s) => s.setTabBarVisible);
  useFocusEffect(
    useCallback(() => {
      setTabBarTheme('light');
      return () => { setTabBarTheme('light'); setTabBarVisible(true); };
    }, [setTabBarTheme, setTabBarVisible])
  );

  // ── Rotina REAL do usuário ────────────────────────────────────────────────
  const protocolResult = useAppStore((s) => s.protocolResult);
  const setProtocolResult = useAppStore((s) => s.setProtocolResult);
  const { startFaceScan } = useFaceScan();
  // Passos crus (name/ingredient/instruction/steps) por período.
  const [amRaw, setAmRaw] = useState<RawStep[]>([]);
  const [pmRaw, setPmRaw] = useState<RawStep[]>([]);
  // dicas[]: [0]=visão geral/aviso, [1]=2 semanas, [2]=1 mês, [3]=3 meses, [4]=cronograma
  const [dicas, setDicas] = useState<(string | null)[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'generating' | 'ready' | 'empty' | 'error'>('loading');
  // Trava: no máximo UMA geração sob demanda por montagem da tela. Rearmada só no
  // toque explícito de "Tentar de novo".
  const triedGenerate = useRef(false);

  // FALLBACK do vão: o store cobre a janela em que a tabela ainda não tem o protocolo
  // (timing do onboarding OU insert falho). A FONTE DE VERDADE é a tabela `protocolos`.
  const fromStore = protocolResult?.morning?.length && protocolResult?.night?.length
    ? protocolResult
    : null;

  // FONTE DE VERDADE: tabela `protocolos`, revalidada A CADA FOCO (staleMs:0) — é isso
  // que faz uma alteração feita no servidor (card do Coach) aparecer ao voltar.
  const userId = useUserId();
  const fetchProtocolo = useCallback(async () => {
    const uid = await getUserId();
    if (!uid) return null;
    const { data, error } = await comTeto(Promise.resolve(supabase
      .from('protocolos')
      .select('rotina_am, rotina_pm, dicas')
      .eq('user_id', uid)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()), TETO_LEITURA_MS, 'teto_protocolo');
    if (error) throw error;
    return data ?? null;
  }, []);

  const { data: saved, state: savedState, refresh: refreshProtocolo } = useCachedQuery(
    userId ? `protocolo:${userId}` : null,
    fetchProtocolo,
    { enabled: Boolean(userId), staleMs: 0 },
  );

  // ── Geração SOB DEMANDA do protocolo — usuária legada ─────────────────────────
  // Só dispara se a usuária CHEGAR nesta tela e não houver protocolo salvo. Piso
  // mínimo: scan aproveitável (skin_score + skin_type_detected). 'ok' SÓ depois de
  // ler de volta a linha em `protocolos` (o insert não lança em falha de RLS).
  const generateOnDemand = useCallback(
    async (uid: string): Promise<'ok' | 'sem-scan' | 'falhou'> => {
      const { data: scan, error: scanErr } = await supabase
        .from('skin_scans')
        .select('id, full_result')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (scanErr) return 'falhou';

      const scanResult = scan?.full_result as ScanResult | undefined;
      const skinScanId = scan?.id;
      if (
        !skinScanId ||
        !scanResult ||
        typeof scanResult.skin_score !== 'number' ||
        typeof scanResult.skin_type_detected !== 'string' ||
        !scanResult.skin_type_detected.trim()
      ) {
        return 'sem-scan';
      }

      const { data: urow } = await supabase
        .from('users')
        .select(
          'genero, pregnancy_status, skincare_routine_type, skincare_routine_description, allergy_type, allergy_description, tipo_pele, concerns, sun_exposure, hydration, sleep, birthday, sunscreen, frequency',
        )
        .eq('id', uid)
        .maybeSingle();

      const onboardingData: OnboardingData = buildOnboardingDataFromUserRow(urow, scanResult);

      let produced: ProtocolResult | null = null;
      // Com tempo-limite: estourou, conta como falha (tela de erro). Se a geração terminar depois,
      // o próximo foco lê a rotina da tabela.
      await comTeto(new Promise<void>((resolve) => {
        generateAndSaveProtocol({
          scanResult,
          onboardingData,
          skinScanId,
          userId: uid,
          onSuccess: (result) => { produced = result; },
          onFinally: () => resolve(),
        });
      }), TETO_GERAR_MS, 'teto_gerar').catch(() => {});
      if (!produced) return 'falhou';

      const { data: savedRow } = await supabase
        .from('protocolos')
        .select('id')
        .eq('user_id', uid)
        .limit(1)
        .maybeSingle();
      if (!savedRow) return 'falhou';

      setProtocolResult(produced);
      void refreshProtocolo();
      return 'ok';
    },
    [setProtocolResult, refreshProtocolo],
  );

  // Sessão caída (09/dez/2026): sem usuária, as consultas nem saem e a tela ficava em
  // "Carregando sua rotina…" para sempre. Com a aba na tela: sem sessão → login; com sessão
  // mas sem usuária (ou sem resposta) → a tela de erro que já existe, com "Tentar novamente".
  const focada = useIsFocused();
  const conferirSessao = useCallback(async () => {
    const r = await comTeto(supabase.auth.getSession(), 8000, 'teto_sessao').catch(() => null);
    const sessao = r?.data?.session;
    if (r && !sessao) {
      trackFora('rotina_sem_sessao', { destino: 'login' });
      router.replace('/(onboarding)/login' as any);
      return;
    }
    if (!sessao?.user?.id) {
      trackFora('rotina_sem_sessao', { destino: 'erro' });
      setLoadState('error');
    }
  }, [router]);
  useEffect(() => {
    if (userId || !focada) return;
    // Espera um instante: na abertura o id chega logo depois do 1º render.
    const t = setTimeout(() => { void conferirSessao(); }, 2500);
    return () => clearTimeout(t);
  }, [userId, focada, conferirSessao]);

  const runOnDemandGeneration = useCallback(async () => {
    if (!userId) return;
    triedGenerate.current = true;
    setLoadState('generating');
    const gen = await generateOnDemand(userId);
    if (gen === 'sem-scan') { setLoadState('empty'); return; }
    // Falha nunca cai no empty de "faça a avaliação" — seria mentira com quem já escaneou.
    if (gen === 'falhou') { triedGenerate.current = false; setLoadState('error'); return; }
  }, [userId, generateOnDemand]);

  const aplica = useCallback((amS: RawStep[], pmS: RawStep[], ds: (string | null)[]) => {
    setAmRaw(amS); setPmRaw(pmS);
    setDicas(ds);
  }, []);

  useEffect(() => {
    if (!userId) return;

    // A tabela ganha quando QUALQUER período tem dado (||, não &&).
    const amS = passosCrus(saved?.rotina_am);
    const pmS = passosCrus(saved?.rotina_pm);
    if (amS.length || pmS.length) {
      aplica(amS, pmS, dicasCruas(saved?.dicas));
      setLoadState('ready');
      return;
    }

    // VÃO — tabela vazia por timing do onboarding OU insert falho: o store cobre.
    if (fromStore) {
      // O store também passa pela leitura tolerante (vem do AsyncStorage, de builds antigas).
      aplica(passosCrus(fromStore.morning), passosCrus(fromStore.night), dicasCruas(storeDicas(fromStore)));
      setLoadState('ready');
      return;
    }

    if (savedState === 'error') { setLoadState('error'); return; }
    if (savedState === 'loading') return;
    if (!triedGenerate.current) {
      void runOnDemandGeneration();
    } else {
      setLoadState('empty');
    }
  }, [fromStore, saved, savedState, userId, runOnDemandGeneration, aplica]);

  // Sincroniza o store a partir da tabela (fonte de verdade). Guard de igualdade evita laço.
  // 1.69 ("Maximum update depth" na Rotina, 1.65–1.67): com DUAS cópias desta tela montadas (um
  // `router.replace('/(app)/…')` saindo do `(scan)` empilha outra cópia do app), cada uma gravava
  // a sua rotina no store e reagia à gravação da outra, sem fim. Agora só a cópia com foco grava, e
  // o efeito não depende mais do próprio `protocolResult` (lido na hora, sem virar dependência).
  useEffect(() => {
    if (!focada) return;
    const amS = passosCrus(saved?.rotina_am);
    const pmS = passosCrus(saved?.rotina_pm);
    if (!amS.length && !pmS.length) return;
    const atual = useAppStore.getState().protocolResult;
    const same = atual
      && JSON.stringify(atual.morning) === JSON.stringify(amS)
      && JSON.stringify(atual.night) === JSON.stringify(pmS);
    if (same) return;
    setProtocolResult({
      ...(atual ?? ({} as ProtocolResult)),
      morning: amS as unknown as ProtocolResult['morning'],
      night: pmS as unknown as ProtocolResult['night'],
      dicas: dicasCruas(saved?.dicas).map((d) => d ?? ''), // mantém as posições (dicas[4] = cronograma)
    });
  }, [saved, focada, setProtocolResult]);

  // ── Extras da tela: foto, horários da rotina e o produto recomendado de cada passo ─
  const fetchExtras = useCallback(async () => {
    const uid = await getUserId();
    if (!uid) throw new Error('sem sessão');
    const [perfil, userRes] = await Promise.all([
      getFotoPerfilUrl(uid),
      supabase.from('users').select('rotina_manha_horario, rotina_noite_horario').eq('id', uid).maybeSingle(),
    ]);
    return {
      foto: perfil.foto,
      nome: perfil.nome,
      amTime: parseTime(userRes.data?.rotina_manha_horario, DEFAULT_AM),
      pmTime: parseTime(userRes.data?.rotina_noite_horario, DEFAULT_PM),
    };
  }, []);
  const { data: extras, refresh: refreshExtras } = useCachedQuery(
    userId ? `rotina:${userId}` : null,
    fetchExtras,
    { enabled: Boolean(userId) },
  );

  // ── Minha rotina (os passos que ela faz) ───────────────────────────────────
  // Revalidada a cada foco. Se ainda não existe (1ª abertura depois da atualização, ou
  // logo depois do cadastro), cria a cópia da ideal no servidor; se ainda não há ideal
  // salva, devolve vazia e a tela mostra a ideal até lá. Produtos salvos no celular
  // (antigo savedProducts) migram na mesma hora.
  const fetchMinhaRotina = useCallback(async (): Promise<MinhaRotina> => {
    const uid = await getUserId();
    if (!uid) return { am: [], pm: [] };
    // Com tempo-limite: sem resposta, a tela segue com o que tiver (a ideal), nunca pendurada.
    return comTeto((async () => {
      let r = await listarMinhaRotina(uid);
      if ((!r.am.length && !r.pm.length) || (await temProdutosNoCelular())) {
        if ((await garantirMinhaRotina(uid)) === 'ok') r = await listarMinhaRotina(uid);
      }
      return r;
    })(), TETO_MINHA_MS, 'teto_minha_rotina');
  }, []);
  const { data: minha, refresh: refreshMinha, mutate: mudarMinha } = useCachedQuery(
    userId ? `minharotina:${userId}` : null,
    fetchMinhaRotina,
    { enabled: Boolean(userId), staleMs: 0 },
  );
  // A ideal acabou de ser salva (geração sob demanda / cadastro): tenta criar a Minha
  // rotina de novo, sem esperar o próximo foco.
  const temIdeal = Boolean((saved?.rotina_am as unknown[])?.length || (saved?.rotina_pm as unknown[])?.length);
  const temMinha = Boolean(minha?.am.length || minha?.pm.length);
  useEffect(() => {
    if (temIdeal && minha && !temMinha) void refreshMinha();
  }, [temIdeal, temMinha, minha, refreshMinha]);

  // ── Rotina ideal visível (Fase 4): card "Faltam N passos" + folha da ideal ──
  // Revalidada a cada foco: um scan de pele novo pode ter trocado a ideal.
  const fetchIdeal = useCallback(async (): Promise<RotinaIdeal | null> => {
    const uid = await getUserId();
    return uid ? carregarRotinaIdeal(uid) : null;
  }, []);
  const { data: ideal, refresh: refreshIdeal } = useCachedQuery(
    userId ? `rotinaideal:${userId}` : null,
    fetchIdeal,
    { enabled: Boolean(userId), staleMs: 0 },
  );
  const [idealAberta, setIdealAberta] = useState(false);
  const [idealMudanca, setIdealMudanca] = useState(false);
  const abrirIdeal = (mudanca: boolean) => {
    setIdealMudanca(mudanca);
    setIdealAberta(true);
    // Abriu a ideal: o aviso "mudou" some.
    if (ideal?.mudou) void getUserId().then((uid) => { if (uid) void marcarIdealVista(uid); });
  };
  // Lote "Montar minha rotina" de hoje (Fase 6) — o teto de 1 por dia do "Escanear meus produtos" do tutorial.
  const fetchLoteHoje = useCallback(async () => {
    const uid = await getUserId();
    return uid ? loteDeHoje(uid) : null;
  }, []);
  const { data: loteHoje, refresh: refreshLote } = useCachedQuery(
    userId ? `lotehoje:${userId}` : null,
    fetchLoteHoje,
    { enabled: Boolean(userId), staleMs: 0 },
  );
  // Intro de 3 telas (Fase 7): uma vez por conta (`users.rotina_intro_status` null).
  const fetchIntro = useCallback(async () => {
    const uid = await getUserId();
    if (!uid) return null;
    const { data, error } = await supabase.from('users').select('rotina_intro_status').eq('id', uid).maybeSingle();
    if (error) throw error;
    return { status: (data?.rotina_intro_status ?? null) as EscolhaIntro | null };
  }, []);
  const { data: introDb, state: introState, refresh: refreshIntro } = useCachedQuery(
    userId ? `rotinaintro:${userId}` : null,
    fetchIntro,
    { enabled: Boolean(userId), staleMs: 0 },
  );
  const [introEscolhida, setIntroEscolhida] = useState<EscolhaIntro | null>(null);
  const introStatus = introEscolhida ?? introDb?.status ?? null;
  const escolherIntro = async (e: EscolhaIntro) => {
    setIntroEscolhida(e);
    const uid = await getUserId();
    if (uid) {
      const { error } = await supabase.from('users').update({ rotina_intro_status: e }).eq('id', uid);
      if (error) console.warn('[rotina] gravar intro falhou:', error.message);
      invalidateCache(`rotinaintro:${uid}`);
    }
    // "Escanear meus produtos": a mesma entrada da opção do NIKS Chat (teto de 1 por dia).
    if (e === 'escanear') abrirMontarRotina(router, loteHoje, 'tutorial_rotina');
  };


  // Card da ideal (design 53n/53o): o toque abre a folha direto, sem deslizar.
  const tocarCardIdeal = (mudanca: boolean) => {
    haptics.tap(); // (abrirIdeal não repete o haptic)
    abrirIdeal(mudanca);
  };
  const fecharIdeal = () => {
    setIdealAberta(false);
    void refreshIdeal();
  };

  // Progresso do dia (por CÓDIGO do passo) + sequência.
  const [doneSteps, setDoneSteps] = useState<{ am: StepKey[]; pm: StepKey[] }>({ am: [], pm: [] });
  const [hist, setHist] = useState<RoutineHistory>({});
  const [now, setNow] = useState(() => new Date());
  const reloadLocal = useCallback(() => {
    // Só muda o estado se o valor mudou (lib/seMudou): trocar de aba não re-renderiza a Rotina à toa.
    Promise.all([getCompletedSteps('am'), getCompletedSteps('pm')]).then(([a, p]) => setDoneSteps(seMudou({ am: a, pm: p })));
    getRoutineHistory().then((h) => setHist(seMudou(h)));
    setNow(agoraSeMudou());
  }, []);
  useFocusEffect(useCallback(() => {
    reloadLocal();
    // A folha "Escolher produto" já abre com os produtos (12/nov/2026).
    preaquecerEscolherProduto();
    // Voltou para a Rotina: um "Escanear produto" pedido pela folha e não concluído não
    // pode ficar pendurado — o próximo scan avulso cairia num passo.
    useAppStore.getState().setRotinaPassoAlvo(null);
    const id = setInterval(() => setNow(agoraSeMudou()), 30_000);
    return () => clearInterval(id);
  }, [reloadLocal]));

  // ── Fluxo do "Iniciar rotina" (designs 45a–45c) ──────────────────────────────
  // check = checklist rápido (45a) · guide = guia passo a passo · cam = foto do dia
  // (45b, só na manhã) · done = rotina concluída (45c).
  const [flow, setFlow] = useState<null | 'check' | 'guide' | 'cam' | 'done'>(null);
  const [run, setRun] = useState(0);            // passo atual do guia
  const [lit, setLit] = useState<number[]>([]); // produtos marcados no checklist
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const shootingRef = useRef(false);
  const cameraRef = useRef<CameraView>(null);
  const [camPermission, requestCamPermission] = useCameraPermissions();
  const [openStep, setOpenStep] = useState(-1);
  const [cronOpen, setCronOpen] = useState(false);
  // Folha "Escolher produto" (passo aberto nela; null = fechada).
  const [escolherPasso, setEscolherPasso] = useState<PassoRotina | null>(null);
  // Modo "Editar rotina" (Fase 3) + folha "Novo/Editar passo" + rolagem travada no arraste.
  const [editando, setEditando] = useState(false);
  const [passoModo, setPassoModo] = useState<PassoSheetModo | null>(null);
  const [scrollOn, setScrollOn] = useState(true);
  // Passo NOVO criado sem nome para escolher o produto: se ela fechar a folha sem
  // escolher, o passo (sem nome e sem produto) é desfeito — o passo precisa de um dos dois.
  const passoNovoSemNome = useRef<string | null>(null);
  useFocusEffect(useCallback(() => () => { setEditando(false); setScrollOn(true); }, []));
  const player = useAudioPlayer(require('../../../assets/sounds/check.mp3'));
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  // [dev] Diagnóstico do "fluxo fechou sozinho": registra quem fechou e se a tela foi
  // recriada (o que zeraria o fluxo). Some do build de produção (__DEV__ é false).
  useEffect(() => {
    if (!__DEV__) return;
    console.log('[rotina] tela montada');
    return () => console.log('[rotina] tela desmontada');
  }, []);
  const closeFlow = (origin: string) => {
    if (__DEV__ && flow) {
      console.log(`[rotina] fluxo fechado (${flow ?? '-'}) por: ${origin}`, new Error().stack?.split('\n').slice(1, 6).join('\n'));
    }
    setFlow(null);
  };

  // Fluxo em andamento gravado por dia + período (lib/routineProgress): se a tela for
  // recriada ou o app morrer no meio, reabre onde parou. O checklist/guia grava a cada
  // toque; a foto do dia grava a etapa; a concluída apaga.
  const flowLoadedRef = useRef(false); // não grava nada antes de ler o que havia
  useEffect(() => {
    if (!flowLoadedRef.current) return;
    if (flow === 'check' || flow === 'guide' || flow === 'cam') {
      void saveRoutineFlow(period, { step: flow, open: true, lit, run });
    } else if (flow === 'done') {
      void clearRoutineFlow(period);
    }
  }, [flow, lit, run, period]);
  // Guarda o progresso sem reabrir sozinho (fechou no X / foi escolher produto).
  const parkFlow = () => {
    if (flow === 'check' || flow === 'guide') void saveRoutineFlow(period, { step: flow, open: false, lit, run });
    else if (flow === 'cam') void clearRoutineFlow(period);
  };

  // Passos exibidos: os da MINHA ROTINA; enquanto ela não existe, os da ideal (com
  // código sintético e sem produto — é só o vão até a cópia ser criada).
  const minhaList = minha ? (am ? minha.am : minha.pm) : [];
  const usandoMinha = minhaList.length > 0;

  // (12/nov/2026, pedido do produto: os cards dos passos não mostram mais a faixa de preço —
  // "Custo-benefício", "Médio"…; ela continua no detalhe do produto e na folha "Escolher produto".)

  // ── Tutorial de primeiro acesso (réplica do Claude Design 54a/54b) ──────────
  // Uma vez por conta (`users.rotina_intro_status` null). As 3 opções gravam pelo `escolherIntro`.
  // Com a dica de um desafio ativa, a intro espera (o desafio da rotina a substitui:
  // `rotina_intro_status = 'guiado'`, lib/missoes.ts).
  // 16/nov/2026 (pedido do produto): ele abre NA HORA do toque na aba. Os passos do tutorial
  // são genéricos, então ele não espera a Minha rotina, a ideal nem a rotina carregarem (antes
  // esperava e levava ~3 s, com a Rotina aparecendo por trás). O status vem do cache, que a
  // home já preenche (`rotinaintro:<uid>`); sem cache, um véu cobre a Rotina até a resposta.
  const guia = useGuia();
  // Pós-compra v2 (lib/filaProdutosCasa.ts): ela já escaneou os produtos de casa e eles ainda
  // estão na fila do aparelho. A Rotina não pede o scan de novo (sem tutorial) e mostra
  // "Estamos montando sua rotina com os seus produtos" até o envio dar certo.
  const filaCasa = useFilaCasa();
  const montandoCasa = filaCasa.pendente && !!userId && filaCasa.userId === userId;
  useFocusEffect(useCallback(() => {
    if (montandoCasa) void tentarEnviarFila(userId);
  }, [montandoCasa, userId]));
  const montandoAntes = useRef(montandoCasa);
  useEffect(() => {
    // Enviou: a conta agora está marcada ("já escaneou") e o lote existe — recarrega os dois.
    if (montandoAntes.current && !montandoCasa) { void refreshIntro(); void refreshLote(); }
    montandoAntes.current = montandoCasa;
  }, [montandoCasa]);
  // Sem fotos no pós-compra ("Não tenho produtos agora", lib/avisoSemFotos.ts): na 1ª abertura, o
  // aviso "Montei com sugestões do catálogo" fica NO LUGAR do tutorial (que faria a mesma
  // pergunta). "Escanear" grava a intro como 'escanear' e abre o lote; dispensar grava 'depois'.
  // null = ainda lendo (o tutorial espera, para não piscar).
  const [semFotos, setSemFotos] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) return;
    let vivo = true;
    void avisoSemFotosPendente(userId).then((v) => { if (vivo) setSemFotos(v); });
    return () => { vivo = false; };
  }, [userId]);
  const introConhecido = introEscolhida !== null || introState !== 'loading';
  const avisoSemFotosVisivel = semFotos === true && introEscolhida === null && introDb != null && introDb.status === null
    && !editando && !guia && !montandoCasa;
  // Quem passou pelo balão 1 do tutorial da Home v2 (1.72) já começou a rotina por lá: não vê
  // este tutorial (a pergunta "Quer usar o que já tem em casa?" saiu do caminho dela).
  const homeV2 = useTutorialHomeV2((s) => !!(userId && s.porConta[userId]?.b1));
  const tutorialVisivel = introEscolhida === null && introDb != null && introDb.status === null
    && !editando && !guia && !montandoCasa && semFotos === false && !homeV2;
  useEffect(() => {
    if (!avisoSemFotosVisivel || !userId) return;
    trackFora('aviso_sem_fotos_visto', {});
    void avisoSemFotosVisto(userId);
  }, [avisoSemFotosVisivel, userId]);
  const [introVenceu, setIntroVenceu] = useState(false);
  useEffect(() => {
    if (introConhecido) return;
    const id = setTimeout(() => setIntroVenceu(true), 4000); // teto: se não responder, segue sem tutorial
    return () => clearTimeout(id);
  }, [introConhecido]);
  const cobrirRotina = !introConhecido && !introVenceu;
  // O tutorial cobre a tela inteira; a navbar (no `_layout`) ficaria por cima: some enquanto ele está aberto.
  useFocusEffect(useCallback(() => {
    setTabBarVisible(!tutorialVisivel);
  }, [tutorialVisivel, setTabBarVisible]));

  const rawList: RawStep[] = usandoMinha
    ? minhaList.map((p) => ({ name: p.nome ?? '', ingredient: p.ingrediente ?? '', instruction: p.instrucao ?? '', steps: p.comoUsar ?? undefined }))
    : (am ? amRaw : pmRaw);
  const stepKey = (i: number): StepKey => (usandoMinha ? minhaList[i].id : `ideal:${period}:${i}`);
  const done = doneSteps[period];
  // Dia da semana da SESSÃO (até 04:00 ainda é ontem): passo que não vale hoje sai do
  // checklist/guia/contagem e aparece apagado na lista (decisão 4).
  const hojeDia = diaDaSemana(sessionDate(now));
  const finAt = hist[dateKey(sessionDate(now))]?.[period];
  // Conta de teste (20261207, `lib/contaTeste`): a rotina nunca fica "feita" e abre a qualquer hora.
  const contaTeste = useContaTeste();
  const finToday = !!finAt && !contaTeste;
  // "Feita às 7:18" (design 41f) — horário real em que a cerimônia gravou a rotina.
  const finLabel = finAt ? t('Feita às {{hora}}', { hora: emIngles ? horaEn(new Date(finAt).getHours(), new Date(finAt).getMinutes()) : `${new Date(finAt).getHours()}:${String(new Date(finAt).getMinutes()).padStart(2, '0')}` }) : '';
  // Sequência = um número só (dias ativos seguidos), do SERVIDOR. Logo depois de concluir,
  // vale o número que o servidor devolveu (seqServidor); sem rede, o do celular.
  const { data: estadoCartas, refresh: refreshEstado } = useEstadoCartas();
  // Puxar para atualizar (10/nov/2026): as mesmas consultas da tela.
  const puxar = usePuxarParaAtualizar([refreshProtocolo, refreshExtras, refreshMinha, refreshIdeal, refreshLote, refreshIntro, refreshEstado], insets.top);
  const [seqServidor, setSeqServidor] = useState<number | null>(null);
  const streak = seqServidor ?? estadoCartas?.sequencia.atual ?? routineDayStreak(hist, now);

  const stepsAll = rawList.map((raw, i) => {
    const name = (raw?.name ?? '').trim();
    const ingredient = (raw?.ingredient ?? '').trim();
    // Produto do passo vem da Minha rotina (servidor), já com o recorte sem fundo.
    const prod = usandoMinha ? minhaList[i].produto : null;
    const chosen = prod && (prod.recorteUrl || prod.imagemUrl) ? prod : null;
    return {
      i, key: stepKey(i), name, ingredient, instruction: howOf(raw),
      chosen, hasProd: !!chosen,
      img: chosen ? (chosen.recorteUrl ?? chosen.imagemUrl ?? '') : '', cut: !!chosen?.recorteUrl, // recorte sem fundo quando pronto
      tint: chosen ? PRODUCT_BG : NO_PRODUCT_BG,
      // O status ("Quero comprar"/"Acabou") nunca vai no nome; aparece só na ficha do produto.
      pline: chosen ? [chosen.marca, chosen.nome].filter(Boolean).join(' · ') : t('Ver sugestões'),
      // Faixa de preço: só produto do catálogo (escaneado não tem `catalogoId`).
      // Ícone da categoria (sem produto) e o nome para mostrar onde cabe um só (nome
      // do passo; sem ele, o do produto) — o nome do passo é opcional (Fase 3).
      tipo: tipoDoPasso(name, ingredient),
      titulo: name || (chosen ? [chosen.marca, chosen.nome].filter(Boolean).join(' · ') : t('Passo')),
      // Aviso do produto pra pele dela (Fase 2): texto pequeno embaixo do produto.
      // (`?.`: o cache da tela pode trazer um passo salvo antes do campo existir.)
      aviso: usandoMinha && chosen && minhaList[i].aviso && minhaList[i].aviso.nivel !== 'nenhum' ? minhaList[i].aviso : null,
      // Passo não diário: dias na ordem da semana (null = todo dia → sem selo).
      dias: usandoMinha ? diasDoPasso(minhaList[i].dias) : null,
      hoje: usandoMinha ? passoValeNoDia(minhaList[i], hojeDia) : true,
    };
  });
  // Card da ideal (Fase 4): passos da ideal deste período que nenhum passo dela cobre.
  const idealDoPeriodo = ideal ? ideal[period] : [];
  const cardIdeal = ideal && idealDoPeriodo.length
    ? (() => {
      const cob = calcularCobertura(idealDoPeriodo, minhaList);
      return { mudou: ideal.mudou, total: idealDoPeriodo.length, faltam: idealDoPeriodo.filter((p) => !cob.has(p.indice)).map((p) => p.nome) };
    })()
    : null;

  // Os passos DE HOJE — checklist, guia, contagem e "concluir" usam só estes.
  const steps = stepsAll.filter((st) => st.hoje);
  const n = steps.length;
  const k = steps.filter((st) => done.includes(st.key)).length;
  // Número do círculo: só os passos de hoje (1…n, o mesmo n do contador). O de outro dia
  // (já apagado, com "Hoje não · Use só …") fica com o círculo vazio.
  const numeroDoDia = numerarDoDia(stepsAll.map((st) => st.hoje));
  const ft = steps.find((st) => !done.includes(st.key))?.i ?? -1; // índice na lista inteira

  // Toque em "Próximo passo": haptic + som + grava o passo (e a rotina no último).
  const completeStep = (key: StepKey) => {
    haptics.action();
    try { player.seekTo(0); player.play(); } catch {}
    markStepCompleted(period, key);
    trackFora('rotina_passo_marcado', { periodo: period, posicao: steps.findIndex((st) => st.key === key) + 1, fonte: 'guia' });
    setDoneSteps((d) => ({ ...d, [period]: d[period].includes(key) ? d[period] : [...d[period], key] }));
  };
  // Rotina concluída (pelo checklist ou pelo guia): todos os passos ficam feitos, a
  // rotina entra no histórico (sequência/semana) e — só na MANHÃ — vem a foto do dia.
  const finishRoutine = () => {
    haptics.success();
    try { player.seekTo(0); player.play(); } catch {}
    const keys = steps.map((st) => st.key);
    keys.forEach((key) => markStepCompleted(period, key));
    setDoneSteps((d) => ({ ...d, [period]: [...new Set([...d[period], ...keys])] }));
    const feita = markRoutineDone(period).then(() => getRoutineHistory().then(setHist));
    // Desafio 3 ("Fazer sua primeira rotina", 10/dez/2026): concluiu → "Pronto!".
    avancarGuiaDe('d3-marcar', 'd3-pronto', { periodo: period });
    // Servidor: sequência + carta do dia (sorteio). Sem rede, fica na fila e sobe depois.
    const noServidor = concluirRotina(period).then((r) => {
      const atual = (r?.sequencia as { atual?: number } | undefined)?.atual;
      if (typeof atual === 'number') setSeqServidor(atual);
    });
    // Já fez: o "ainda dá tempo" de hoje e a carta misteriosa não vão mais; o de amanhã
    // ganha a sequência nova (depois do histórico e da sequência gravados).
    void Promise.allSettled([feita, noServidor]).then(() => reagendarLembretes());
    setPhotoUri(null);
    if (am) {
      if (!camPermission?.granted) requestCamPermission();
      setFlow('cam');
    } else {
      setFlow('done');
    }
  };
  const nextStep = () => {
    if (steps[run]) completeStep(steps[run].key);
    if (run + 1 >= n) finishRoutine();
    else setRun(run + 1);
  };

  // Foto do dia: dispara, mostra o clarão e conclui; o envio roda em segundo plano
  // (falhar o upload não desfaz a rotina — ela já está concluída).
  const shoot = async () => {
    if (shootingRef.current) return;
    shootingRef.current = true;
    haptics.action();
    try {
      let uri: string | null = null;
      if (__DEV__ && !Device.isDevice) {
        // Simulador não tem câmera: em dev, a galeria fornece a foto.
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] as any, quality: 0.8 });
        uri = r.canceled ? null : r.assets?.[0]?.uri ?? null;
      } else {
        const pic = await cameraRef.current?.takePictureAsync({ quality: 0.8 });
        uri = pic?.uri ?? null;
      }
      if (!uri) return;
      const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1080 } }], {
        compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true,
      });
      setFlash(true);
      setPhotoUri(small.uri);
      const uid = await getUserId();
      if (uid && small.base64) {
        saveRoutinePhoto(uid, small.base64).catch((e) => console.warn('[foto do dia] falhou ao salvar', e));
      }
      setTimeout(() => { setFlash(false); setFlow('done'); }, 260);
    } catch (e) {
      console.warn('[foto do dia] falhou', e);
    } finally {
      shootingRef.current = false;
    }
  };
  const skipPhoto = () => { haptics.tap(); setPhotoUri(null); setFlow('done'); };

  // ── Herói ──────────────────────────────────────────────────────────────────
  // Antes do horário: "Sua rotina começa em" + contagem. Na janela da rotina:
  // "Rotina da manhã" + "N passos". Concluída hoje: "… concluída" + "Concluída".
  const agoraMin = now.getHours() * 60 + now.getMinutes();
  const amTime = extras?.amTime ?? DEFAULT_AM;
  const pmTime = extras?.pmTime ?? DEFAULT_PM;
  // Sem trava de horário desde a 1.71 (14/dez/2026): os dois períodos podem ser feitos a
  // qualquer hora; só a rotina já feita hoje não reabre. O horário dela vira informação:
  // a noite antes do horário ganha um aviso leve ("Ideal à noite…"); a manhã antes do
  // horário mostra só "Lembrete às H:MM".
  const canStart = !finToday;
  const noiteCedo = noiteAntesDoHorario(period, now, pmTime);
  const manhaCedo = am && agoraMin >= 4 * 60 && agoraMin < amTime;
  const fmtHora = (min: number) => {
    const h = Math.floor(min / 60) % 24;
    const m = min % 60;
    return emIngles ? horaEn(h, m) : `${h}:${String(m).padStart(2, '0')}`;
  };

  // Reabre o fluxo que estava ABERTO quando a tela foi recriada / o app morreu — uma
  // vez, quando a rotina já carregou. Checklist/guia só se a rotina daquele período
  // ainda não foi feita e a janela está aberta; a foto do dia só se a manhã já foi
  // concluída (é a etapa logo depois). Se a usuária já abriu outro fluxo, não mexe.
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const restoredRef = useRef(false);

  // `/protocolo?iniciar=am|pm` (link antigo da home): desde as regras novas das cartas
  // (05/nov/2026) o caminho é ÚNICO — vai para a lista do "Iniciar skincare" (`(app)/skincare`).
  // O parâmetro é consumido na hora para não reabrir ao voltar à aba.
  const { iniciar } = useLocalSearchParams<{ iniciar?: string }>();
  const pendingStartRef = useRef<'am' | 'pm' | null>(null);
  useEffect(() => {
    if (iniciar !== 'am' && iniciar !== 'pm') return;
    router.setParams({ iniciar: undefined } as any);
    router.push({ pathname: '/skincare', params: { periodo: iniciar, am: String(amTime), pm: String(pmTime) } } as any);
  }, [iniciar]);
  useEffect(() => {
    const p = pendingStartRef.current;
    if (!p || loadState !== 'ready' || period !== p) return;
    pendingStartRef.current = null;
    if (!canStart || !n || flowRef.current) return;
    restoredRef.current = true; // o pedido da home vale mais que reabrir o fluxo antigo
    flowLoadedRef.current = true;
    void getRoutineFlow(p).then((s) => {
      const resume = s && s.step !== 'cam' ? s : null;
      setLit(resume ? resume.lit.filter((i) => i < n) : []);
      setRun(resume ? Math.min(resume.run, n - 1) : 0);
      setFlow('guide');
    });
  }, [iniciar, loadState, period, canStart, n]);

  useEffect(() => {
    // Caminho único (regras novas): o checklist/guia antigo não reabre sozinho.
    if (CAMINHO_UNICO) return;
    if (restoredRef.current || loadState !== 'ready' || pendingStartRef.current) return;
    restoredRef.current = true;
    let alive = true;
    void Promise.all([getRoutineHistory(), getRoutineFlow('am'), getRoutineFlow('pm')]).then(([h, amF, pmF]) => {
      if (!alive) return;
      flowLoadedRef.current = true;
      if (flowRef.current) return;
      const today = h[dateKey(sessionDate())] ?? {};
      const other: 'am' | 'pm' = period === 'am' ? 'pm' : 'am';
      const cands: ['am' | 'pm', RoutineFlowState | null][] = [
        [period, period === 'am' ? amF : pmF],
        [other, other === 'am' ? amF : pmF],
      ];
      for (const [p, s] of cands) {
        if (!s?.open) continue;
        const len = (minha?.[p]?.length || (p === 'am' ? amRaw : pmRaw).length);
        const ok = s.step === 'cam' ? p === 'am' && !!today.am : !today[p] && len > 0;
        if (!ok) continue;
        if (p !== period) setPeriod(p);
        setLit(s.lit.filter((i) => i < len));
        setRun(Math.min(s.run, Math.max(0, len - 1)));
        if (s.step === 'cam') {
          setPhotoUri(null);
          if (!camPermission?.granted) requestCamPermission();
        }
        setFlow(s.step);
        if (__DEV__) console.log(`[rotina] fluxo reaberto onde parou: ${p} · ${s.step}`);
        break;
      }
    });
    return () => { alive = false; };
  }, [loadState]);
  const hero = finToday
    ? { label: am ? t('Rotina da manhã concluída') : t('Rotina da noite concluída'), big: t('Concluída') }
    : { label: am ? t('Rotina da manhã') : t('Rotina da noite'), big: n === 1 ? t('{{n}} passo', { n }) : t('{{n}} passos', { n }) };

  // ── Recomendações ──────────────────────────────────────────────────────────
  const marcos = [
    { l: t('2 semanas'), b: dicas[1] },
    { l: t('1 mês'), b: dicas[2] },
    { l: t('3 meses'), b: dicas[3] },
  ].map((m, i) => ({ ...m, cores: FLIP_CORES[i] }))
    .filter((m): m is { l: string; b: string; cores: FlipCores } => !!(m.b ?? '').trim());
  const cron = parseCronograma(dicas[4]);
  const alert = (dicas[0] ?? '').trim();

  // "Escolher/Trocar produto": abre a folha para o passo `i` da Minha rotina. Com o
  // checklist/guia aberto, guarda o progresso e fecha antes (dois Modais ao mesmo tempo
  // falham no iOS) — como antes, quando o toque levava à tela de Produtos.
  const abrirEscolher = (i: number) => {
    haptics.tap();
    if (!usandoMinha || !minhaList[i]) return; // vão antes da cópia existir: nada a escolher
    const passo = minhaList[i];
    const tinhaFluxo = flow != null;
    parkFlow();
    closeFlow('escolher produto');
    setTimeout(() => setEscolherPasso(passo), tinhaFluxo ? 350 : 0);
    // Dica do desafio 3: a próxima mora dentro da folha.
    avancarGuiaDe('d3-escolher', 'd3-folha');
  };

  // Ficha do produto (14/dez/2026): o toque num passo COM produto abre a ficha (`app/(app)/
  // ficha-produto`) no lugar do card que expandia; ela cresce a partir da miniatura do produto.
  // Passo sem produto continua como antes (expande; "Ver sugestões" abre a folha).
  const miniaturas = useRef<Record<number, View | null>>({});
  const abrirFichaDoPasso = (i: number) => {
    const passo = minhaList[i];
    const produto = stepsAll[i]?.chosen;
    if (!passo || !produto) return;
    haptics.tap();
    abrirFicha({
      chave: passo.id, passo, produto,
      numero: numeroDoDia[i] ?? null,
      posicao: i + 1,
      anterior: i > 0 && minhaList[i - 1] ? nomeDoPasso(minhaList[i - 1]) : null,
      aoMudar: () => { if (userId) invalidateCache(`minharotina:${userId}`); void refreshMinha(); },
    });
    abrirComOrigem(miniaturas.current[i], `ficha:${passo.id}`, 11,
      () => router.push({ pathname: '/ficha-produto', params: { passo: passo.id } } as any));
  };

  // ── Dica do desafio 3 (lib/guia.ts) ────────────────────────
  // Abre no período escolhido (o mais perto de completo) e destaca o "+" do 1º passo vazio.
  const guiaEscolher = guia?.passo === 'd3-escolher';
  useEffect(() => {
    if (guiaEscolher && guia?.periodo && guia.periodo !== period) { setPeriod(guia.periodo); setOpenStep(-1); }
  }, [guiaEscolher, guia?.periodo]); // eslint-disable-line react-hooks/exhaustive-deps
  // Atalho "Escanear vários de uma vez" do balão: o lote (mesma entrada da intro).
  useEffect(() => onAtalhoGuia(() => abrirMontarRotina(router, loteHoje, 'guia')), [router, loteHoje]);

  // ── Modo "Editar rotina" (Fase 3) ────────────────────────────────────────────
  const itensEdicao: ItemEditavel[] = minhaList.map((p) => ({
    id: p.id,
    nome: nomeDoPasso(p),
    sub: [
      p.produto ? [p.produto.marca, p.produto.nome].filter(Boolean).join(' · ') : t('Sem produto'),
      p.dias?.length ? p.dias.map(diaCurto).join(' · ') : null,
    ].filter(Boolean).join('  ·  '),
    img: p.produto ? (p.produto.recorteUrl ?? p.produto.imagemUrl) : null,
  }));
  const reordenar = async (ids: string[]) => {
    try {
      await reordenarPassos(ids);
      trackFora('rotina_editada', { tipo: 'reordenar', passos: ids.length });
    } catch (e) {
      console.warn('[rotina] reordenar falhou:', e);
      haptics.error();
      Alert.alert(t('Não deu pra salvar a nova ordem'), t('Tente de novo em instantes.'));
    } finally {
      void refreshMinha();
    }
  };
  const confirmarRemover = (id: string) => {
    haptics.warning();
    Alert.alert(t('Remover esse passo da sua rotina?'), undefined, [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Remover'), style: 'destructive', onPress: async () => {
          try {
            await removerPasso(id);
            trackFora('rotina_editada', { tipo: 'remover_passo' });
            haptics.success();
          } catch (e) {
            console.warn('[rotina] remover falhou:', e);
            haptics.error();
            Alert.alert(t('Não deu pra remover o passo'), t('Tente de novo em instantes.'));
          } finally {
            void refreshMinha();
          }
        },
      },
    ]);
  };

  // "Iniciar skincare" da aba Rotina (regras novas das cartas, 05/nov/2026): abre o MESMO
  // caminho do "Iniciar skincare" da home — a lista do período → concluir → check-in →
  // carta → mural (`(app)/skincare`). O checklist/guia antigo (45a) fica no código, fora do caminho.
  const startRun = () => {
    if (!n) return;
    haptics.action();
    if (CAMINHO_UNICO) {
      router.push({ pathname: '/skincare', params: { periodo: period, am: String(amTime), pm: String(pmTime) } } as any);
      return;
    }
    flowLoadedRef.current = true;
    void getRoutineFlow(period).then((s) => {
      const resume = s && s.step !== 'cam' ? s : null;
      setLit(resume ? resume.lit.filter((i) => i < n) : []);
      setRun(resume ? Math.min(resume.run, n - 1) : 0);
      setFlow(resume?.step ?? 'check');
    });
  };
  const stopRun = (origin: string) => {
    haptics.tap();
    const wasDone = flow === 'done';
    parkFlow();
    closeFlow(origin);
    if (wasDone) requestAppReview();
  };
  const toggleLit = (i: number) => {
    haptics.select();
    if (!lit.includes(i)) trackFora('rotina_passo_marcado', { periodo: period, posicao: i + 1, fonte: 'checklist' });
    setLit((l) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i]));
  };

  // 81t/81u · "Compartilhar com o grupo?" sobe 500 ms depois da concluída (45c), a cada
  // rotina. Com grupo, vira um check-in (Novo check-in já com a rotina, os grupos e, de
  // manhã, a Foto do dia); sem grupo, convida a criar um.
  const [folhaGrupo, setFolhaGrupo] = useState(false);
  useEffect(() => {
    if (flow !== 'done') { setFolhaGrupo(false); return; }
    const t = setTimeout(() => setFolhaGrupo(true), 500);
    return () => clearTimeout(t);
  }, [flow]);
  const sairParaGrupo = (destino: object | string) => {
    setFolhaGrupo(false);
    parkFlow();
    closeFlow('compartilhar com o grupo');
    setTimeout(() => router.push(destino as any), 320);
  };

  const rs = flow === 'guide' ? steps[Math.min(run, n - 1)] : null;
  const modalVisible = flow != null;

  // Caminho "conhecer" do tutorial v2 (modo zero, lib/tutorialHomeV2.ts): alvos dos balões 2
  // (1º passo) e 3 ("Iniciar skincare"), o toque no 1º passo vindo do balão e o sinal de que a
  // aba está livre (lista pronta, nada por cima).
  const tutPasso1 = useCoachMark('rot-passo1');
  const tutIniciar = useCoachMark('rot-iniciar', { enabled: !finToday });
  const tocarPasso1Ref = useRef<() => void>(() => {});
  tocarPasso1Ref.current = () => {
    const p = stepsAll[0];
    if (!p) return;
    if (p.hasProd && usandoMinha) { abrirFichaDoPasso(p.i); return; }
    haptics.tap(); setOpenStep(p.i);
  };
  useEffect(() => aoTocarPasso1(() => tocarPasso1Ref.current()), []);
  // "Por que essa rotina é sua" (1.72): abre sozinha na 1ª visita depois do balão 1 do tutorial v2
  // (uma vez por pessoa); os balões 2 e 3 do caminho "conhecer" esperam ela fechar.
  const contaV2 = useTutorialHomeV2((st) => (userId ? st.porConta[userId] : undefined));
  const porQuePendente = !!contaV2?.b1 && !contaV2.porQueVisto;
  const podeAbrirPorQue = focada && loadState === 'ready' && stepsAll.length > 0 && !editando && !guia
    && !montandoCasa && !avisoSemFotosVisivel && !tutorialVisivel && !modalVisible && !passoModo && !folhaGrupo;
  const abriuPorQue = useRef(false);
  // Pré-carrega assim que a tela está pendente: ela abre já com os dados, animando de primeira.
  useEffect(() => { if (porQuePendente && focada) void preCarregarPorQue().catch(() => {}); }, [porQuePendente, focada]);
  useEffect(() => {
    if (!porQuePendente || !podeAbrirPorQue || abriuPorQue.current) return;
    abriuPorQue.current = true;
    const id = setTimeout(() => {
      router.push({ pathname: '/por-que-rotina', params: { origem: contaV2?.caminho === 'conhecer' ? 'tutorial' : 'primeira' } } as any);
    }, 350);
    return () => { clearTimeout(id); abriuPorQue.current = false; };
  }, [porQuePendente, podeAbrirPorQue]); // eslint-disable-line react-hooks/exhaustive-deps
  const abrirPorQue = () => {
    haptics.tap();
    void preCarregarPorQue().catch(() => {});
    router.push({ pathname: '/por-que-rotina', params: { origem: 'link' } } as any);
  };
  const rotinaLivreAgora = podeAbrirPorQue && !porQuePendente;
  useEffect(() => { publicarRotinaLivre(rotinaLivreAgora); }, [rotinaLivreAgora]);
  useEffect(() => () => publicarRotinaLivre(false), []);
  const doneSub = photoUri ? t('Foto do dia salva') : (am ? t('Sem foto hoje') : t('Até amanhã de manhã'));
  // Linha da sequência na 45c. Qualquer rotina concluída já vale o dia, então hoje
  // sempre conta. Inclui a rotina recém-concluída mesmo antes de o histórico
  // (AsyncStorage) responder, para não piscar um número menor.
  const todayKey = dateKey(sessionDate(now));
  const histNow: RoutineHistory = {
    ...hist,
    [todayKey]: { ...hist[todayKey], [period]: hist[todayKey]?.[period] ?? Date.now() },
  };
  // "N dias seguidos" conta DIAS (routineDayStreak), não os pontos do streak.
  const doneStreak = seqServidor ?? routineDayStreak(histNow, now);
  const doneStreakLine = doneStreak === 1 ? t('{{n}} dia seguido', { n: doneStreak }) : t('{{n}} dias seguidos', { n: doneStreak });

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <LinearGradient colors={BG[period]} locations={BG_STOPS} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.circleWhite} pointerEvents="none" />
      <View style={styles.circleBlob} pointerEvents="none" />

      <ScrollView showsVerticalScrollIndicator={false} scrollEnabled={scrollOn} refreshControl={puxar} contentContainerStyle={{ paddingBottom: fimDaLista }}>
        <View style={{ height: insets.top + 15 }} />

        {/* ── Cabeçalho: foto + "Sua rotina" · sequência ─────────────────── */}
        <View style={styles.hdrRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 32, height: 32 }}>
              {extras?.foto ? (
                <Image source={{ uri: extras.foto }} style={styles.avatar} />
              ) : (
                <InicialAvatar nome={extras?.nome} tamanho={32} style={styles.avatar} />
              )}
              <View style={styles.avatarDot} />
            </View>
            <Text style={{ fontSize: 17, fontWeight: '400', letterSpacing: -0.3, color: INK }}>{t('Sua rotina')}</Text>
          </View>
          {/* O foguinho da sequência saiu da Rotina (12/nov/2026, pedido do produto). Na home ele
              fica — lá abre as conquistas. */}
          {/* Link discreto para rever "Por que essa rotina é sua" (1.72). */}
          {loadState === 'ready' && n > 0 && (
            <TouchableOpacity onPress={abrirPorQue} hitSlop={10} activeOpacity={0.6} accessibilityRole="button">
              <Text style={{ fontSize: 14, fontWeight: '600', letterSpacing: -0.2, color: PINK_TEXT }}>{t('Por que essa rotina?')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ── Manhã / Noite ─────────────────────────────────────────────── */}
        <SeletorPeriodo valor={period} onChange={(v) => { setPeriod(v); setOpenStep(-1); }} style={{ marginTop: 18 }} />

        {loadState === 'loading' || loadState === 'generating' ? (
          <View style={{ paddingTop: 64, alignItems: 'center', gap: 14 }}>
            <ActivityIndicator size="large" color={PINK} />
            <Text style={{ fontSize: 15, color: MUTED }}>
              {loadState === 'generating' ? t('Montando seu protocolo…') : t('Carregando sua rotina…')}
            </Text>
          </View>
        ) : loadState === 'ready' && n > 0 ? (
          <>
            {/* ── Herói ─────────────────────────────────────────────────── */}
            <Text style={styles.heroLabel}>{hero.label}</Text>
            <Text style={styles.heroBig}>{hero.big}</Text>
            {/* Título do período tirado dos passos dela (não mais fixo). */}
            <Text style={styles.heroSub}>{focoDoPeriodo(stepsAll.map((s) => s.tipo))}</Text>
            {finToday ? (
              // Concluída — "linha simples" do design 41f: check rosa + "Feita às H:MM".
              // Não é botão: a rotina não reabre no mesmo dia.
              <View style={styles.doneLine}>
                <View style={styles.doneLineCheck}>
                  <Svg width={14} height={14} viewBox="0 0 24 24">
                    <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </View>
                <Text style={styles.doneLineText}>{finLabel}</Text>
              </View>
            ) : (
              <View style={{ marginTop: 26, alignItems: 'center' }}>
                {/* Nunca trava por horário (1.71); só some quando a rotina de hoje já foi feita. */}
                <View {...tutIniciar}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={!canStart}
                  onPress={startRun}
                  accessibilityState={{ disabled: !canStart }}
                  style={styles.heroBtn}
                >
                  <Svg width={13} height={14} viewBox="0 0 13 14">
                    <Path d="M1 1.6v10.8c0 .8.9 1.3 1.6.9l9-5.4c.6-.4.6-1.3 0-1.7l-9-5.4C1.9.4 1 .8 1 1.6z" fill="#fff" />
                  </Svg>
                  <Text style={styles.heroBtnText}>{t('Iniciar skincare')}</Text>
                </TouchableOpacity>
                </View>
                {noiteCedo ? (
                  <Text style={styles.heroNota}>{t('Ideal à noite, mas você pode fazer agora.')}</Text>
                ) : manhaCedo ? (
                  <Text style={styles.heroNota}>{t('Lembrete às {{hora}}', { hora: fmtHora(amTime) })}</Text>
                ) : null}
              </View>
            )}

            {/* ── Seus passos (linha do tempo) ─────────────────────────────── */}
            <View style={styles.listHead}>
              <Text style={styles.sectionTitle}>{am ? t('Seus passos · Manhã') : t('Seus passos · Noite')}</Text>
              {editando ? (
                <TouchableOpacity onPress={() => { haptics.select(); setEditando(false); }} hitSlop={10} accessibilityLabel={t('Concluir edição da rotina')}>
                  <Text style={styles.okTxt}>{t('OK')}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={{ fontSize: 15, color: MUTED }}>{`${finToday ? n : k}/${n}`}</Text>
              )}
            </View>
            <View style={{ marginTop: 12, paddingLeft: 14, paddingRight: 18 }}>
              {editando ? (
                <>
                  <ListaEditavel
                    itens={itensEdicao}
                    onReordenar={(ids) => { void reordenar(ids); }}
                    onArrastando={(ativo) => setScrollOn(!ativo)}
                    onRemover={confirmarRemover}
                    onAbrir={(id) => { const p = minhaList.find((x) => x.id === id); if (p) { haptics.tap(); setPassoModo({ tipo: 'editar', passo: p }); } }}
                  />
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => { haptics.tap(); setPassoModo({ tipo: 'novo', periodo: period }); }}
                    style={styles.novoPasso}
                    accessibilityLabel={t('Novo passo')}
                  >
                    <PlusIcon size={16} />
                    <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: -0.3, color: PINK_TEXT }}>{t('Novo passo')}</Text>
                  </TouchableOpacity>
                </>
              ) : stepsAll.map((s) => {
                const open = openStep === s.i;
                const primeiroVazio = stepsAll.find((x) => !x.hasProd)?.i ?? -1;
                return (
                  <View key={`${period}-${s.i}`} style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ width: 30, alignItems: 'center' }}>
                      {finToday && s.hoje ? (
                        // Rotina concluída (41f): todo passo DE HOJE vira check rosa (o de outro
                        // dia não foi feito: fica com o círculo vazio, abaixo).
                        <View style={[styles.num, styles.numDone]}>
                          <Svg width={14} height={14} viewBox="0 0 24 24">
                            <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
                          </Svg>
                        </View>
                      ) : (
                        <View style={[styles.num, s.i === ft ? { borderWidth: 2, borderColor: PINK } : { borderWidth: 1.5, borderColor: '#F4C2D7' }]}>
                          <Text style={{ fontSize: 15, fontWeight: '600', color: PINK_TEXT }}>{numeroDoDia[s.i] ?? ''}</Text>
                        </View>
                      )}
                      <DottedLine color={done.includes(s.key) ? PINK : 'rgba(192,32,106,0.28)'} hidden={s.i === stepsAll.length - 1} />
                    </View>
                    <View style={[styles.stepCard, open ? styles.stepCardOpen : styles.stepCardClosed, !s.hoje && { opacity: 0.5 }]} {...(s.i === stepsAll[0]?.i ? tutPasso1 : {})}>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => {
                          if (s.hasProd && usandoMinha) { abrirFichaDoPasso(s.i); return; }
                          haptics.tap(); setOpenStep(open ? -1 : s.i);
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}
                      >
                        {s.hasProd ? (
                          <View ref={(r) => { miniaturas.current[s.i] = r; }} collapsable={false} style={[styles.tile, { backgroundColor: s.tint }, finToday && { opacity: 0.55 }]}>
                            <ExpoImage source={{ uri: s.img }} style={{ width: 42, height: 42 }} contentFit="contain" />
                          </View>
                        ) : guiaEscolher && s.i === primeiroVazio ? (
                          // Dica do desafio 3: o "+" do 1º passo vazio é o alvo.
                          <AlvoGuia chave="rot-escolher">
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => abrirEscolher(s.i)}
                              accessibilityLabel={t('Ver sugestões para {{passo}}', { passo: s.titulo })}
                              style={[styles.tile, { backgroundColor: s.tint }, finToday && { opacity: 0.55 }]}
                            >
                              <StepIcon tipo={s.tipo} size={24} />
                            </TouchableOpacity>
                          </AlvoGuia>
                        ) : (
                          // Sem produto: o quadradinho "+" é um botão próprio e vai direto
                          // escolher o produto. O resto do card continua abrindo/fechando.
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => abrirEscolher(s.i)}
                            accessibilityLabel={t('Ver sugestões para {{passo}}', { passo: s.titulo })}
                            style={[styles.tile, { backgroundColor: s.tint }, finToday && { opacity: 0.55 }]}
                          >
                            <StepIcon tipo={s.tipo} size={24} />
                          </TouchableOpacity>
                        )}
                        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                          {/* Card mais limpo (pedido do usuário): sem a categoria. O nome do passo
                              vira o texto pequeno de cima e o produto sobe para o centro — ou
                              "Ver sugestões" em rosa (10/dez/2026; antes "Escolher produto"), se
                              ainda não houver produto. */}
                          {/* Nome do passo + produto: nome pequeno em cima, produto grande.
                              Só produto: só ele, grande. Só nome: nome grande + "Escolher
                              produto". Nenhum dos dois: "Escolher produto" grande. */}
                          {s.hasProd && !!s.name && (
                            <Text style={{ fontSize: 13, fontWeight: '500', color: MUTED }} numberOfLines={1}>{s.name}</Text>
                          )}
                          {/* O "Escolher produto" rosa é um botão próprio: abre direto a folha,
                              sem expandir o card. O resto do card continua abrindo/fechando. */}
                          {!s.hasProd && !s.name ? (
                            <TouchableOpacity
                              activeOpacity={0.6}
                              onPress={() => abrirEscolher(s.i)}
                              hitSlop={{ top: 8, bottom: 8 }}
                              accessibilityLabel={t('Ver sugestões para {{passo}}', { passo: s.titulo })}
                              style={{ alignSelf: 'flex-start' }}
                            >
                              <Text style={[styles.stepName, { color: PINK_TEXT }]} numberOfLines={2}>{t('Ver sugestões')}</Text>
                            </TouchableOpacity>
                          ) : (
                            <Text
                              style={[styles.stepName, finToday && styles.stepNameDone]}
                              numberOfLines={2}
                              lineBreakStrategyIOS="push-out"
                            >
                              {s.hasProd ? s.pline : s.name}
                            </Text>
                          )}
                          {!s.hasProd && !!s.name && (
                            <TouchableOpacity
                              activeOpacity={0.6}
                              onPress={() => abrirEscolher(s.i)}
                              hitSlop={{ top: 8, bottom: 8 }}
                              accessibilityLabel={t('Ver sugestões para {{passo}}', { passo: s.titulo })}
                              style={{ alignSelf: 'flex-start' }}
                            >
                              <Text style={{ fontSize: 15, fontWeight: '500', letterSpacing: -0.3, color: PINK_TEXT }}>{t('Ver sugestões')}</Text>
                            </TouchableOpacity>
                          )}
                          {/* Sem a tag de status ("Sugestão · você ainda não tem") e sem o selo de
                              frequência ("3x por semana · …") no card (14/dez/2026, pedido do Felipe:
                              poluíam a lista). Os dois estão na ficha do produto (tag e "Como usar");
                              o passo de outro dia continua apagado, com o círculo vazio. */}
                        </View>
                        {s.hasProd && usandoMinha ? (
                          // Abre a ficha do produto (outra tela): seta para o lado.
                          <Svg width={18} height={18} viewBox="0 0 24 24">
                            <Path d="M9 6l6 6-6 6" fill="none" stroke="#A39A9F" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
                          </Svg>
                        ) : <Chevron open={open} />}
                      </TouchableOpacity>
                      {open && (
                        <View style={styles.stepBody}>
                          {!!s.dias && <Text style={[styles.stepInstruction, { fontWeight: '700', color: INK }]}>{fraseFrequencia(s.dias)}</Text>}
                          <Text style={[styles.stepInstruction, !!s.dias && { paddingTop: 0, marginTop: -6 }]} lineBreakStrategyIOS="push-out">{s.instruction}</Text>
                          {/* Observação da IA sobre o produto dela: só com o card aberto (pedido do usuário). */}
                          {!!s.aviso && (
                            <Text style={[styles.stepAviso, s.aviso.nivel === 'forte' && { color: '#B42318' }]}>
                              {s.aviso.texto ? t(s.aviso.texto) : s.aviso.texto}
                            </Text>
                          )}
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => abrirEscolher(s.i)}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}
                          >
                            <Text style={{ fontSize: 15, fontWeight: '500', letterSpacing: -0.3, color: PINK_TEXT }}>
                              {s.hasProd ? t('Trocar produto') : t('Ver sugestões')}
                            </Text>
                            <Svg width={14} height={14} viewBox="0 0 24 24">
                              <Path d="M9 6l6 6-6 6" fill="none" stroke={PINK_TEXT} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                            </Svg>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })}
              {/* "Editar rotina" (Fase 3): liga o modo Editar — reordenar, remover, novo
                  passo, dias. (Antes abria o chat; a mudança pela NIKS volta na Fase 8.) */}
              {!editando && usandoMinha && <TouchableOpacity
                activeOpacity={0.6}
                onPress={() => { haptics.select(); setOpenStep(-1); setEditando(true); }}
                style={{ marginTop: 10, marginLeft: -14, marginRight: -18, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: PINK_TEXT }}>{t('Editar rotina')}</Text>
              </TouchableOpacity>}
              {/* Scan em lote "Montar minha rotina com meus produtos": entrada permanente
                  abaixo da lista (a intro da Fase 7 é a primeira; quem escolheu "Fazer
                  isso depois" vê o card no topo em vez deste link). */}
              {/* Card da rotina ideal — réplica do Claude Design (NiksIdealFlo 53n/53o, card
                  "simples"): encostado à direita (sai 24 além da borda), abre a folha no toque.
                  Margens do design (102 / -24 da tela) descontando o padding da lista (14 / 18). */}
              {!editando && usandoMinha && !!cardIdeal && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => tocarCardIdeal(cardIdeal.mudou)}
                  style={styles.idealCard}
                >
                  <Text style={styles.idealTitulo}>
                    {cardIdeal.mudou
                      ? t('Sua rotina ideal mudou com o novo scan')
                      : cardIdeal.faltam.length
                        ? t('Sua rotina já tem {{tem}} dos {{total}} passos ideais para você\u00A0✓', { tem: cardIdeal.total - cardIdeal.faltam.length, total: cardIdeal.total })
                        : t('Sua rotina cobre tudo que a sua pele precisa\u00A0✓')}
                  </Text>
                  <View style={{ height: 24, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.idealLink}>{cardIdeal.mudou ? t('Ver o que mudou') : t('Ver rotina ideal')}</Text>
                    <Svg width={13} height={13} viewBox="0 0 24 24">
                      <Path d="M9 6l6 6-6 6" fill="none" stroke={PINK_TEXT} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                  </View>
                </TouchableOpacity>
              )}
            </View>

            {/* ── O que esperar ───────────────────────────────────────────── */}
            {marcos.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { marginTop: 30, paddingHorizontal: 18 }]}>{t('O que esperar')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 9 }} contentContainerStyle={{ gap: 9, paddingHorizontal: 18 }}>
                  {marcos.map((m) => <FlipCard key={m.l} label={m.l} body={m.b} cores={m.cores} />)}
                </ScrollView>
              </>
            )}

            {/* ── Como introduzir os ativos ───────────────────────────────── */}
            {(cron.length > 0 || !!alert) && (
              <View style={styles.cronCard}>
                {/* Fechado por padrão: o toque no cabeçalho abre o cronograma e o aviso. */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    haptics.tap();
                    LayoutAnimation.configureNext(LayoutAnimation.create(260, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
                    setCronOpen((o) => !o);
                  }}
                  style={[styles.cronHead, !cronOpen && { borderBottomWidth: 0 }]}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.sectionTitle}>{t('Como introduzir os ativos')}</Text>
                    <Text style={{ fontSize: 15, letterSpacing: -0.2, color: MUTED }}>{t('Sem agredir a pele')}</Text>
                  </View>
                  <Chevron open={cronOpen} />
                </TouchableOpacity>
                {cronOpen && cron.map((c, i) => (
                  <View key={i} style={[styles.cronRow, i > 0 && { borderTopWidth: 1, borderTopColor: '#EFE8EB' }]}>
                    <Text style={styles.cronWeek}>{c.week}</Text>
                    <Text style={styles.cronBody}>{c.body}</Text>
                  </View>
                ))}
                {cronOpen && !!alert && (
                  <View style={styles.alert}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" style={{ marginTop: 2 }}>
                      <Circle cx={12} cy={12} r={9.5} fill="none" stroke={PINK_TEXT} strokeWidth={1.9} />
                      <Path d="M12 11v6M12 7.5v.01" fill="none" stroke={PINK_TEXT} strokeWidth={1.9} strokeLinecap="round" />
                    </Svg>
                    <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, letterSpacing: -0.25, color: BODY }}>{alert}</Text>
                  </View>
                )}
              </View>
            )}
          </>
        ) : (
          /* sem protocolo salvo ou erro de carregamento */
          <View style={styles.stateBox}>
            <View style={{ gap: 8 }}>
              <Text style={styles.stateTitle}>
                {loadState === 'error' ? t('Não conseguimos carregar sua rotina') : t('Sua rotina ainda não está pronta')}
              </Text>
              <Text style={{ fontSize: 15, lineHeight: 21, letterSpacing: -0.25, color: MUTED, textAlign: 'center' }}>
                {loadState === 'error'
                  ? t('Verifique sua conexão e tente novamente.')
                  : t('Faça uma análise de pele para gerar seu protocolo de skincare personalizado.')}
              </Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.heroBtn}
              onPress={() => {
                haptics.action();
                if (loadState !== 'error') { startFaceScan('rotina'); return; }
                // "Tentar de novo": rearma a trava e re-lê da rede. Se ainda não houver
                // protocolo (usuária legada), o efeito re-dispara a geração — uma vez por
                // toque, nunca em cadeia automática. Re-ler antes de gerar evita protocolo
                // duplicado caso a falha tenha sido só na leitura de volta.
                triedGenerate.current = false;
                setLoadState('loading');
                // Sem usuária: confere a sessão de novo (login ou erro), em vez de esperar à toa.
                if (!userId) { void conferirSessao(); return; }
                // Falhou de novo: o estado da consulta continua "erro" (não muda, a tela não é
                // redesenhada) e ficava em "Carregando…" para sempre. Sem dado → erro de novo.
                const chave = `protocolo:${userId}`;
                void refreshProtocolo().then(() => { if (!peekCache(chave)) setLoadState('error'); });
              }}
            >
              <Text style={styles.heroBtnText}>{loadState === 'error' ? t('Tentar novamente') : t('Escanear minha pele')}</Text>
            </TouchableOpacity>
            {loadState === 'error' && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => { haptics.tap(); void abrirSuporteComErro('rotina (carregar)'); }}
                style={{ alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 }}
                accessibilityRole="button"
              >
                <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: -0.3, color: PINK_TEXT }}>{t('Falar com o suporte')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {/* ── "Iniciar rotina": checklist (45a) · guia · foto do dia (45b) · concluída (45c) ── */}
      <Modal visible={modalVisible} transparent animationType="none" onRequestClose={() => stopRun('onRequestClose (voltar do Android / gesto)')}>
        {/* 45a — Checklist rápido */}
        {flow === 'check' && (
          <View style={{ flex: 1 }}>
            <LinearGradient colors={BG[period]} locations={BG_STOPS} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: Math.max(insets.bottom - 6, 16) }}>
              <View style={{ height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <TouchableOpacity onPress={() => stopRun('X do checklist')} activeOpacity={0.85} style={styles.circleBtn}>
                  <Svg width={16} height={16} viewBox="0 0 24 24">
                    <Path d="M6 6l12 12M18 6L6 18" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
                  </Svg>
                </TouchableOpacity>
                <Text style={{ fontSize: 17, fontWeight: '400', letterSpacing: -0.3, color: INK }}>{am ? t('Rotina da manhã') : t('Rotina da noite')}</Text>
                <View style={{ width: 36 }} />
              </View>
              <Text style={styles.ckHint}>{t('Toque em cada produto ao passar')}</Text>
              <Text style={styles.ckCount}>{t('{{atual}} de {{total}}', { atual: lit.length, total: n })}</Text>
              <ScrollView style={{ marginTop: 20, flex: 1 }} contentContainerStyle={{ gap: 8, paddingVertical: 2 }} showsVerticalScrollIndicator={false}>
                {steps.map((s) => {
                  const on = lit.includes(s.i);
                  return (
                    <TouchableOpacity
                      key={s.i}
                      activeOpacity={0.9}
                      onPress={() => toggleLit(s.i)}
                      style={[styles.ckItem, on ? styles.ckItemOn : styles.ckItemOff]}
                    >
                      <View style={[styles.ckTile, { backgroundColor: s.tint, opacity: on ? 1 : 0.55 }]}>
                        {s.hasProd ? (
                          s.cut
                            // Recorte sem fundo: o produto "flutua" sobre o quadro branco.
                            ? <ExpoImage source={{ uri: s.img }} style={{ width: 46, height: 46 }} contentFit="contain" />
                            // Sem recorte ainda: a foto preenche o quadro (a original tem fundo branco,
                            // e "contain" deixava um quadrado branco dentro do quadro colorido).
                            : <ExpoImage source={{ uri: s.img }} style={StyleSheet.absoluteFill} contentFit="cover" />
                        ) : (
                          <StepIcon tipo={s.tipo} size={24} />
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '500', color: MUTED }}>{s.tipo ? t('Passo {{n}} · {{tipo}}', { n: s.i + 1, tipo: t(ROTULO_TIPO[s.tipo]) }) : t('Passo {{n}}', { n: s.i + 1 })}</Text>
                        <Text style={styles.ckName} numberOfLines={1}>{s.titulo}</Text>
                      </View>
                      <View style={[styles.ckCheck, on ? { backgroundColor: PINK } : { borderWidth: 1.5, borderColor: '#D6CCD1', backgroundColor: '#FFFFFF' }]}>
                        {on && (
                          <Svg width={15} height={15} viewBox="0 0 24 24">
                            <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                          </Svg>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              {(() => {
                const all = n > 0 && lit.length === n;
                return (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={!all}
                    onPress={finishRoutine}
                    style={[styles.bigBtn, { marginTop: 14 }, !all && { backgroundColor: '#FFC2DB', shadowOpacity: 0 }]}
                  >
                    <Text style={styles.heroBtnText}>{all ? t('Concluir rotina') : n - lit.length === 1 ? t('Faltam {{n}} produto', { n: n - lit.length }) : t('Faltam {{n}} produtos', { n: n - lit.length })}</Text>
                  </TouchableOpacity>
                );
              })()}
              <TouchableOpacity activeOpacity={0.6} onPress={() => { haptics.tap(); setRun(0); setFlow('guide'); }} style={{ marginTop: 6, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: PINK_TEXT }}>{t('Ver guia passo a passo')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Guia passo a passo (o "Iniciar rotina" antigo) */}
        {flow === 'guide' && rs && (
          <View style={{ flex: 1 }}>
            <LinearGradient colors={BG[period]} locations={BG_STOPS} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 20) }}>
              <View style={{ height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <TouchableOpacity onPress={() => stopRun('X do guia')} activeOpacity={0.85} style={styles.circleBtn}>
                  <Svg width={16} height={16} viewBox="0 0 24 24">
                    <Path d="M6 6l12 12M18 6L6 18" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
                  </Svg>
                </TouchableOpacity>
                <Text style={{ fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: INK }}>{t('Passo {{atual}} de {{total}}', { atual: run + 1, total: n })}</Text>
                <View style={{ width: 36 }} />
              </View>
              <View style={{ marginTop: 16, flexDirection: 'row', justifyContent: 'center', gap: 4 }}>
                {steps.map((_, i) => (
                  <View key={i} style={{ width: 30, height: 4, borderRadius: 2, backgroundColor: i <= run ? PINK : 'rgba(255,255,255,0.85)' }} />
                ))}
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 16 }} showsVerticalScrollIndicator={false}>
                <TouchableOpacity activeOpacity={0.9} onPress={() => abrirEscolher(rs.i)} style={styles.runCircle}>
                  {rs.hasProd ? (
                    <ExpoImage source={{ uri: rs.img }} style={{ width: 120, height: 124 }} contentFit="contain" />
                  ) : (
                    <View style={{ alignItems: 'center', gap: 6 }}>
                      <StepIcon tipo={rs.tipo} size={36} />
                      <Text style={{ color: PINK_TEXT, fontSize: 15, fontWeight: '500' }}>{t('Ver sugestões')}</Text>
                    </View>
                  )}
                </TouchableOpacity>
                {!!rs.tipo && <Text style={{ marginTop: 24, fontSize: 15, fontWeight: '500', letterSpacing: -0.2, color: SOFT }}>{t(ROTULO_TIPO[rs.tipo])}</Text>}
                <Text style={[styles.runName, !rs.tipo && { marginTop: 24 }]}>{rs.titulo}</Text>
                <Text style={{ marginTop: 6, fontSize: 15, letterSpacing: -0.2, color: rs.hasProd ? MUTED : PINK_TEXT, textAlign: 'center' }}>{rs.pline}</Text>
                <Text style={styles.runInstruction} lineBreakStrategyIOS="push-out">{rs.instruction}</Text>
              </ScrollView>
              <View style={{ alignItems: 'center', gap: 6 }}>
                <TouchableOpacity activeOpacity={0.85} onPress={nextStep} style={[styles.bigBtn, { alignSelf: 'stretch' }]}>
                  <Text style={styles.heroBtnText}>{run === n - 1 ? t('Concluir rotina') : t('Próximo passo')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.7}
                  disabled={run === 0}
                  onPress={() => { haptics.tap(); setRun(Math.max(0, run - 1)); }}
                  style={{ height: 40, justifyContent: 'center' }}
                >
                  <Text style={{ fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: run ? PINK_TEXT : 'rgba(232,70,143,0)' }}>{t('Passo anterior')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* 45b — Foto do dia (só ao concluir a manhã; opcional) */}
        {flow === 'cam' && (
          <View style={{ flex: 1, backgroundColor: INK }}>
            <StatusBar style="light" />
            {camPermission?.granted && (
              <Sensivel style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
                <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} mirror={facing === 'front'} />
              </Sensivel>
            )}
            <LinearGradient colors={['rgba(18,18,18,0.62)', 'rgba(18,18,18,0)']} style={styles.camTopShade} pointerEvents="none" />
            <LinearGradient colors={['rgba(18,18,18,0)', 'rgba(18,18,18,0.66)']} style={styles.camBottomShade} pointerEvents="none" />
            {/* Moldura oval tracejada (250×330) para enquadrar o rosto */}
            <Svg width={250} height={330} style={{ position: 'absolute', top: insets.top + 174, alignSelf: 'center' }} pointerEvents="none">
              <Ellipse cx={125} cy={165} rx={124} ry={164} fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth={2} strokeDasharray={[6, 5]} />
            </Svg>
            <View style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 58, alignItems: 'center', gap: 6 }} pointerEvents="none">
              <Text style={styles.camTitle}>{t('Foto do dia')}</Text>
            </View>
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom, alignItems: 'center', gap: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 40 }}>
                <View style={{ width: 48 }} />
                <TouchableOpacity activeOpacity={0.85} onPress={shoot} style={styles.shutter} accessibilityLabel={t('Tirar foto')}>
                  <View style={styles.shutterInner} />
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.85} onPress={() => { haptics.tap(); setFacing((f) => (f === 'front' ? 'back' : 'front')); }} style={styles.camFlipBtn} accessibilityLabel={t('Virar câmera')}>
                  <Svg width={22} height={22} viewBox="0 0 24 24">
                    <Path d="M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </TouchableOpacity>
              </View>
              <TouchableOpacity activeOpacity={0.6} onPress={skipPhoto} style={{ height: 40, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={{ fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: '#FFFFFF' }}>{t('Pular foto hoje')}</Text>
                <Svg width={16} height={16} viewBox="0 0 24 24">
                  <Path d="M9 6l6 6-6 6" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </TouchableOpacity>
              <Text style={{ marginTop: -12, fontSize: 13, letterSpacing: -0.1, color: '#FFFFFF', opacity: 0.85 }}>{t('Sua sequência continua mesmo sem foto')}</Text>
            </View>
            {flash && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }]} pointerEvents="none" />}
          </View>
        )}

        {/* 45c — Rotina concluída (com ou sem foto) */}
        {flow === 'done' && (
          <View style={{ flex: 1 }}>
            <StatusBar style="dark" />
            <LinearGradient colors={BG[period]} locations={BG_STOPS} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 20) }}>
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                {photoUri ? (
                  // Sombra num View por fora: a Image recorta os cantos e engoliria a sombra.
                  <View style={styles.donePhotoShadow}>
                    <Image source={{ uri: photoUri }} style={styles.donePhoto} />
                    <View style={styles.donePhotoCheck}>
                      <Svg width={20} height={20} viewBox="0 0 24 24">
                        <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                      </Svg>
                    </View>
                  </View>
                ) : (
                  <View style={styles.doneCircle}>
                    <Svg width={56} height={56} viewBox="0 0 24 24">
                      <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                  </View>
                )}
                <Text style={styles.doneTitle}>{am ? t('Rotina da manhã concluída') : t('Rotina da noite concluída')}</Text>
                <BalancedText text={doneSub} style={styles.doneSub} />
                <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Svg width={15} height={15} viewBox="0 0 24 24">
                    <Path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" fill="none" stroke={PINK_TEXT} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={{ fontSize: 15, fontWeight: '500', letterSpacing: -0.2, color: SOFT }}>
                    {doneStreakLine}
                  </Text>
                </View>
              </View>
              <TouchableOpacity activeOpacity={0.85} onPress={() => stopRun('Voltar para a rotina')} style={styles.bigBtn}>
                <Text style={styles.heroBtnText}>{t('Voltar para a rotina')}</Text>
              </TouchableOpacity>
            </View>
            <FolhaCompartilhar
              aberta={folhaGrupo}
              onCompartilhar={(grupos) => {
                trackFora('compartilhado', { origem: 'rotina', grupos: grupos.length, com_foto: Boolean(photoUri) });
                sairParaGrupo({ pathname: '/checkin', params: { rotina: period, grupos: grupos.join(','), foto: photoUri ?? '', de: 'rotina' } });
              }}
              onCriarGrupo={() => sairParaGrupo('/seus-grupos?criar=1')}
              onFechar={() => setFolhaGrupo(false)}
            />
          </View>
        )}
      </Modal>

      {/* Folha "Novo passo" / "Editar passo" (Fase 3). */}
      <PassoSheet
        modo={passoModo}
        onClose={() => setPassoModo(null)}
        onSalvo={() => { void refreshMinha(); }}
        onEscolherProduto={(p) => {
          passoNovoSemNome.current = !p.nome && !p.produto ? p.id : null;
          setEscolherPasso(p);
        }}
      />

      {/* Folha "Escolher produto" (Fase 2). Ao escolher, recarrega a Minha rotina. */}
      {/* Tutorial de primeiro acesso (réplica do Claude Design 54a/54b; substitui a intro de telas). */}
      {/* Status do tutorial ainda chegando (sem cache): véu na cor do fundo do tutorial, para a
          Rotina não aparecer antes dele. */}
      {cobrirRotina && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#FBEEF3' }]} />}
      {tutorialVisivel && <RotinaTutorial onEscolha={escolherIntro} />}
      {montandoCasa && <MontandoComProdutos miniaturas={filaCasa.miniaturas} topo={insets.top} />}
      {avisoSemFotosVisivel && (
        <AvisoSemFotos
          onEscanear={() => { trackFora('aviso_sem_fotos_tocado', {}); setSemFotos(false); void escolherIntro('escanear'); }}
          onDispensar={() => { setSemFotos(false); void escolherIntro('depois'); }}
        />
      )}
      <RotinaIdealSheet
        aberta={idealAberta}
        periodoInicial={period}
        ideal={ideal ?? null}
        minha={minha ?? null}
        mostrarMudanca={idealMudanca}
        onClose={fecharIdeal}
        onAdicionado={() => refreshMinha()}
      />
      <EscolherProdutoSheet
        passo={escolherPasso}
        onClose={() => {
          setEscolherPasso(null);
          // Fechou sem escolher: a dica volta ao "+" do passo.
          avancarGuiaDe('d3-folha', 'd3-escolher');
          const semNome = passoNovoSemNome.current;
          passoNovoSemNome.current = null;
          // Foi escanear ou abriu "Ver todos" para este passo → o produto ainda vem; não desfaz.
          const st = useAppStore.getState();
          const seguiu = st.rotinaPassoAlvo?.passoId === semNome || st.escolhaParaPasso?.passoId === semNome;
          if (semNome && !seguiu) void removerPasso(semNome).catch(() => {}).finally(() => { void refreshMinha(); });
        }}
        onEscolhendo={(p, prod) => {
          // Na hora (12/nov/2026): fecha a folha e o passo já mostra o produto; a gravação
          // segue por trás (sem o onClose, que apagaria o passo novo sem nome).
          passoNovoSemNome.current = null;
          setEscolherPasso(null);
          const produto: ProdutoDoPasso = {
            origem: prod.ref.origem, id: prod.ref.id, marca: prod.marca, nome: prod.nome,
            // Recomendado do catálogo entra na estante como "Quero comprar" (lib/minhaRotina.paraEstante).
            imagemUrl: prod.img, recorteUrl: prod.cut ? prod.img : null, status: prod.ref.origem === 'catalogo' ? 'quero_comprar' : 'tenho',
            catalogoId: prod.ref.origem === 'catalogo' ? prod.ref.id : null,
          };
          // 1.69: o mesmo produto sai do outro passo do mesmo período (lib/minhaRotina,
          // `tirarDosOutrosPassos`); a recarga depois da gravação confirma.
          const noPeriodo = (lista: typeof p[]) => lista.some((x) => x.id === p.id);
          const trocar = (lista: typeof p[]) => lista.map((x) => (x.id === p.id
            ? { ...x, produto }
            : noPeriodo(lista) && x.produto?.id === prod.ref.id ? { ...x, produto: null } : x));
          mudarMinha((m) => m && { am: trocar(m.am), pm: trocar(m.pm) });
        }}
        onFalhou={() => { void refreshMinha(); }}
        onEscolhido={() => {
          passoNovoSemNome.current = null;
          void refreshMinha();
          // Dica antiga do desafio 3 (escolher produto em cada passo): vai para o próximo passo
          // vazio. Desde 10/dez/2026 o card não abre mais esse caminho (o d3 é concluir a
          // primeira rotina); sem passo vazio, a dica só termina.
          if (stepsAll.filter((x) => !x.hasProd).length > 1) avancarGuiaDe('d3-folha', 'd3-escolher', { periodo: period });
          else avancarGuiaDe('d3-folha', 'd3-marcar', { periodo: period });
          void verificarDesafios();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  circleWhite: {
    position: 'absolute', width: 620, height: 620, borderRadius: 310,
    left: -330, top: 250, backgroundColor: 'rgba(255,255,255,0.42)',
  },
  circleBlob: {
    position: 'absolute', width: 560, height: 560, borderRadius: 280,
    left: 190, top: -90, backgroundColor: 'rgba(255,226,236,0.40)',
  },

  hdrRow: { height: 36, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  avatarDot: {
    position: 'absolute', top: -1, right: -2, width: 9, height: 9, borderRadius: 4.5,
    backgroundColor: PINK, borderWidth: 1.5, borderColor: '#FFFFFF',
  },
  streakBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#783C48', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 7,
  },
  streakBadge: {
    position: 'absolute', top: -5, left: 21, minWidth: 21, height: 18, paddingHorizontal: 5, borderRadius: 100,
    backgroundColor: PINK, borderWidth: 1.5, borderColor: '#FDE6EF', alignItems: 'center', justifyContent: 'center',
  },
  streakBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', lineHeight: 15, letterSpacing: -0.2, textAlign: 'center' },


  heroLabel: { marginTop: 44, height: 22, lineHeight: 22, textAlign: 'center', fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: INK },
  heroBig: { marginTop: 5, height: 56, lineHeight: 56, textAlign: 'center', fontSize: 48, fontWeight: '700', letterSpacing: -0.6, color: INK },
  heroSub: { marginTop: 14, paddingHorizontal: 24, textAlign: 'center', fontSize: 17, fontWeight: '400', lineHeight: 22, letterSpacing: -0.3, color: INK },
  heroBtn: {
    height: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 32, borderRadius: 100,
    backgroundColor: PINK,
    shadowColor: PINK, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 8,
  },
  // Antes do horário: o mesmo rosa-claro do "Enviar" desabilitado do chat, sem brilho.
  doneLine: { marginTop: 26, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  doneLineCheck: { width: 26, height: 26, borderRadius: 13, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  doneLineText: { fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: INK },
  heroBtnText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },

  sectionTitle: { fontSize: 20, fontWeight: '600', lineHeight: 24, letterSpacing: -0.5, color: INK },
  listHead: { marginTop: 36, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  num: {
    marginTop: 14, width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  numDone: {
    backgroundColor: PINK,
    shadowColor: PINK, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 5,
  },
  stepCard: { flex: 1, minWidth: 0, marginBottom: 10, backgroundColor: '#FFFFFF', borderRadius: 13 },
  // Card da rotina ideal (design 53n/53o, card "simples"), abaixo dos passos.
  idealCard: {
    marginTop: 26, marginLeft: 102 - 14, marginRight: -24 - 18,
    paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 40, gap: 8,
    borderRadius: 13, backgroundColor: '#FFFFFF',
    shadowColor: '#783C48', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 1,
  },
  idealTitulo: { fontSize: 17, fontWeight: '500', lineHeight: 21, letterSpacing: -0.4, color: INK },
  idealLink: { fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: PINK_TEXT },
  stepCardOpen: { shadowColor: '#783C48', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 9 },
  stepCardClosed: { shadowColor: '#783C48', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 1 },
  heroNota: { marginTop: 12, paddingHorizontal: 32, textAlign: 'center', fontSize: 14, lineHeight: 19, letterSpacing: -0.1, color: MUTED },
  tile: { width: 52, height: 52, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  stepName: { fontSize: 17, fontWeight: '600', lineHeight: 21, letterSpacing: -0.4, color: INK },
  // Dias da semana do passo (Fase 3) — "Ter · Qui · Sáb" / "Hoje não · …".
  // Selo da frequência (passo não diário): "3x por semana · Seg, Qua, Sex".
  okTxt: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3, color: PINK_TEXT },
  novoPasso: {
    marginTop: 14, height: 56, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(232,70,143,0.45)',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.5)',
  },
  // Aviso do produto pra pele dela (Fase 2): leve em rosa escuro, forte em vermelho.
  stepAviso: { fontSize: 13, fontWeight: '500', lineHeight: 17, letterSpacing: -0.1, color: PINK_DEEP },
  stepNameDone: { color: MUTED, textDecorationLine: 'line-through' },
  stepBody: { paddingTop: 2, paddingHorizontal: 14, paddingBottom: 14, gap: 12, borderTopWidth: 1, borderTopColor: '#F3EDF0' },
  stepInstruction: { paddingTop: 12, fontSize: 16, lineHeight: 22, letterSpacing: -0.3, color: BODY },

  flipFace: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 13, backfaceVisibility: 'hidden' },
  flipEm: { fontSize: 13, fontWeight: '500', color: SOFT },
  flipLabel: { fontSize: 24, fontWeight: '700', lineHeight: 28, letterSpacing: -0.7, color: INK },
  flipBtn: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#783C48', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 5,
  },

  cronCard: { marginTop: 26, marginHorizontal: 18, backgroundColor: '#FFFFFF', borderRadius: 13 },
  cronHead: { paddingTop: 16, paddingHorizontal: 17, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: '#EEE8E8' },
  cronRow: { flexDirection: 'row', gap: 14, paddingVertical: 13, paddingHorizontal: 17 },
  cronWeek: { width: 96, fontSize: 15, fontWeight: '600', letterSpacing: -0.3, color: PINK_DEEP },
  cronBody: { flex: 1, fontSize: 15, lineHeight: 20, letterSpacing: -0.25, color: BODY },
  alert: {
    marginTop: 4, marginHorizontal: 17, marginBottom: 17, flexDirection: 'row', gap: 10,
    paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#FDEEF4',
  },

  stateBox: { paddingTop: 56, paddingHorizontal: 32, alignItems: 'center', gap: 20 },
  stateTitle: { fontSize: 17, fontWeight: '500', lineHeight: 22, letterSpacing: -0.3, color: INK, textAlign: 'center' },

  circleBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#783C48', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 7,
  },
  runCircle: {
    width: 180, height: 180, borderRadius: 90, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: PINK_DEEP, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 15,
  },
  runName: { marginTop: 4, fontSize: 28, fontWeight: '700', lineHeight: 33, letterSpacing: -0.6, color: INK, textAlign: 'center' },
  runInstruction: { marginTop: 16, fontSize: 17, lineHeight: 23, letterSpacing: -0.3, color: BODY, textAlign: 'center' },
  bigBtn: {
    height: 50, borderRadius: 100, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center',
    shadowColor: PINK, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 8,
  },
  ckHint: { marginTop: 22, height: 22, lineHeight: 22, textAlign: 'center', fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: INK },
  ckCount: { marginTop: 5, height: 56, lineHeight: 56, textAlign: 'center', fontSize: 48, fontWeight: '700', letterSpacing: -0.6, color: INK },
  ckItem: {
    height: 76, borderRadius: 18, borderWidth: 2, paddingLeft: 9, paddingRight: 14,
    flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  ckItemOn: {
    borderColor: PINK, backgroundColor: '#FFFFFF',
    shadowColor: PINK, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 10,
  },
  ckItemOff: { borderColor: 'transparent', backgroundColor: 'rgba(255,255,255,0.55)' },
  ckTile: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  ckName: { fontSize: 17, fontWeight: '600', lineHeight: 21, letterSpacing: -0.4, color: INK },
  ckCheck: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },

  camTopShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 280 },
  camBottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 300 },
  camTitle: { fontSize: 28, fontWeight: '700', lineHeight: 33, letterSpacing: -0.6, color: '#FFFFFF' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF' },
  camFlipBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },

  // Design: box-shadow 0 10px 30px rgba(192,32,106,0.18).
  donePhotoShadow: {
    width: 150, height: 190, borderRadius: 18, backgroundColor: '#FFFFFF',
    shadowColor: '#C0206A', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 15,
  },
  donePhoto: {
    width: 150, height: 190, borderRadius: 18, borderWidth: 3, borderColor: '#FFFFFF',
  },
  donePhotoCheck: {
    position: 'absolute', right: -12, bottom: -12, width: 44, height: 44, borderRadius: 22,
    backgroundColor: PINK, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  doneTitle: { marginTop: 28, fontSize: 28, fontWeight: '700', lineHeight: 33, letterSpacing: -0.6, color: INK, textAlign: 'center' },
  doneSub: { marginTop: 8, fontSize: 17, lineHeight: 22, letterSpacing: -0.3, color: '#3D3A3C', textAlign: 'center' },
  doneCircle: {
    width: 128, height: 128, borderRadius: 64, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center',
    shadowColor: PINK, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.3, shadowRadius: 15,
  },

});

// Erro nesta aba fica nesta aba: não derruba o app inteiro (1.64, components/ErroAba).
export const ErrorBoundary = erroDaAba('protocolo');
