// ─────────────────────────────────────────────────────────────────────────────
// "Por que essa rotina é sua" (1.72, 15/dez/2026). Antes de ela usar a rotina, o app apresenta os
// produtos que escolheu, em páginas que ela passa de lado:
//   1. hook "Conheça a rotina perfeita que montamos pra você" (o visual da tela "Parabéns" do
//      pós-compra, `pc-boas-vindas`, sem bandeirinhas nem confete), com o tipo de pele e as
//      queixas dela e as fotos dos produtos;
//   2. um cartão por produto (o visual da "Sua rotina está pronta", `pc-rotina-pronta`: faixa
//      rosa lisa, selo branco, cartão branco com ícones em círculo rosa-claro);
//   3. como escolhemos · 4. o que esperar com uso diário.
// Os dados e os textos vêm de `lib/porQueRotina.ts` (nada inventado: sem dado, o bloco some).
//
// Quem abre: a aba Rotina (1ª vez, depois do balão 1 do tutorial v2; uma vez por pessoa) e o link
// "Por que essa rotina?" no topo da Rotina. Aberta sozinha, sem X nem voltar: só sai pelo botão
// final. Botão final: caminho "conhecer" (modo zero) → "Ver minha rotina" (volta à Rotina, onde
// os balões 2 e 3 esperam); os outros → "Começar meu skincare".
//
// Mixpanel: `por_que_rotina_visto`, `por_que_rotina_concluido`, `por_que_rotina_fechado` (com a
// página em que saiu), todos com `origem`, `caminho` e `paginas`.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, {
  Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';
import { Camera, FlaskConical, Heart, ShieldCheck, Sparkles, X } from 'lucide-react-native';
import { StatusBar } from '../../components/StatusBarDaTela';
import { PC, PcBotao, Pontinhos } from '../../components/posCompra/pcKit';
import { t } from '../../lib/i18n';
import { haptics } from '../../lib/haptics';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { peekUserId, useUserId } from '../../lib/currentUser';
import { peekCache } from '../../lib/cache';
import { periodoDoMomento } from '../../lib/periodoSkincare';
import { voltar as voltarOu } from '../../lib/navegar';
import {
  FASES, carregarPorQue, porQueNaMao, projecao, rotuloTipoPele, type CartaoProduto, type DadosPorQue,
} from '../../lib/porQueRotina';
import { FAIXA_NOME, descricaoFaixa } from '../../lib/faixaPreco';
import { caminhoDoModo, daConta, marcarConta, useTutorialHomeV2, type Caminho } from '../../lib/tutorialHomeV2';

