import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Image, Modal, Platform, Share, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ColecaoItem } from '../../lib/colecao';
import { fonteImagem } from '../../lib/produtosTela';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import InicialAvatar from '../InicialAvatar';
import { NIKS_LOGO_PINK } from '../onboarding/kit';
import { compartilharNoStories, instagramStoriesDisponivel } from '../../modules/niks-instagram-stories';

// ─────────────────────────────────────────────────────────────────────────────
// Compartilhar a estante (1.72). Folha que sobe com a prévia da imagem no topo (muda ao vivo
// com as opções) e três saídas: Instagram (Stories), Compartilhar (folha do iOS, com o texto e o
// link da App Store) e Salvar imagem. Referência de formato: docs/design/compartilhar-estante/.
//
// A imagem é o `Cartao` abaixo, no tamanho lógico 360 × 640 (Story, 9:16) ou 360 × 450
// (Publicação, 4:5), exportado com 1080 px de largura. No estilo "Estante" ela leva a foto da
// estante tirada pelo `Shelf` (`capturar`); no "Lista", a grade dos produtos.
//
// Instagram: só aparece com o App ID da Meta no `.env` (`EXPO_PUBLIC_META_APP_ID`), o módulo
// nativo na build (`modules/niks-instagram-stories`, a partir da 1.72) e o Instagram instalado.
// ─────────────────────────────────────────────────────────────────────────────

const LINK_APP_STORE = 'https://apps.apple.com/app/id6760590018';
const META_APP_ID = process.env.EXPO_PUBLIC_META_APP_ID ?? '';

const INK = '#121212';
const CINZA = '#8A8387';
const ROSA = '#FF5EA8';
const ROSA_TXT = '#C0206A';
const FUNDO = '#F9F2F5';
const TOPO_IMG = '#FFF6FA';
const BASE_IMG = '#F9DCE8';

const CARD_W = 360;
const ALTURA = { story: 640, publicacao: 450 } as const;
const EXPORT_W = 1080;

type Tamanho = keyof typeof ALTURA;
type Estilo = 'estante' | 'lista';
type Destino = 'instagram' | 'folha' | 'salvar';

export type FotoEstante = { uri: string; width: number; height: number };

type Opcoes = { estilo: Estilo; tamanho: Tamanho; nota: boolean; nome: boolean };

// ── A imagem ────────────────────────────────────────────────────────────────

// Marca no topo e no rodapé da imagem: a logo rosa (#FF5EA8, a do splash e do onboarding,
// `NIKS_LOGO_PINK`) + "NIKS".
function Marca({ tamanho }: { tamanho: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Image source={NIKS_LOGO_PINK} style={{ width: tamanho, height: tamanho, resizeMode: 'contain' }} />
      <Text style={{ marginLeft: tamanho * 0.3, fontSize: tamanho * 0.92, fontWeight: '800', letterSpacing: tamanho * 0.06, color: INK }}>NIKS</Text>
    </View>
  );
}

type CartaoProps = {
  opcoes: Opcoes; itens: ColecaoItem[]; estante: FotoEstante | null; nome: string | null; foto: string | null;
};