const ENTRA = Easing.bezier(0.2, 0.8, 0.2, 1);
const SOMBRA_TEXTO = { textShadowColor: 'rgba(196,40,110,0.35)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 12 };
const VAZIA = '#EADDE3';

type Pagina =
  | { tipo: 'hook' }
  | { tipo: 'produto'; p: CartaoProduto; n: number; total: number }
  | { tipo: 'como' }
  | { tipo: 'projecao' };

const nomeDosPeriodos = (ps: ('am' | 'pm')[]) =>
  ps.length === 2 ? t('Manhã e noite') : ps[0] === 'am' ? t('Manhã') : t('Noite');

/** `entra` da tela "Parabéns": sobe 60 pt, passa 6 pt e 2% e assenta (0,9 s). Começa com `go`
 *  (a tela terminou de subir), uma vez só; o valor vive na thread de UI. */
function useEntra(delay: number, reduzir: boolean, go: boolean) {
  const p = useSharedValue(reduzir ? 1 : 0);
  const foi = useRef(reduzir);
  useEffect(() => {
    if (!go || foi.current) return;
    foi.current = true;
    p.value = withDelay(delay, withTiming(1, { duration: 900, easing: ENTRA }));
  }, [go]); // eslint-disable-line react-hooks/exhaustive-deps
  return useAnimatedStyle(() => {
    const v = p.value;
    const a = Math.min(1, v / 0.7);
    const ty = v < 0.7 ? 60 + (-6 - 60) * a : -6 + 6 * ((v - 0.7) / 0.3);
    const sc = v < 0.7 ? 0.92 + (1.02 - 0.92) * a : 1.02 - 0.02 * ((v - 0.7) / 0.3);
    return { opacity: a, transform: [{ translateY: ty }, { scale: sc }] };
  });
}

export default function PorQueRotina() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: W } = useWindowDimensions();
  const rm = useReducedMotion();
  const params = useLocalSearchParams<{ origem?: string }>();
  const origem = params.origem === 'tutorial' || params.origem === 'primeira' ? params.origem : 'link';
  // Aberta sozinha (1ª vez): sem X e sem arrastar para fechar; só sai pelo botão final.
  const podeFechar = origem === 'link';
  // Android: o voltar do sistema também não fecha na 1ª vez (no iOS a tela já sobe sem gesto).
  useEffect(() => {
    if (podeFechar) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [podeFechar]);
  const uid = useUserId();
  const modo = useTutorialHomeV2((s) => s.info?.modo ?? null);
  const [caminho] = useState<Caminho>(() => daConta(uid).caminho ?? caminhoDoModo(modo));

  // Os dados quase sempre já chegam prontos (quem abre a tela pré-carrega: `preCarregarPorQue`).
  const [dados, setDados] = useState<DadosPorQue | null>(() => porQueNaMao());
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (dados) return;
    let vivo = true;
    carregarPorQue().then((d) => { if (vivo) setDados(d); }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A animação do hook começa quando a tela termina de subir (antes, ela disputaria os quadros
  // com a transição); sem o evento, aos 500 ms.
  const navigation = useNavigation();
  const [go, setGo] = useState(rm);
  useEffect(() => {
    if (go) return;
    const fallback = setTimeout(() => setGo(true), 500);
    const off = navigation.addListener('transitionEnd' as any, (e: any) => {
      if (!e?.data?.closing) { clearTimeout(fallback); setGo(true); }
    });
    return () => { clearTimeout(fallback); off(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // As páginas dos produtos (fotos, cartões) só montam depois da entrada do hook, para não pesar
  // nos quadros da animação; o botão aparece junto, como na tela "Parabéns" (aos 1,2 s).
  const [resto, setResto] = useState(rm);
  useEffect(() => {
    if (!go || resto) return;
    const id = setTimeout(() => setResto(true), 1200);
    return () => clearTimeout(id);
  }, [go]); // eslint-disable-line react-hooks/exhaustive-deps

  const pronto = !!dados || falhou;
  const mostrarResto = pronto && resto;
  const paginas = useMemo<Pagina[]>(() => {
    if (!mostrarResto) return [{ tipo: 'hook' }];
    const produtos = dados?.produtos ?? [];
    return [
      { tipo: 'hook' },
      ...produtos.map((p, i) => ({ tipo: 'produto' as const, p, n: i + 1, total: produtos.length })),
      { tipo: 'como' },
      { tipo: 'projecao' },
    ];
  }, [dados, mostrarResto]);
  const total = paginas.length;

  // ── Mixpanel ──
  const [pag, setPag] = useState(0);
  const pagRef = useRef(0);
  pagRef.current = pag;
  const totalRef = useRef(total);
  totalRef.current = total;
  const concluiu = useRef(false);
  const visto = useRef(false);
  useEffect(() => {
    if (!mostrarResto || visto.current) return;
    visto.current = true;
    if (uid) marcarConta(uid, { porQueVisto: true });
    trackFora('por_que_rotina_visto', { origem, caminho, paginas: total });
  }, [mostrarResto]); // eslint-disable-line react-hooks/exhaustive-deps
  // Uma conta que entrou depois da tela abrir (sessão ainda lendo) também fica marcada.
  useEffect(() => { if (uid && visto.current) marcarConta(uid, { porQueVisto: true }); }, [uid]);
  useEffect(() => () => {
    if (!concluiu.current && visto.current) {
      trackFora('por_que_rotina_fechado', { origem, caminho, pagina: pagRef.current + 1, paginas: totalRef.current });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Navegação ──
  const rolagem = useRef<ScrollView | null>(null);
  const irPara = (i: number) => {
    const alvo = Math.max(0, Math.min(total - 1, i));
    rolagem.current?.scrollTo({ x: alvo * W, animated: !rm });
    setPag(alvo);
  };
  const fechar = () => { haptics.tap(); voltarOu('/protocolo'); };
  const concluir = () => {
    concluiu.current = true;
    trackFora('por_que_rotina_concluido', { origem, caminho, paginas: total });
    if (caminho === 'conhecer') { voltarOu('/protocolo'); return; }
    router.replace({
      pathname: '/skincare',
      params: { periodo: periodoDoMomento(new Date()), am: String(dados?.amTime ?? 7 * 60), pm: String(dados?.pmTime ?? 21 * 60), auto: '1' },
    } as any);
  };
  const ultima = mostrarResto && pag === total - 1;
  const rodapeP = useSharedValue(rm ? 1 : 0);
  useEffect(() => {
    if (mostrarResto && !rm) rodapeP.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.quad) });
  }, [mostrarResto]); // eslint-disable-line react-hooks/exhaustive-deps
  const rodapeSt = useAnimatedStyle(() => ({ opacity: rodapeP.value, transform: [{ translateY: 24 * (1 - rodapeP.value) }] }));
  const rotuloBotao = ultima
    ? (caminho === 'conhecer' ? t('Ver minha rotina') : t('Começar meu skincare'))
    : pag === 0 && (dados?.produtos.length ?? 0) > 0 ? t('Conhecer meus produtos') : t('Continuar');

  return (
    <View style={s.root}>
      <StatusBar style="light" />

      {/* Uma árvore só desde o 1º quadro: o hook (página 0) nunca remonta, então a animação não
          reinicia quando os dados chegam; as outras páginas entram depois, à direita. */}
      <ScrollView
        ref={rolagem}
        horizontal
        pagingEnabled
        scrollEnabled={mostrarResto}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / W);
          if (i !== pag) { haptics.select(); setPag(i); }
        }}
        style={{ flex: 1 }}
      >
        {paginas.map((p, i) => (
          <View key={p.tipo === 'produto' ? `produto-${p.p.key}` : p.tipo} style={{ width: W, flex: 1 }}>
            {p.tipo === 'hook' && <Hook dados={dados} reduzir={rm} go={go} />}
            {p.tipo === 'produto' && <Produto p={p.p} n={p.n} total={p.total} />}
            {p.tipo === 'como' && <Como />}
            {p.tipo === 'projecao' && <Projecao queixas={dados?.queixas ?? []} />}
          </View>
        ))}
      </ScrollView>

      {podeFechar && (
        <TouchableOpacity
          onPress={fechar}
          style={[s.fechar, { top: insets.top + 8 }]}
          hitSlop={10}
          accessibilityLabel={t('Fechar')}
          accessibilityRole="button"
        >
          <X size={18} color="#FFFFFF" strokeWidth={2.6} />
        </TouchableOpacity>
      )}

      {mostrarResto && (
        <Reanimated.View style={[s.rodape, { paddingBottom: Math.max(insets.bottom, 20) }, rodapeSt]} pointerEvents="box-none">
          <View style={{ alignItems: 'center', marginBottom: 14 }}><Pontinhos total={total} ativo={pag} /></View>
          <PcBotao label={rotuloBotao} onPress={ultima ? concluir : () => irPara(pag + 1)} />
        </Reanimated.View>
      )}
    </View>
  );
}

// ── Faixa rosa das páginas internas (a da "Sua rotina está pronta") ──────────────
// Fica NO FLUXO da página (dentro da rolagem), com o título e o subtítulo: o que vem embaixo
// (o selo da foto, o cartão) sempre começa depois do texto, por mais linhas que ele tenha.
// `reserva` = quanto a faixa desce abaixo do texto, para o selo/cartão subir por cima dela.
function Faixa({ titulo, sub, reserva }: { titulo: string; sub?: string | null; reserva: number }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ marginHorizontal: -16, paddingTop: insets.top + 54, paddingBottom: reserva, paddingHorizontal: 28 }}>
      {/* Cobre também o que aparece acima ao puxar a página para baixo. */}
      <LinearGradient colors={[PC.pink, PC.pink, '#FF7DBA']} locations={[0, 0.35, 1]} style={{ position: 'absolute', left: 0, right: 0, top: -600, bottom: 0 }} pointerEvents="none" />
      <Text style={s.faixaTitulo} accessibilityRole="header" numberOfLines={3}>{titulo}</Text>
      {!!sub && <Text style={s.faixaSub} numberOfLines={2}>{sub}</Text>}
    </View>
  );
}