const Cartao = forwardRef<View, CartaoProps>(function Cartao({ opcoes, itens, estante, nome, foto }, ref) {
  const story = opcoes.tamanho === 'story';
  const H = ALTURA[opcoes.tamanho];
  const [corpo, setCorpo] = useState<{ w: number; h: number } | null>(null);
  const primeiro = nome?.trim().split(/\s+/)[0] ?? '';
  const contagem = itens.length === 1 ? t('1 produto') : t('{{n}} produtos', { n: itens.length });

  return (
    <View ref={ref} collapsable={false} style={{ width: CARD_W, height: H, backgroundColor: '#FCEAF2', overflow: 'hidden' }}>
      <LinearGradient colors={[TOPO_IMG, '#FCEAF2', BASE_IMG]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: story ? 40 : 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 26 }}>
          <Marca tamanho={story ? 17 : 15} />
          {opcoes.nome && !!primeiro && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {foto
                ? <ExpoImage source={{ uri: foto }} style={{ width: 24, height: 24, borderRadius: 12 }} />
                : <InicialAvatar nome={nome} tamanho={24} />}
              <Text style={{ fontSize: 13, fontWeight: '600', color: INK, letterSpacing: -0.2 }} numberOfLines={1}>{primeiro}</Text>
            </View>
          )}
        </View>
        <Text style={{ marginTop: story ? 22 : 12, fontSize: story ? 32 : 26, fontWeight: '700', letterSpacing: -0.8, color: INK }}>
          {t('Minha estante')}
        </Text>
        <Text style={{ marginTop: 2, fontSize: story ? 15 : 13, fontWeight: '500', color: CINZA }}>{contagem}</Text>

        <View
          style={{ flex: 1, marginTop: story ? 16 : 10, justifyContent: 'center' }}
          onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setCorpo({ w: width, h: height }); }}
        >
          {corpo && (opcoes.estilo === 'estante'
            ? <FotoDaEstante estante={estante} corpo={corpo} />
            : <Grade itens={itens} corpo={corpo} nota={opcoes.nota} colunas={story ? 3 : 4} />)}
        </View>

        <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: story ? 30 : 16 }}>
          <Marca tamanho={story ? 14 : 12} />
          <Text style={{ marginTop: 4, fontSize: story ? 12 : 11, fontWeight: '600', color: CINZA, letterSpacing: -0.1 }}>
            {Platform.OS === 'android' ? t('Baixe o NIKS no Google Play') : t('Baixe o NIKS na App Store')}
          </Text>
        </View>
      </View>
    </View>
  );
});

function FotoDaEstante({ estante, corpo }: { estante: FotoEstante | null; corpo: { w: number; h: number } }) {
  if (!estante) return null;
  // A foto do `Shelf` tem a largura do palco (393, com 16 de margem de cada lado da caixa):
  // vai um pouco além do miolo para a caixa da estante ocupar a largura útil.
  const a = estante.width / estante.height;
  let w = corpo.w * (393 / 361);
  let h = w / a;
  if (h > corpo.h) { h = corpo.h; w = h * a; }
  return (
    <View style={{ alignItems: 'center' }}>
      <ExpoImage source={{ uri: estante.uri }} style={{ width: w, height: h }} contentFit="contain" />
    </View>
  );
}

function Grade({ itens, corpo, nota, colunas }: { itens: ColecaoItem[]; corpo: { w: number; h: number }; nota: boolean; colunas: number }) {
  const GAP = 8;
  const cw = (corpo.w - GAP * (colunas - 1)) / colunas;
  const imgH = cw * 0.66;
  const comNota = nota && itens.some((c) => typeof c.compat === 'number');
  const ch = 8 + imgH + 6 + (comNota ? 18 : 0) + 12 + 26 + 8; // foto, nota, marca, nome (2 linhas)
  const linhas = Math.max(1, Math.floor((corpo.h + GAP) / (ch + GAP)));
  const cabe = linhas * colunas;
  const mostrar = itens.length > cabe ? itens.slice(0, cabe - 1) : itens;
  const resto = itens.length - mostrar.length;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, alignContent: 'center' }}>
      {mostrar.map((c) => {
        const img = c.cutoutStatus === 'ok' && c.cutoutUrl ? c.cutoutUrl : (c.photoUrl ?? c.cutoutUrl);
        return (
          <View key={c.id} style={[st.celula, { width: cw, height: ch }]}>
            <View style={{ height: imgH, alignItems: 'center', justifyContent: 'center' }}>
              {img && <ExpoImage source={fonteImagem(img)} style={{ width: cw - 16, height: imgH }} contentFit="contain" />}
            </View>
            {comNota && (
              <View style={{ height: 18, marginTop: 6, alignItems: 'flex-start' }}>
                {typeof c.compat === 'number' && (
                  <View style={st.nota}><Text style={st.notaTxt}>{Math.round(c.compat)}%</Text></View>
                )}
              </View>
            )}
            <Text style={[st.marca, { marginTop: comNota ? 2 : 6 }]} numberOfLines={1}>{c.marca ?? ' '}</Text>
            <Text style={st.nome} numberOfLines={2}>{c.nome ?? t('Produto')}</Text>
          </View>
        );
      })}
      {resto > 0 && (
        <View style={[st.celula, { width: cw, height: ch, alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 22, fontWeight: '700', color: ROSA_TXT }}>{t('+{{n}}', { n: resto })}</Text>
        </View>
      )}
    </View>
  );
}

// ── A folha ─────────────────────────────────────────────────────────────────

function Segmentado<V extends string>({ valor, opcoes, onMudar }: {
  valor: V; opcoes: { v: V; rotulo: string }[]; onMudar: (v: V) => void;
}) {
  return (
    <View style={st.seg}>
      {opcoes.map((o) => {
        const ativo = o.v === valor;
        return (
          <TouchableOpacity
            key={o.v} activeOpacity={0.85} accessibilityRole="button" accessibilityState={{ selected: ativo }}
            onPress={() => { if (!ativo) { haptics.select(); onMudar(o.v); } }}
            style={[st.segItem, ativo && st.segAtivo]}
          >
            <Text style={[st.segTxt, ativo && { color: INK, fontWeight: '600' }]}>{o.rotulo}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Linha({ rotulo, children, ultima }: { rotulo: string; children: React.ReactNode; ultima?: boolean }) {
  return (
    <View style={[st.linha, !ultima && st.linhaBorda]}>
      <Text style={st.linhaTxt}>{rotulo}</Text>
      {children}
    </View>
  );
}

function Acao({ rotulo, icone, onPress, ocupado }: { rotulo: string; icone: React.ReactNode; onPress: () => void; ocupado: boolean }) {
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} disabled={ocupado} style={{ alignItems: 'center', width: 96, opacity: ocupado ? 0.5 : 1 }} accessibilityRole="button" accessibilityLabel={rotulo}>
      <View style={st.acaoCirculo}>{icone}</View>
      <Text style={st.acaoTxt}>{rotulo}</Text>
    </TouchableOpacity>
  );
}

const IconeInstagram = () => (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={ROSA} strokeWidth={1.9}>
    <Rect x={3.5} y={3.5} width={17} height={17} rx={5} />
    <Circle cx={12} cy={12} r={4} />
    <Circle cx={17.2} cy={6.8} r={0.6} fill={ROSA} />
  </Svg>
);
const IconeCompartilhar = () => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5v6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2v-6" />
  </Svg>
);
const IconeSalvar = () => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5M5 17.5v1A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2v-1" />
  </Svg>
);

export default function CompartilharEstante({ visivel, onFechar, itens, estante, nome, foto }: {
  visivel: boolean; onFechar: () => void; itens: ColecaoItem[]; estante: FotoEstante | null;
  nome: string | null; foto: string | null;
}) {
  const { track } = useMixpanel();
  const { height: telaH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cartaoRef = useRef<View>(null);
  const [opcoes, setOpcoes] = useState<Opcoes>({ estilo: 'estante', tamanho: 'story', nota: true, nome: true });
  const [instagram, setInstagram] = useState(false);
  const [ocupado, setOcupado] = useState<Destino | null>(null);
  const mudar = <K extends keyof Opcoes>(k: K, v: Opcoes[K]) => setOpcoes((o) => ({ ...o, [k]: v }));

  // Produtos na ordem da estante (prateleira de cima primeiro, da esquerda para a direita).
  const ordenados = useMemo(() => [...itens].sort((a, b) => {
    const pa = a.estante, pb = b.estante;
    if (pa && pb) return pa.s - pb.s || pa.x - pb.x;
    if (pa) return -1;
    if (pb) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  }), [itens]);

  useEffect(() => {
    if (!visivel) return;
    track('estante_compartilhar_aberta', { itens: itens.length });
    let vivo = true;
    if (META_APP_ID) void instagramStoriesDisponivel().then((ok) => { if (vivo) setInstagram(ok); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visivel]);

  const H = ALTURA[opcoes.tamanho];
  // Prévia: o cartão no tamanho lógico, encolhido para caber no topo da folha.
  const previaH = Math.min(telaH * 0.44, 420);
  const escala = previaH / H > 0.9 ? 0.9 : previaH / H;

  const props = (destino: Destino, extra: Record<string, unknown> = {}) => ({
    destino, tamanho: opcoes.tamanho, estilo: opcoes.estilo,
    nota: opcoes.estilo === 'lista' ? opcoes.nota : null, nome: opcoes.nome, itens: itens.length, ...extra,
  });

  const gerar = async () => {
    if (!cartaoRef.current) throw new Error('cartão não montado');
    return captureRef(cartaoRef, {
      format: 'png', quality: 1, result: 'tmpfile', width: EXPORT_W, height: Math.round(EXPORT_W * H / CARD_W),
    });
  };

  const executar = async (destino: Destino, fn: () => Promise<void>) => {
    if (ocupado) return;
    haptics.action();
    setOcupado(destino);
    try { await fn(); } catch (e) {
      console.warn('[compartilhar estante]', destino, e);
      haptics.error();
      Alert.alert(t('Erro'), t('Não foi possível gerar a imagem.'));
    } finally { setOcupado(null); }
  };

  const compartilhar = () => executar('folha', async () => {
    const uri = await gerar();
    if (Platform.OS === 'android') {
      // `Share.share({ url })` só leva arquivo no iOS; no Android iria só o texto. A imagem vai pela
      // folha do sistema. O Android não diz se ela escolheu um app, então não há evento aqui.
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('Compartilhar') });
      return;
    }
    const r = await Share.share({
      url: uri,
      message: t('Montei minha rotina de skincare com o NIKS ✨ Baixe: {{link}}', { link: LINK_APP_STORE }),
    });
    // Fechar a folha sem escolher nada não conta.
    if (r.action === Share.sharedAction) track('estante_compartilhada', props('folha', { app_destino: r.activityType ?? null }));
  });

  const salvar = () => executar('salvar', async () => {
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (!perm.granted) {
      Alert.alert(t('Sem permissão'), t('Permita o acesso às fotos para salvar a imagem.'));
      return;
    }
    const uri = await gerar();
    await MediaLibrary.saveToLibraryAsync(uri);
    track('estante_compartilhada', props('salvar'));
    haptics.success();
    Alert.alert(t('Salvo!'), t('A imagem da sua estante foi salva na galeria.'));
  });

  const noInstagram = () => executar('instagram', async () => {
    const uri = await gerar();
    const abriu = await compartilharNoStories({
      arquivo: uri, appId: META_APP_ID, modo: opcoes.tamanho === 'story' ? 'fundo' : 'adesivo', topo: TOPO_IMG, base: BASE_IMG,
    });
    if (abriu) track('estante_compartilhada', props('instagram'));
    else Alert.alert(t('Instagram'), t('Não conseguimos abrir o Instagram agora.'));
  });

  return (
    <Modal visible={visivel} animationType="slide" presentationStyle="pageSheet" onRequestClose={onFechar}>
      <View style={{ flex: 1, backgroundColor: FUNDO }}>
        <View style={st.topo}>
          <TouchableOpacity onPress={() => { haptics.tap(); onFechar(); }} style={st.fechar} accessibilityLabel={t('Fechar')} hitSlop={8}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round"><Path d="M6 6l12 12M18 6 6 18" /></Svg>
          </TouchableOpacity>
          <Text style={st.titulo}>{t('Compartilhar')}</Text>
          <View style={{ width: 36 }} />
        </View>

        {/* Prévia: o próprio cartão (é ele que vira a imagem), encolhido. */}
        <View style={{ height: previaH, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
          <View style={[st.previa, { width: CARD_W * escala, height: H * escala }]}>
            <View style={{ width: CARD_W, height: H, transform: [{ scale: escala }], transformOrigin: '0% 0%' }}>
              <Cartao ref={cartaoRef} opcoes={opcoes} itens={ordenados} estante={estante} nome={nome} foto={foto} />
            </View>
          </View>
        </View>

        <View style={st.opcoes}>
          <Linha rotulo={t('Estilo')}>
            <Segmentado valor={opcoes.estilo} onMudar={(v) => mudar('estilo', v)}
              opcoes={[{ v: 'estante', rotulo: t('Estante') }, { v: 'lista', rotulo: t('Lista') }]} />
          </Linha>
          <Linha rotulo={t('Tamanho')}>
            <Segmentado valor={opcoes.tamanho} onMudar={(v) => mudar('tamanho', v)}
              opcoes={[{ v: 'story', rotulo: t('Story') }, { v: 'publicacao', rotulo: t('Publicação') }]} />
          </Linha>
          {opcoes.estilo === 'lista' && (
            <Linha rotulo={t('Nota de compatibilidade')}>
              <Segmentado valor={opcoes.nota ? 's' : 'n'} onMudar={(v) => mudar('nota', v === 's')}
                opcoes={[{ v: 's', rotulo: t('Mostrar') }, { v: 'n', rotulo: t('Ocultar') }]} />
            </Linha>
          )}
          <Linha rotulo={t('Seu nome')} ultima>
            <Segmentado valor={opcoes.nome ? 's' : 'n'} onMudar={(v) => mudar('nome', v === 's')}
              opcoes={[{ v: 's', rotulo: t('Mostrar') }, { v: 'n', rotulo: t('Ocultar') }]} />
          </Linha>
        </View>

        <View style={[st.acoes, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {instagram && <Acao rotulo={t('Instagram')} icone={<IconeInstagram />} onPress={noInstagram} ocupado={ocupado === 'instagram'} />}
          <Acao rotulo={t('Compartilhar')} icone={<IconeCompartilhar />} onPress={compartilhar} ocupado={ocupado === 'folha'} />
          <Acao rotulo={t('Salvar imagem')} icone={<IconeSalvar />} onPress={salvar} ocupado={ocupado === 'salvar'} />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: Platform.OS === 'ios' ? 14 : 20, height: 64 },
  fechar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  titulo: { fontSize: 17, fontWeight: '600', letterSpacing: -0.4, color: INK },
  previa: {
    borderRadius: 14, overflow: 'hidden', backgroundColor: '#FCEAF2',
    shadowColor: 'rgb(150,50,90)', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 18,
  },
  opcoes: { marginTop: 18, marginHorizontal: 16, borderRadius: 18, backgroundColor: '#FFFFFF', paddingHorizontal: 16 },
  linha: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  linhaBorda: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(18,18,18,0.12)' },
  linhaTxt: { flexShrink: 1, fontSize: 16, fontWeight: '500', letterSpacing: -0.3, color: INK },
  seg: { flexDirection: 'row', padding: 2, borderRadius: 10, backgroundColor: '#F3E8ED' },
  segItem: { minWidth: 76, height: 32, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segAtivo: { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 2 },
  segTxt: { fontSize: 14, fontWeight: '500', letterSpacing: -0.2, color: CINZA },
  acoes: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 8 },
  acaoCirculo: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  acaoTxt: { marginTop: 8, fontSize: 13, fontWeight: '500', letterSpacing: -0.1, color: INK },
  // Grade (estilo Lista), dentro da imagem.
  celula: { borderRadius: 14, backgroundColor: '#FFFFFF', padding: 8, paddingTop: 8 },
  nota: { height: 18, paddingHorizontal: 6, borderRadius: 9, backgroundColor: '#FFE3EF', justifyContent: 'center' },
  notaTxt: { fontSize: 10, fontWeight: '700', color: ROSA_TXT },
  marca: { fontSize: 9, fontWeight: '600', letterSpacing: 0.2, color: CINZA, textTransform: 'uppercase' },
  nome: { marginTop: 1, fontSize: 10.5, lineHeight: 13, fontWeight: '600', letterSpacing: -0.1, color: INK },
});