/** Linha com ícone em círculo rosa-claro (a lista da "Sua rotina está pronta"). */
function Item({ icone, titulo, children }: { icone: React.ReactNode; titulo: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
      <View style={s.itemIcone}>{icone}</View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={s.itemTitulo}>{titulo}</Text>
        {children}
      </View>
    </View>
  );
}

function Pagina({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }]}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 20) + 110 }}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

// ── 1. Hook ────────────────────────────────────────────────────────────────────
function Hook({ dados, reduzir, go }: { dados: DadosPorQue | null; reduzir: boolean; go: boolean }) {
  const saudacao = useEntra(200, reduzir, go);
  const titulo = useEntra(450, reduzir, go);
  const extras = useEntra(800, reduzir, go);
  // O nome sai já no 1º quadro: o dos dados, senão o que a Home guardou. Sem nome, a frase sem ele
  // (a linha existe sempre: o título nunca muda de lugar).
  const [nomeCedo] = useState(() => {
    const uid = peekUserId();
    return (uid && (peekCache<{ firstName?: string }>(`home:${uid}`)?.data?.firstName ?? '').trim()) || '';
  });
  const nome = dados?.nome || nomeCedo;
  const tipo = rotuloTipoPele(dados?.tipoPele ?? null);
  const pilulas = [tipo ? t('Pele {{tipo}}', { tipo: tipo.toLocaleLowerCase() }) : null, ...(dados?.queixas ?? []).map((q) => t(q))]
    .filter((x): x is string => !!x).slice(0, 4);
  const fotos = (dados?.produtos ?? []).map((p) => p.img).filter((x): x is string => !!x).slice(0, 4);
  // Dados que chegam depois da entrada aparecem com um esmaecimento, no espaço já reservado.
  const chegouDepois = useRef(!dados);
  const entraDepois = chegouDepois.current && !reduzir ? FadeIn.duration(400) : undefined;
  return (
    <>
      <LinearGradient
        colors={['#FF5EA8', '#FF6CB0', '#FF8CC2', '#FFB8D8', '#FFE2EF', '#FFFFFF']}
        locations={[0, 0.45, 0.65, 0.8, 0.92, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={s.hook}>
        <Reanimated.Text style={[s.hookSaudacao, SOMBRA_TEXTO, saudacao]}>
          {nome ? t('{{name}}, chegou a hora!', { name: nome }) : t('Chegou a hora!')}
        </Reanimated.Text>
        <Reanimated.Text style={[s.hookTitulo, SOMBRA_TEXTO, titulo]} accessibilityRole="header">
          {t('Conheça a rotina perfeita que montamos pra você')}
        </Reanimated.Text>
        {/* Espaço fixo: pílulas e fotos entram aqui sem empurrar o título. */}
        <Reanimated.View style={[s.hookExtras, extras]}>
          {pilulas.length > 0 && (
            <Reanimated.View entering={entraDepois} style={s.pilulas}>
              {pilulas.map((p) => <View key={p} style={s.pilula}><Text style={s.pilulaTxt}>{p}</Text></View>)}
            </Reanimated.View>
          )}
          {fotos.length > 0 && (
            <Reanimated.View entering={entraDepois} style={{ flexDirection: 'row' }}>
              {fotos.map((f, i) => (
                <View key={f} style={[s.fotoMini, i > 0 && { marginLeft: -14 }, { zIndex: 10 - i }]}>
                  <ExpoImage source={{ uri: f }} style={{ width: 44, height: 44 }} contentFit="contain" transition={0} />
                </View>
              ))}
            </Reanimated.View>
          )}
        </Reanimated.View>
      </View>
    </>
  );
}

// ── 2. Um cartão por produto ─────────────────────────────────────────────────────
function Produto({ p, n, total }: { p: CartaoProduto; n: number; total: number }) {
  const sub = [nomeDosPeriodos(p.periodos), t('{{n}} de {{total}}', { n, total })].join(' · ');
  return (
    <>
      <Pagina>
        <Faixa titulo={p.passo ?? t('Seu produto')} sub={sub} reserva={96} />
        {/* Foto no selo branco: começa dentro da faixa, logo abaixo do texto, e a metade de baixo
            entra no cartão. */}
        <View style={{ alignItems: 'center', zIndex: 2, marginTop: -72, height: 72 }}>
          <View style={s.selo}>
            {p.img
              ? <ExpoImage source={{ uri: p.img }} style={{ width: 104, height: 104 }} contentFit="contain" />
              : <Text style={s.semFoto}>{(p.marca ?? p.nome ?? '?').slice(0, 1).toUpperCase()}</Text>}
          </View>
        </View>
        <View style={[s.cartao, { paddingTop: 80 }]}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            {!!p.marca && <Text style={s.marca}>{p.marca}</Text>}
            {!!p.nome && <Text style={s.nome}>{p.nome}</Text>}
            {p.faixa && (
              <View style={s.preco} accessible accessibilityLabel={descricaoFaixa(p.faixa)}>
                <View style={{ flexDirection: 'row', gap: 3 }}>
                  {[1, 2, 3].map((b) => (
                    <View key={b} style={[s.precoBarra, { backgroundColor: b <= p.faixa! ? PC.pink : VAZIA }]} />
                  ))}
                </View>
                <Text style={s.precoTxt}>{FAIXA_NOME[p.faixa]}</Text>
              </View>
            )}
          </View>
          {(!!p.paraQueServe || p.porque.length > 0) && <View style={s.fio} />}
          <View style={{ gap: 18 }}>
            {!!p.paraQueServe && (
              <Item icone={<Sparkles size={19} color={PC.pink} strokeWidth={2} />} titulo={t('Para que serve na sua pele')}>
                <Text style={s.itemTexto}>{p.paraQueServe}</Text>
              </Item>
            )}
            {p.porque.length > 0 && (
              <Item icone={<Heart size={19} color={PC.pink} strokeWidth={2} />} titulo={t('Por que escolhemos pra você')}>
                {p.porque.map((l, i) => (
                  <Text key={i} style={[s.itemTexto, i > 0 && { marginTop: 6 }]}>
                    {l.rotulo ? <Text style={{ fontWeight: '700', color: PC.pinkDark }}>{`${l.rotulo} · `}</Text> : null}
                    {l.texto}
                  </Text>
                ))}
              </Item>
            )}
          </View>
        </View>
      </Pagina>
    </>
  );
}

// ── 3. Como escolhemos ────────────────────────────────────────────────────────
function Como() {
  return (
    <>
      <Pagina>
        <Faixa titulo={t('Como escolhemos')} sub={t('Nada aqui foi por acaso.')} reserva={28} />
        <View style={[s.cartao, { gap: 20, paddingTop: 22 }]}>
          <Item icone={<Camera size={19} color={PC.pink} strokeWidth={2} />} titulo={t('Sua foto e suas respostas')}>
            <Text style={s.itemTexto}>{t('A análise da sua pele e o que você contou no quiz.')}</Text>
          </Item>
          <Item icone={<FlaskConical size={19} color={PC.pink} strokeWidth={2} />} titulo={t('Ingredientes que combinam')}>
            <Text style={s.itemTexto}>{t('Cada fórmula é conferida com o seu tipo de pele.')}</Text>
          </Item>
          <Item icone={<ShieldCheck size={19} color={PC.pink} strokeWidth={2} />} titulo={t('Travas de segurança')}>
            <Text style={s.itemTexto}>{t('O que não combina com o seu perfil fica de fora.')}</Text>
          </Item>
        </View>
      </Pagina>
    </>
  );
}

// ── 4. O que esperar ──────────────────────────────────────────────────────────
function Projecao({ queixas }: { queixas: string[] }) {
  const fases = projecao(queixas);
  return (
    <>
      <Pagina>
        <Faixa titulo={t('O que esperar com uso diário')} reserva={28} />
        <View style={[s.cartao, { gap: 20, paddingTop: 22 }]}>
          {FASES.map(({ fase, titulo }, i) => (
            <Item key={fase} icone={<Text style={s.numero}>{i + 1}</Text>} titulo={titulo()}>
              {fases[fase].map((f) => <Text key={f} style={s.itemTexto}>{f}</Text>)}
            </Item>
          ))}
        </View>
        <Text style={s.aviso}>{t('Resultados variam de pessoa pra pessoa. O que mais ajuda é usar todos os dias.')}</Text>
      </Pagina>
    </>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  fechar: {
    position: 'absolute', right: 16, width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center',
  },
  rodape: { position: 'absolute', left: 20, right: 20, bottom: 0 },
  // Hook (tela "Parabéns")
  hook: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24, paddingBottom: 40 },
  hookExtras: { marginTop: 10, height: 140, alignItems: 'center', justifyContent: 'flex-start', gap: 18 },
  hookSaudacao: { fontSize: 22, lineHeight: 28, fontWeight: '600', color: '#FFFFFF', textAlign: 'center' },
  hookTitulo: { fontSize: 40, lineHeight: 44, fontWeight: '700', letterSpacing: -0.4, color: '#FFFFFF', textAlign: 'center' },
  pilulas: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  pilula: { borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.26)', paddingHorizontal: 14, paddingVertical: 7 },
  pilulaTxt: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  fotoMini: {
    width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)',
    shadowColor: '#C4286E', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 7,
  },
  // Páginas internas ("Sua rotina está pronta")
  faixaTitulo: { fontSize: 28, lineHeight: 33, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center', color: '#FFFFFF' },
  faixaSub: { marginTop: 6, fontSize: 15, fontWeight: '500', color: 'rgba(255,255,255,0.9)', textAlign: 'center' },
  cartao: {
    backgroundColor: '#FFFFFF', borderRadius: 20, paddingHorizontal: 16, paddingBottom: 20,
    shadowColor: '#C4286E', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.14, shadowRadius: 15,
  },
  selo: {
    width: 140, height: 140, borderRadius: 70, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#C4286E', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 7,
  },
  semFoto: { fontSize: 52, fontWeight: '700', color: PC.rosaClaro },
  marca: { fontSize: 13, fontWeight: '600', color: PC.sub, textTransform: 'uppercase', letterSpacing: 0.6 },
  nome: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: PC.ink, textAlign: 'center' },
  preco: {
    marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 14, backgroundColor: PC.blush, paddingHorizontal: 12, paddingVertical: 6,
  },
  precoBarra: { width: 14, height: 6, borderRadius: 3 },
  precoTxt: { fontSize: 12, fontWeight: '700', color: PC.pinkDark },
  fio: { height: 1, backgroundColor: '#F0E6EB', marginVertical: 18 },
  itemIcone: { width: 40, height: 40, borderRadius: 20, backgroundColor: PC.rosaClaro, alignItems: 'center', justifyContent: 'center' },
  itemTitulo: { fontSize: 16, fontWeight: '700', color: PC.ink },
  itemTexto: { fontSize: 14, lineHeight: 20, color: PC.body },
  numero: { fontSize: 16, fontWeight: '700', color: PC.pink },
  aviso: { marginTop: 14, fontSize: 13, lineHeight: 18, color: PC.sub, textAlign: 'center', paddingHorizontal: 12 },
});
