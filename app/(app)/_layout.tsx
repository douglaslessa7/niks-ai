import { AppState } from 'react-native';
import BalaoEspinha from '../../components/espinha/BalaoEspinha';
import { buscarConvite } from '../../lib/espinhaAcompanhamento';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { abrirComTrilha, irPara } from '../../lib/navegar';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { View, TouchableOpacity, StyleSheet, Pressable, Text } from 'react-native';
import { registrarErroApp } from '../../lib/erroApp';
import { abrirSuporteComErro } from '../../lib/suporte';
import Animated, { Easing, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle, Rect, Defs, Stop, LinearGradient as SvgLinearGradient } from 'react-native-svg';
import { GlassView } from 'expo-glass-effect';
import AvisoAtualizacao from '../../components/AvisoAtualizacao';
import { useVidroNavbar } from '../../lib/vidroNavbar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { haptics } from '../../lib/haptics';
import { loginRevenueCat } from '../../lib/revenuecat';
import { comTetoRc, confirmPremium } from '../../lib/subscriptionGate';
import { convidadaLigada, meusGrupos, statusApp } from '../../lib/gruposServidor';
import Constants from 'expo-constants';
import { carregarAcesso, definirAcesso, reconferirAcesso, useAcesso, useEhConvidada } from '../../lib/acesso';
import { abrirTrava } from '../../lib/trava';
import AvisoCadeado from '../../components/trava/AvisoCadeado';
import { Lock } from 'lucide-react-native';
import { vincularAssinatura } from '../../lib/assinaturaServidor';
import { PULAR_PAYWALL } from '../../lib/devPaywall';
import { decidirSemAssinatura } from '../../lib/onboardingObrigatorio';
import { conferirPerfilDaAssinante } from '../../lib/completarPerfil';
import { useAppStore } from '../../store/onboarding';
import NameCapture from '../../components/onboarding/NameCapture';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { isNativePresentationOpen, waitForNativePresentationToClose } from '../../lib/nativePresentation';
import { useCoachStageReady } from '../../lib/coachMarks';
import { preaquecerApp } from '../../lib/preaquecer';
import { gravarIdiomaNaConta } from '../../lib/idiomaConta';
import { getUserId } from '../../lib/currentUser';
import { Balao1HomeV2, Balao2HomeV2, BalaoRotinaV2, PasseioV2, useBalaoPendenteHome, useBalaoPendenteRotina } from '../../components/coach/TutorialHomeV2';
import { emEnsaioDev, useTutorialHomeV2 } from '../../lib/tutorialHomeV2';
import { useUserId } from '../../lib/currentUser';
import ProdutosCoachMarks from '../../components/coach/ProdutosCoachMarks';
import { finishProdutosTutorial, marcarProdutosTutorialVisto, useProdutosTutorialPending } from '../../lib/produtosTutorial';
import AvisoLote from '../../components/rotina/AvisoLote';
import PropostaRotina from '../../components/rotina/PropostaRotina';
import AvisoCortesia from '../../components/AvisoCortesia';
import { carregarFila, tentarEnviarFila } from '../../lib/filaProdutosCasa';
import ConvitePendente from '../../components/grupos/ConvitePendente';
import ToquePush from '../../components/ToquePush';
import { markHomeTutorialSeenOnServer } from '../../lib/homeTutorial';
import AlvoGuia from '../../components/coach/AlvoGuia';
import { useGuia } from '../../lib/guia';
import { t } from '../../lib/i18n';
import TutorialOverlay, { PreaquecerVeu } from '../../components/coach/TutorialOverlay';
import {
  avancarTutorialGrupos, registrarParada, retomarTutorialGrupos, saiuDaTelaDoTutorialGrupos, useEtapaTutorialGrupos,
} from '../../lib/gruposTutorial';

// ── Bottom navbar — réplica da `nav` "splitHouse" da tela 57d do Claude Design
// (projeto "NIKS home redesign", `NiksHomeFlo.dc.html`). Flutua a 26 pt da base:
//   • à esquerda, círculo branco Ø64 com a CASA (Home) — sombra 0 8 22 rgba(192,32,106,.16);
//   • ao lado (gap 14), pílula branca de 60 pt com borda de 1,5 pt em degradê
//     #FFC2DB → #FF5EA8 → #F86B79 (100°), padding 0 10, três ícones line 27 pt em
//     caixas de 60 × 46 (gap 4): rosto (Rotina) · frasco (Produtos) · Grupos (abre o Perfil).
//   • atrás, véu de 130 pt rgba(249,242,245,0) → .85 (70%).
// O NIKS Chat SAIU da navbar (out/2026). Ícones inativos #7A7076; a aba ativa fica
// rosa #FF5EA8 com o ponto rosa embaixo (como antes); a casa ativa é a casa rosa do
// design e, fora da Home, fica cinza como os outros.
// Telas de tela cheia: a navbar NUNCA aparece nelas, decidido pela rota (10/nov/2026).
// Antes dependia só do `tabBarVisible`, que cada tela liga no blur e desliga no foco — e
// "quem escreve por último vence": indo de uma tela cheia para OUTRA já montada (ex.:
// lista do skincare → câmera do check-in), o foco da nova vinha ANTES do blur da antiga,
// e o `setTabBarVisible(true)` do blur deixava a navbar por cima da câmera.
const TELA_CHEIA = new Set([
  '/checkin', '/skincare', '/checkin-detalhe', '/ficha-produto', '/calendario', '/conquistas',
  '/dica-do-dia', '/grupo-jornada', '/grupo-ranking', '/niks-chat', '/convidar-grupo', '/por-que-rotina',
]);
// Telas secundárias: pilha nativa por cima das abas (ver o render de AppLayout).
const TELAS_DA_PILHA = [
  'set-name', 'skin-result', 'calendario', 'conquistas', 'alarme', 'progresso', 'dica-do-dia',
  'caminhada', 'seus-grupos', 'grupo', 'grupo-ranking', 'grupo-jornada', 'checkin', 'skincare',
  'skincare-sessao', 'revisao-denuncias', 'produto-amiga', 'checkin-detalhe', 'convidar-grupo',
  'ficha-produto', 'por-que-rotina',
];
// Rolagem horizontal ou grade que se arrasta de lado: voltar só pela borda esquerda.
const SO_BORDA = new Set(['skin-result', 'calendario', 'conquistas', 'progresso', 'grupo-ranking', 'checkin-detalhe', 'alarme']);
// Voltar no meio perde o que está sendo feito: só o botão.
const SEM_GESTO = new Set(['checkin', 'skincare', 'skincare-sessao']);
// Entra e sai com o esmaecimento nativo (suave, sem deslizar); o conteúdo da tela chega por cima.
const SEM_ANIMACAO = new Set(['skincare-sessao']);
const NAV_INACTIVE = '#7A7076';
const NAV_ACTIVE = '#FF5EA8';
// Modo noturno da tab bar (sincronizado com o tema da tela — ex.: protocolo à noite)
const NAV_ACTIVE_DARK = '#FF9D9D';
const NAV_INACTIVE_DARK = '#8B93A8';
const NAV_BG_DARK = '#1A1F2E';
const NAV_ICON = 27;
// Liquid Glass (10/nov/2026, iOS 26+ — quando liga: `lib/vidroNavbar.ts`):
//   • estilo `regular` do sistema na casa e na pílula;
//   • SEM o véu de baixo: o véu (85% de branco-rosado) apagava o que passa por trás e o vidro
//     ficava igual à navbar branca de antes (comparação com `clear` e com véu: 10/nov/2026);
//   • a borda em degradê da pílula vira um CONTORNO desenhado por cima (o degradê de hoje é um
//     preenchimento atrás da pílula branca; atrás de um vidro pintaria a pílula inteira de rosa).
const BORDA_NO_VIDRO = true;
const PILL_W = 10 + 60 * 3 + 4 * 2 + 10; // padding + 3 itens de 60 + 2 gaps de 4 = 208

type NavKey = 'rotina' | 'produtos' | 'grupos' | 'perfil';

function NavGlyph({ name, color, active }: { name: NavKey; color: string; active: boolean }) {
  const c = {
    stroke: color,
    strokeWidth: active ? 1.9 : 1.6, // ativo = traço 1,9 (design 75)
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  return (
    <Svg width={NAV_ICON} height={NAV_ICON} viewBox="0 0 24 24">
      {name === 'rotina' && (
        <>
          <Path d="M5.5 12.5C5.5 7.5 8.3 4 12 4s6.5 3.5 6.5 8.5c0 4.2-2.9 7.5-6.5 7.5s-6.5-3.3-6.5-7.5z" {...c} />
          <Path d="M6 10.5c2.8 0 5-1.6 6-4 1 2.4 3.2 4 6 4" {...c} />
          <Path d="M9.3 12.8c.5.4 1.1.4 1.6 0M13.1 12.8c.5.4 1.1.4 1.6 0M10.5 16.2c.9.5 2.1.5 3 0" {...c} />
          <Path d="M20.5 3v3M19 4.5h3" {...c} />
        </>
      )}
      {name === 'produtos' && (
        <>
          <Path d="M10 2h4M11 2v2.5M13 2v2.5M9.5 8.5h5" {...c} />
          <Rect x={7.5} y={8.5} width={9} height={13.5} rx={2.5} {...c} />
          <Path d="M12 5.5V8.5M8 15.5h4" {...c} />
        </>
      )}
      {name === 'grupos' && (
        <>
          <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" {...c} />
          <Circle cx={9} cy={7} r={4} {...c} />
          <Path d="M22 21v-2a4 4 0 0 0-3-3.87" {...c} />
          <Path d="M16 3.13a4 4 0 0 1 0 7.75" {...c} />
        </>
      )}
      {name === 'perfil' && (
        <>
          <Circle cx={12} cy={8} r={4} {...c} />
          <Path d="M4.5 20a7.5 7.5 0 0 1 15 0" {...c} />
        </>
      )}
    </Svg>
  );
}

// Casa do design: ativa (32 pt) = chaminé, telhado em traço 2,5 e corpo preenchido;
// inativa (30 pt, design 75) = só o contorno, traço 1,6.
function HouseGlyph({ color, active }: { color: string; active: boolean }) {
  if (!active) {
    return (
      <Svg width={30} height={30} viewBox="0 0 24 24">
        <Path d="M2.4 11.4 12 3.4l9.6 8" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M16.3 5.6V4.2h2.4v3.4" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M5 11.6v8a1.6 1.6 0 0 0 1.6 1.6h3.1v-5a1 1 0 0 1 1-1h2.6a1 1 0 0 1 1 1v5h3.1a1.6 1.6 0 0 0 1.6-1.6v-8" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={32} height={32} viewBox="0 0 24 24">
      <Rect x={16} y={4} width={2.7} height={5} rx={0.6} fill={color} />
      <Path d="M2.4 11.4 12 3.4l9.6 8" fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <Path fill={color} d="M5 11.6 12 5.8l7 5.8v8a1.6 1.6 0 0 1-1.6 1.6h-3.1v-5a1 1 0 0 0-1-1h-2.6a1 1 0 0 0-1 1v5H6.6A1.6 1.6 0 0 1 5 19.6z" />
    </Svg>
  );
}

// Ordem da pílula, esquerda→direita: rosto (Rotina) · frasco (Produtos) · duas pessoas
// (Grupos — aba Grupos, 80q: perfil + calendário de check-ins). O Perfil abre pela foto
// ao lado de "Olá, Nome" na home e pela engrenagem da aba Grupos (fase 3, grupos reais).
// Leitor de tela (1.67 (3)): antes só "Início" tinha nome; as outras abas eram só ícone. Com
// o cadeado da convidada, o nome diz que está bloqueada e o que fazer.
function rotuloDaAba(key: NavKey, travada: boolean): string {
  if (key === 'rotina') return travada ? t('Rotina, bloqueada. Assine para liberar.') : t('Rotina');
  if (key === 'produtos') return travada ? t('Produtos, bloqueados. Assine para liberar.') : t('Produtos');
  if (key === 'perfil') return t('Perfil');
  return t('Grupos');
}

const NAV_ITEMS: { key: NavKey; route: string }[] = [
  { key: 'rotina',   route: '/protocolo' },
  { key: 'produtos', route: '/recomendacao-produtos' },
  { key: 'grupos',   route: '/grupos' },
];

function GlobalBottomBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  // Tema da tab bar — escurece junto com telas em modo noturno (protocolo)
  const isDark = useAppStore((s) => s.tabBarTheme) === 'dark';
  const convidada = useEhConvidada();

  // O alarme é parte da rotina: no design 44a a aba Rotina aparece ativa nele. No
  // progresso (43d) a Rotina também aparece ativa. (A estante deixou de ser tela própria:
  // é o topo da aba Produtos.) "Seu nome" (set-name) abre pelo Perfil e o mantém ativo.
  const isActive = (route: string) => pathname === route || pathname.startsWith(`${route}/`)
    || (route === '/protocolo' && (pathname === '/alarme' || pathname === '/progresso'))
    || (route === '/perfil' && pathname === '/set-name')
    || (route === '/grupos' && ['/seus-grupos', '/grupo', '/grupo-ranking', '/grupo-jornada'].includes(pathname));

  const activeColor = isDark ? NAV_ACTIVE_DARK : NAV_ACTIVE;
  const inactiveColor = isDark ? NAV_INACTIVE_DARK : NAV_INACTIVE;
  const surface = isDark ? NAV_BG_DARK : '#FFFFFF';
  const homeActive = isActive('/home');
  // 26 pt da base no frame de 852 (home indicator de 34 → 8 dentro dele).
  const bottom = Math.max(16, insets.bottom - 8);
  const vidro = useVidroNavbar();

  const itens = NAV_ITEMS.map((it) => {
    const active = isActive(it.route);
    const travada = convidada && it.key !== 'grupos';
    // Alvo do tour e das dicas (06/nov/2026): o item inteiro (60 × 46).
    return (
      <AlvoGuia key={it.key} chave={`nav-${it.key}` as 'nav-rotina' | 'nav-produtos' | 'nav-grupos'} style={styles.item}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => {
            haptics.tap();
            if (travada) { abrirTrava(it.key === 'rotina' ? 'rotina' : 'produtos'); return; }
            irPara(it.route);
          }}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={rotuloDaAba(it.key, travada)}
          accessibilityState={{ selected: active }}
        >
          {/* Sem o ponto embaixo da aba ativa: no design 75 a aba ativa é só o ícone rosa. */}
          <View style={{ opacity: convidada && it.key !== 'grupos' ? 0.25 : 1 }}>
            <NavGlyph name={it.key} color={active ? activeColor : inactiveColor} active={active} />
          </View>
          {convidada && it.key !== 'grupos' && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <Lock size={16} color="#E0447F" strokeWidth={2.6} />
            </View>
          )}
        </TouchableOpacity>
      </AlvoGuia>
    );
  });

  if (vidro) {
    // ⚠️ Nada com opacidade < 1 POR FORA dos GlassView (quebra o vidro); por dentro, pode.
    const esquema = isDark ? 'dark' : 'light';
    return (
      <>
        <View pointerEvents="box-none" style={[styles.navbar, { bottom }]}>
          <GlassView glassEffectStyle="regular" colorScheme={esquema} isInteractive style={styles.homeVidro}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => { haptics.tap(); irPara('/home'); }}
              style={styles.homeToque}
              accessibilityLabel={t('Início')}
            >
              <HouseGlyph color={homeActive ? activeColor : inactiveColor} active={homeActive} />
            </TouchableOpacity>
          </GlassView>
          <GlassView glassEffectStyle="regular" colorScheme={esquema} isInteractive style={styles.pillVidro}>
            {itens}
            {BORDA_NO_VIDRO && (
              <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox={`0 0 ${PILL_W} 60`}>
                <Defs>
                  <SvgLinearGradient id="bordaNav" x1="0" y1="0.41" x2="1" y2="0.59">
                    <Stop offset="0" stopColor="#FFC2DB" />
                    <Stop offset="0.55" stopColor="#FF5EA8" />
                    <Stop offset="1" stopColor="#F86B79" />
                  </SvgLinearGradient>
                </Defs>
                <Rect x={0.75} y={0.75} width={PILL_W - 1.5} height={58.5} rx={29.25} fill="none" stroke="url(#bordaNav)" strokeWidth={1.5} />
              </Svg>
            )}
          </GlassView>
        </View>
      </>
    );
  }

  return (
    <>
      {/* Véu atrás da barra */}
      <LinearGradient
        pointerEvents="none"
        colors={isDark ? ['rgba(26,31,46,0)', 'rgba(26,31,46,0.85)'] : ['rgba(249,242,245,0)', 'rgba(249,242,245,0.85)']}
        locations={[0, 0.7]}
        style={[styles.fade, { height: 130 + Math.max(0, bottom - 26) }]}
      />
      <View pointerEvents="box-none" style={[styles.navbar, { bottom }]}>
        {/* Casa (Home) */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => { haptics.tap(); irPara('/home'); }}
          style={[styles.homeBtn, { backgroundColor: surface }]}
          accessibilityLabel={t('Início')}
        >
          <HouseGlyph color={homeActive ? activeColor : inactiveColor} active={homeActive} />
        </TouchableOpacity>

        {/* Pílula com borda em degradê */}
        <LinearGradient
          colors={['#FFC2DB', '#FF5EA8', '#F86B79']}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0.41 }}
          end={{ x: 1, y: 0.59 }}
          style={styles.pillBorder}
        >
          <View style={[styles.pill, { backgroundColor: surface }]}>
            {itens}
          </View>
        </LinearGradient>
      </View>
    </>
  );
}

// Id da conta em memória desde já: as telas montam com o cache dela no primeiro render.
void getUserId();

function versaoMenor(a: string, b: string): boolean {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0;
  }
  return false;
}

// Embaixo da pilha, sempre as abas — inclusive quando um push ou link abre direto uma tela
// secundária (ex.: /grupo?id=…): assim o voltar tem para onde ir.
export const unstable_settings = { initialRouteName: '(abas)' };

export default function AppLayout() {
  const router = useRouter();
  // Depois que a home assentou: traz os dados das telas principais (sem montar nenhuma).
  useEffect(() => {
    const t = setTimeout(() => {
      void preaquecerApp();
      void gravarIdiomaNaConta();
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [ready, setReady] = useState(false);
  // A4 (14/dez/2026): o guard lançou (sem rede no meio, resposta inesperada). Antes ficava
  // `ready` false e a tela branca para sempre. Agora mostra a tela de erro; "Tentar de novo"
  // refaz o guard inteiro. Fail closed: o erro NUNCA libera o app.
  const [falhaPortao, setFalhaPortao] = useState(false);
  const [tentativaPortao, setTentativaPortao] = useState(0);
  const [needsName, setNeedsName] = useState(false);
  const tabBarVisible = useAppStore((s) => s.tabBarVisible);
  const subscriptionVerified = useAppStore((s) => s.subscriptionVerified);
  const setSubscriptionVerified = useAppStore((s) => s.setSubscriptionVerified);
  const tabBarTheme = useAppStore((s) => s.tabBarTheme);

  // "Completar perfil" (14/dez/2026, lib/completarPerfil.ts): assinante sem resposta de gravidez
  // não chega à Home. Vale nos dois caminhos do guard (assinatura confirmada agora ou já nesta
  // sessão — o login e o "Restaurar compra" marcam a sessão e antes pulavam tudo). true = abriu.
  const abrirCompletarPerfil = async (user: { id: string; created_at?: string }) => {
    const faltam = await conferirPerfilDaAssinante(user);
    if (!faltam) return false;
    router.replace({ pathname: '/(completar)/completar-perfil', params: { faltam: faltam.join(',') } } as any);
    return true;
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) {
        router.replace('/');
        return;
      }

      // Parte B, Fase 8: versão abaixo da mínima não entra. Sem resposta, segue.
      const app = PULAR_PAYWALL ? null : await statusApp();
      if (app?.versao_minima && versaoMenor(Constants.expoConfig?.version ?? '', app.versao_minima)) {
        router.replace('/atualize' as any);
        return;
      }

      // Guard de nome — APENAS marca o estado; NUNCA navega. Um router.replace
      // para o grupo (onboarding) aqui criava um loop: o (onboarding)/_layout via
      // sessão + assinante e mandava de volta para /home, e assim sem parar (a
      // tela "entrava e saía" e a usuária não conseguia digitar). Agora o guard só
      // decide se a captura de nome deve ser RENDERIZADA no lugar do app (ver render
      // abaixo). O efeito NÃO pode parar aqui: precisa seguir até verificar a
      // assinatura e setar `ready`, senão `if (!ready) return null` deixaria a tela
      // branca para sempre. `needsName` é um estado paralelo ao `ready`.
      // Espaço em branco conta como vazio (mesma regra da validação do input).
      try {
        const { data: userData, error: erroNome } = await supabase
          .from('users')
          .select('nome')
          .eq('id', session.user.id)
          .single();
        // Só pede o nome com a resposta em mãos: falha de leitura não é "sem nome".
        // PGRST116 = a conta ainda não tem linha em `users`, aí falta mesmo.
        if (!erroNome || erroNome.code === 'PGRST116') setNeedsName(!(userData?.nome ?? '').trim());
        else console.warn('[app] leitura do nome falhou:', erroNome);
      } catch {
        // Em caso de erro não bloqueamos o nome check
      }

      // Pula o check de assinatura se já foi verificado nesta sessão (evita tela branca no remount)
      if (PULAR_PAYWALL || subscriptionVerified) {
        // Servidor: liga as compras anônimas do RevenueCat à conta (uma vez; não bloqueia).
        void vincularAssinatura(session.user.id);
        if (await abrirCompletarPerfil(session.user)) return;
        setReady(true);
        return;
      }

      // Garante que o RC está logado com o usuário correto antes de verificar a assinatura
      // (corrige race condition: _layout.tsx faz loginRevenueCat de forma assíncrona)
      await comTetoRc(loginRevenueCat(session.user.id));

      // Guard de assinatura — fail closed: resposta negativa ou nenhuma confirmação vai para o
      // paywall. Se o RevenueCat falhar ou não responder, `confirmPremium` confere no Superwall
      // e no servidor antes de negar.
      // 1.64 (2): assinante pelo aparelho entra, com ou sem onboarding (decisão do produto). A
      // compra de OUTRA conta já é barrada dentro do `confirmPremium` (prova da Apple →
      // `outraConta`). A 1.64 (1) também mandava ao onboarding quem paga com uma compra ainda
      // sem conta no servidor (130 assinaturas assim em 23/nov) — ex.: comprou no onboarding e
      // entrou com outro login.
      const premium = await confirmPremium({ label: 'portao' });
      if (!premium) {
        // Parte B: convidada abre sempre no grupo; sem resposta e sem histórico, paywall.
        const estado = await carregarAcesso(session.user.id);
        if (estado === 'convidada') {
          const grupos = await comTetoRc(meusGrupos());
          void vincularAssinatura(session.user.id);
          setReady(true);
          if (grupos?.[0]) abrirComTrilha(['/grupos', { pathname: '/grupo', params: { id: grupos[0].id } }]);
          return;
        }
        // 1.64: "sem grupo" só para quem foi convidada de verdade; sem onboarding → tela rosa e
        // onboarding completo, já logada (também ao reabrir o app no meio dele); o resto, paywall.
        // Até a 1.63 toda conta sem assinatura ia a "sem grupo" com o modo convidada ligado.
        await decidirSemAssinatura(session.user, router, 'abertura');
        return;
      }
      definirAcesso('assinante', session.user.id);

      setSubscriptionVerified(true);
      // Servidor: liga as compras à conta (não bloqueia).
      void vincularAssinatura(session.user.id);
      if (await abrirCompletarPerfil(session.user)) return;
      setReady(true);
    }).catch((e) => {
      console.error('[app] guard falhou:', e);
      registrarErroApp('portao', e instanceof Error ? e : new Error(String(e)));
      setFalhaPortao(true);
    });
  }, [tentativaPortao]);

  // Guard liberou (home OU captura de nome): destino da abertura pronto → a splash
  // pode revelar. (Não-assinante vai para o paywall-soft, que avisa ao montar.)
  const markSplashDestinationReady = useAppStore((st) => st.markSplashDestinationReady);
  useEffect(() => {
    if (ready || falhaPortao) markSplashDestinationReady();
  }, [ready, falhaPortao]);

  // Parte B, Fase 7: com a convidada ligada, reconfere ao voltar ao app. Assinatura vencida
  // vira convidada sem aviso; quem ficou sem grupo vai para a tela sem grupo.
  useEffect(() => {
    if (!ready || PULAR_PAYWALL) return;
    const sub = AppState.addEventListener('change', (e) => {
      if (e !== 'active') return;
      void (async () => {
        if (!(await convidadaLigada())) return;
        const uid = await getUserId();
        if (!uid) return;
        const eraConvidada = useAcesso.getState().estado === 'convidada';
        if ((await reconferirAcesso(uid)) !== 'sem_acesso') return;
        // 1.64: perdeu o acesso → "sem grupo" só se era convidada; senão onboarding ou paywall.
        const { data: { session: s } } = await supabase.auth.getSession();
        await decidirSemAssinatura(s?.user ?? { id: uid }, router, 'reconferir', eraConvidada);
      })();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Convite de retorno da espinha (12 h / 24 h): o servidor decide, ao abrir o app.
  // Pós-compra v2 (lib/filaProdutosCasa.ts): produtos de casa ainda não enviados (o envio da tela
  // de espera falhou, ou a ex-convidada esperava a rotina base) — tenta a cada abertura e cada
  // volta ao app. Sem fila, não faz nada.
  useEffect(() => {
    if (!ready) return;
    void carregarFila().then(() => tentarEnviarFila());
    const sub = AppState.addEventListener('change', (e) => { if (e === 'active') void tentarEnviarFila(); });
    return () => sub.remove();
  }, [ready]);

  useEffect(() => {
    if (!ready || needsName || useAcesso.getState().estado === 'convidada') return;
    void buscarConvite();
    const sub = AppState.addEventListener('change', (estado) => { if (estado === 'active') void buscarConvite(); });
    return () => sub.remove();
  }, [ready, needsName]);

  // "Compartilhar com o NIKS": ÚNICO ponto que abre a análise de um produto
  // compartilhado. Só roda com `ready` (sessão + assinatura já verificadas pelo
  // guard acima) e sem captura de nome pendente — então o share nunca pula o
  // paywall. Cobre cold start, app em background e retomada depois de
  // login/paywall (todos terminam montando este layout). O ref impede abrir duas
  // vezes o mesmo share (StrictMode / re-render).
  const pendingShare = useAppStore((s) => s.pendingShare);
  const consumedShareIdRef = useRef<string | null>(null);
  const segments = useSegments();
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const { track } = useMixpanel();
  useEffect(() => {
    if (!ready || needsName || !pendingShare) return;
    if (consumedShareIdRef.current === pendingShare.id) return;
    consumedShareIdRef.current = pendingShare.id;

    let cancelled = false;
    (async () => {
      // 1. Seletor nativo aberto (ex.: galeria da foto da home): o JS não consegue
      //    fechá-lo, então espera a usuária fechar. Empilhar por baixo dele deixava a
      //    tela escondida e o consentimento sem conseguir aparecer.
      if (isNativePresentationOpen()) {
        console.warn('[share] share recebido com seletor nativo aberto — aguardando fechar');
        track('product_share_blocked_by_modal', { tipo: 'seletor_nativo' });
        await waitForNativePresentationToClose();
        if (cancelled) return;
        console.log('[share] seletor nativo fechado — seguindo para a análise');
      }

      // 2. Telas do Stack por cima do (app) (câmera, resultado, ajustar-foto…):
      //    volta para o (app) antes de empilhar, para nada ficar por cima.
      const topGroup = segmentsRef.current[0];
      if (topGroup !== '(app)' && router.canDismiss()) {
        console.warn(`[share] share recebido com ${topGroup} por cima — dismissAll antes do push`);
        track('product_share_blocked_by_modal', { tipo: 'tela_empilhada', grupo: topGroup ?? null });
        router.dismissAll();
      }

      router.push('/(scan)/share-product-loading' as any);
    })();
    return () => { cancelled = true; };
  }, [ready, needsName, pendingShare]);

  // ── Tutorial de primeiro acesso da home (coach marks) ─────────────────────
  // Só para usuária NOVA (armado no fim do onboarding — ver `notifications.tsx`)
  // e uma vez na vida. As condições extras não são zelo: cada uma cobre um jeito
  // conhecido de o tutorial aparecer na hora errada.
  //   • `ready && !needsName` — depois dos guards de assinatura e de nome, senão
  //     o overlay escureceria a captura de nome ou uma tela a caminho do paywall;
  //   • `pathname === '/home'` — os alvos só existem na home (e a navbar muda de
  //     aba sozinha se a usuária sair);
  //   • `!pendingShare` — o "Compartilhar com o NIKS" empilha `(scan)` por cima
  //     do (app); os dois disputando a tela deixariam o tutorial escondido atrás;
  //   • `stageReady` — a home abre com SKELETON no cold start; destacar um card
  //     ainda pulsando explicaria a coisa errada.
  const homeTutorialPending = useAppStore((s) => s.homeTutorialPending);
  // Ensaio de dev (Perfil → "Primeira entrada (tutorial v2)"): ignora o "já viu" até fechar o app.
  const ensaioDev = useTutorialHomeV2((s) => s.ensaioDev);
  const homeTutorialSeen = useAppStore((s) => s.homeTutorialSeen) && !(__DEV__ && ensaioDev);
  const finishHomeTutorial = useAppStore((s) => s.finishHomeTutorial);
  // Concluir tranca nos DOIS lugares: o flag local corta o tutorial na hora (sem
  // esperar a rede) e o servidor guarda o "esta CONTA já viu", que é o que
  // sobrevive a logout, reinstalação e troca de aparelho. A escrita é
  // fire-and-forget — ver `lib/homeTutorial.ts`.
  // Tutorial da Home v2 (1.72, 15/dez/2026): o tour de 6 paradas virou o balão 1 (componente
  // `TutorialHomeV2`). Ele não chama mais `comecarDesafios` (no máximo 2 balões na Home); o
  // balãozinho das missões continua ao lado do botão, para quem quiser.
  const handleCoachFinish = useCallback(() => {
    finishHomeTutorial();
    if (!emEnsaioDev()) void markHomeTutorialSeenOnServer();
  }, [finishHomeTutorial]);
  const infoHome = useTutorialHomeV2((s) => s.info);
  const homeLivre = useTutorialHomeV2((s) => s.homeLivre);
  const uidTutorial = useUserId();
  const balaoPendente = useBalaoPendenteHome(uidTutorial);
  const balaoRotina = useBalaoPendenteRotina(uidTutorial);
  const rotinaLivre = useTutorialHomeV2((s) => s.rotinaLivre);
  const guiaAtiva = useGuia() != null;
  const coachStageReady = useCoachStageReady('home');
  const pathname = usePathname();
  const navbarVisivel = tabBarVisible && !TELA_CHEIA.has(pathname);
  // O tutorial só começa depois que a splash de abertura terminou o fade — senão
  // ele mediria/desenharia por baixo da logo.
  const splashDone = useAppStore((s) => s.splashDone);
  const showCoachMarks =
    splashDone &&
    ready &&
    !needsName &&
    !pendingShare &&
    pathname === '/home' &&
    homeTutorialPending &&
    !homeTutorialSeen &&
    coachStageReady &&
    !!infoHome;

  // Tutorial de primeira entrada de Produtos (59a–59d): uma vez por conta, armado
  // pela própria tela ao ganhar foco (lib/produtosTutorial.ts). O palco só fica
  // pronto com a estante carregada e "Recomendados pra você" na tela (pronto ou
  // "Montando sua recomendação…") — sem a seção, o tutorial espera a próxima visita.
  const produtosTutorialPending = useProdutosTutorialPending();
  const produtosStageReady = useCoachStageReady('produtos');
  const showProdutosCoachMarks =
    splashDone &&
    ready &&
    !needsName &&
    !pendingShare &&
    !showCoachMarks &&
    !guiaAtiva && // durante um desafio o tutorial da aba espera (ela está seguindo a dica)
    pathname === '/recomendacao-produtos' &&
    produtosTutorialPending &&
    produtosStageReady;

  // Apareceu: já conta como visto no servidor (fechar o app no meio não o traz de volta).
  useEffect(() => {
    if (showProdutosCoachMarks) void marcarProdutosTutorialVisto();
  }, [showProdutosCoachMarks]);

  // ── Tutorial dos Grupos: obrigatório, um de cada vez, atravessa até 3 telas ────────
  const etapaGrupos = useEtapaTutorialGrupos();
  const convidadaNoApp = useEhConvidada();
  const gruposLiberado = splashDone && ready && !needsName && !pendingShare && !showCoachMarks && !guiaAtiva && !convidadaNoApp;
  const gruposStageReady = useCoachStageReady(etapaGrupos?.stage ?? 'grupos');
  const showGruposTutorial = gruposLiberado && !!etapaGrupos && pathname === etapaGrupos.rota && gruposStageReady;
  const tutorialGruposAtivo = !!etapaGrupos;
  // Balão 2 do tutorial da Home v2: na volta à Home depois do balão 1, com a Home assentada e
  // nada mais por cima ou a caminho (carta para raspar, aviso de sequência — `homeLivre`).
  const showBalao2 =
    splashDone && ready && !needsName && !pendingShare && pathname === '/home' && coachStageReady
    && homeLivre && !!infoHome && balaoPendente === 'lembrete' && !showCoachMarks && !showProdutosCoachMarks
    && !guiaAtiva && !tutorialGruposAtivo && !convidadaNoApp;
  // Caminho "conhecer" (modo zero): balões 2 e 3 na aba Rotina, com a lista na tela e nada por cima.
  const showBalaoRotina =
    splashDone && ready && !needsName && !pendingShare && pathname === '/protocolo' && rotinaLivre
    && balaoRotina != null && !guiaAtiva && !tutorialGruposAtivo && !convidadaNoApp;
  // Passeio do app (5 paradas): na Home, depois do último balão de cada caminho, nas mesmas
  // condições do balão 2.
  const showPasseio =
    splashDone && ready && !needsName && !pendingShare && pathname === '/home' && coachStageReady
    && homeLivre && !!infoHome && balaoPendente === 'tour' && !showCoachMarks && !showProdutosCoachMarks
    && !guiaAtiva && !tutorialGruposAtivo && !convidadaNoApp;
  const tutorialHomeNaTela = showCoachMarks || showBalao2 || showBalaoRotina || showPasseio;
  // Reabriu com o tutorial pela metade: ele volta sozinho.
  useEffect(() => {
    if (gruposLiberado) retomarTutorialGrupos();
  }, [gruposLiberado]);
  // Leva à tela de cada trecho, uma vez por trecho (um push no meio não é arrastado de volta).
  const etapaLevada = useRef<string | null>(null);
  const [trocandoDeTela, setTrocandoDeTela] = useState(false);
  useEffect(() => {
    if (!etapaGrupos) { etapaLevada.current = null; setTrocandoDeTela(false); return; }
    if (!gruposLiberado || etapaLevada.current === etapaGrupos.chave) return;
    etapaLevada.current = etapaGrupos.chave;
    // Com a trilha por trás (Grupos › Seus grupos › grupo), para o voltar seguir o caminho do
    // tutorial mesmo quando ele é retomado de outra aba (lib/navegar).
    const grupoDoTutorial = { pathname: '/grupo', params: { id: etapaGrupos.grupoId ?? '' } } as const;
    if (etapaGrupos.rota === '/grupo') abrirComTrilha(['/grupos', '/seus-grupos', grupoDoTutorial]);
    else if (etapaGrupos.rota === '/seus-grupos') abrirComTrilha(['/grupos', '/seus-grupos']);
    else if (pathname !== etapaGrupos.rota) irPara(etapaGrupos.rota);
    // Barra toques entre uma tela e outra; sem rede, solta e o tutorial espera a tela carregar.
    setTrocandoDeTela(true);
    const t = setTimeout(() => setTrocandoDeTela(false), 8000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapaGrupos?.chave, gruposLiberado]);

  // Saiu da tela do trecho com ele já à vista (um push, um link, o voltar do Android): o
  // tutorial não fica pendurado para recomeçar na volta — segue para o próximo trecho, se ela
  // foi para a tela dele, ou conta como visto (13/nov/2026: "cada tutorial só uma vez").
  const trechoMostrado = useRef<string | null>(null);
  useEffect(() => {
    if (showGruposTutorial && etapaGrupos) { trechoMostrado.current = etapaGrupos.chave; return; }
    if (!etapaGrupos || trechoMostrado.current !== etapaGrupos.chave || pathname === etapaGrupos.rota) return;
    trechoMostrado.current = null;
    saiuDaTelaDoTutorialGrupos(pathname);
  }, [showGruposTutorial, etapaGrupos, pathname]);

  // Aquece o Skia antes do 1º tutorial/dica: conta nova logo na entrada (o tour vem em
  // seguida); as demais, depois que a home assentou. Sai depois de desenhar.
  const [aquecer, setAquecer] = useState(false);
  const tourArmado = homeTutorialPending && !homeTutorialSeen;
  const jaAqueceu = useRef(false);
  useEffect(() => {
    if (!ready || jaAqueceu.current) return;
    jaAqueceu.current = true;
    const liga = setTimeout(() => setAquecer(true), tourArmado ? 0 : 1200);
    const desliga = setTimeout(() => setAquecer(false), (tourArmado ? 0 : 1200) + 800);
    return () => { clearTimeout(liga); clearTimeout(desliga); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // A pilha não depende de nada desta tela (opções fixas): memorizada, um re-render do layout
  // (navbar, rota, store) não reprocessa as ~20 telas a cada navegação (12/nov/2026).
  const pilha = useMemo(() => (
    <Stack screenOptions={{ headerShown: false, fullScreenGestureEnabled: true }}>
      <Stack.Screen name="(abas)" />
      {TELAS_DA_PILHA.map((name) => (
        <Stack.Screen
          key={name}
          name={name}
          options={name === 'convidar-grupo' ? { presentation: 'modal' } // folha nativa (12/nov/2026)
            // "Por que essa rotina é sua" (1.72): sobe por cima de tudo; as páginas passam de lado, então
            // sem o gesto de voltar (fecha no X ou no botão final).
            : name === 'por-que-rotina' ? { presentation: 'fullScreenModal', gestureEnabled: false }
            // Detalhe do check-in (12/nov/2026): por cima da tela de trás, que aparece enquanto ela
            // puxa para baixo para sair; a entrada e a saída são da própria tela.
            // Ficha do produto da Rotina (14/dez/2026): o mesmo formato do detalhe do check-in.
            : name === 'checkin-detalhe' || name === 'ficha-produto' ? { presentation: 'transparentModal', animation: 'none', gestureEnabled: false }
            : SEM_ANIMACAO.has(name) ? { gestureEnabled: false, animation: 'fade', animationDuration: 380 }
            : SEM_GESTO.has(name) ? { gestureEnabled: false } : SO_BORDA.has(name) ? { fullScreenGestureEnabled: false } : undefined}
          // Uma cópia só de cada tela na pilha (abrir de novo tira a antiga); o grupo e o
          // detalhe do check-in, uma por grupo/check-in.
          dangerouslySingular={name === 'grupo' ? (_n, p) => `grupo:${p?.id ?? ''}`
            : name === 'checkin-detalhe' ? (_n, p) => `cd:${p?.ids ?? ''}`
            : name === 'ficha-produto' ? (_n, p) => `fp:${p?.passo ?? ''}` : true}
        />
      ))}
    </Stack>
  ), []);

  if (!ready && falhaPortao) {
    return (
      <View style={estilosFalha.tela}>
        <Text style={estilosFalha.titulo} accessibilityRole="header">{t('Não deu para abrir esta tela')}</Text>
        <Pressable
          onPress={() => { haptics.tap(); setFalhaPortao(false); setTentativaPortao((n) => n + 1); }}
          style={estilosFalha.botao}
          accessibilityRole="button"
        >
          <Text style={estilosFalha.botaoTexto}>{t('Tentar de novo')}</Text>
        </Pressable>
        <Pressable onPress={() => { haptics.tap(); void abrirSuporteComErro('entrada do app'); }} style={estilosFalha.secundario} accessibilityRole="button">
          <Text style={estilosFalha.secundarioTexto}>{t('Falar com o suporte')}</Text>
        </Pressable>
      </View>
    );
  }
  if (!ready) return null;

  // Nome vazio → renderiza a captura no lugar do app (mesma fonte da etapa do
  // onboarding). Só chega aqui com `ready` true, ou seja, assinatura já verificada
  // (o guard de assinatura continua fail closed e intocado). Ao salvar, `onSaved`
  // apenas libera a renderização — sem navegação, sem remontar layout, sem loop.
  if (needsName) return <NameCapture onSaved={() => setNeedsName(false)} />;

  return (
    <View style={{ flex: 1 }}>
      {/* Pilha nativa (10/nov/2026): embaixo as 6 abas (`(abas)/_layout.tsx`); por cima, as
          telas secundárias, com o "deslizar para voltar" do iOS (a tela segue o dedo e a de trás
          aparece por baixo). De qualquer ponto da tela, exceto onde há rolagem horizontal
          (`SO_BORDA`: aí só da borda). Sem gesto nenhum no check-in e no skincare em andamento
          (`SEM_GESTO`), onde voltar perderia o que está sendo feito — lá só o botão. */}
      {pilha}
      {/* A navbar volta com um esmaecimento curto (12/nov/2026): ao sair de uma tela cheia (a
          comemoração do skincare, a câmera…) ela não "pisca" por cima da tela que ainda está saindo.
          E sai do mesmo jeito: abrindo o detalhe do check-in, ela sumia de uma vez no 1º quadro.
          ⚠️ 13/nov/2026: entra e sai DESLIZANDO (só translateY), nunca com opacidade. A casa e a
          pílula são Liquid Glass (`GlassView`): montadas por baixo de uma opacidade < 1 (o FadeIn
          de antes), o vidro não desenha — voltando das Conquistas o círculo da casa sumia. */}
      {navbarVisivel && (
        <Animated.View entering={SlideInDown.duration(320).easing(Easing.bezier(0.23, 1, 0.32, 1))} exiting={SlideOutDown.duration(200)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <GlobalBottomBar />
        </Animated.View>
      )}
      {aquecer && <PreaquecerVeu />}
      {navbarVisivel && !tutorialHomeNaTela && !showProdutosCoachMarks && !guiaAtiva && !tutorialGruposAtivo && !convidadaNoApp && <BalaoEspinha />}
      {/* Pop-up "Nova versão do NIKS" (13/nov/2026): só na Home carregada, assinante (a convidada
          fica de fora), sem tutorial nem desafio na tela. */}
      {/* Rotina nova como proposta depois do "Completar perfil" (14/dez/2026, lib/propostaRotina.ts):
          mesmas condições do aviso de versão nova. */}
      <PropostaRotina liberado={splashDone && ready && !needsName && !pendingShare && pathname === '/home' && coachStageReady
        && !convidadaNoApp && !(homeTutorialPending && !homeTutorialSeen) && balaoPendente == null && !guiaAtiva && !tutorialGruposAtivo} />
      <AvisoAtualizacao liberado={splashDone && ready && !needsName && !pendingShare && pathname === '/home' && coachStageReady
        && !convidadaNoApp && !(homeTutorialPending && !homeTutorialSeen) && balaoPendente == null && !guiaAtiva && !tutorialGruposAtivo} />
      {/* ⚠️ DEPOIS da navbar e IRMÃO dela, de propósito: o tutorial precisa
          escurecer a tela inteira, navbar inclusive (designs 58/59). Dentro da
          `home.tsx` ele ficaria ABAIXO da navbar por mais zIndex que levasse
          (zIndex só vale entre irmãos; a navbar é do layout, a home é filha do
          <Tabs>). Ver "Feature: Tutorial de primeiro acesso" no README. */}
      {showCoachMarks && infoHome && <Balao1HomeV2 info={infoHome} onFim={handleCoachFinish} />}
      {showBalao2 && infoHome && <Balao2HomeV2 info={infoHome} />}
      {showBalaoRotina && balaoRotina && <BalaoRotinaV2 key={balaoRotina} parada={balaoRotina} />}
      {showPasseio && <PasseioV2 />}
      {showProdutosCoachMarks && <ProdutosCoachMarks onFinish={() => { void finishProdutosTutorial(); }} />}
      {showGruposTutorial && etapaGrupos && (
        <TutorialOverlay
          key={etapaGrupos.chave}
          stops={etapaGrupos.stops}
          semPular
          antes={etapaGrupos.antes}
          total={etapaGrupos.total}
          onParada={registrarParada}
          qual="grupos"
          onFinish={() => { void avancarTutorialGrupos(); }}
        />
      )}
      {tutorialGruposAtivo && trocandoDeTela && !showGruposTutorial && <View style={[StyleSheet.absoluteFill, { zIndex: 40 }]} />}
      {/* Aviso "Sua rotina está pronta" do lote "Montar minha rotina" (Fase 6) + toque
          no push dele. Irmão da navbar pelo mesmo motivo: fica por cima de qualquer aba. */}
      {!tutorialHomeNaTela && !showProdutosCoachMarks && !guiaAtiva && !tutorialGruposAtivo && <AvisoLote />}
      {/* Cortesia de boas-vindas (26/nov/2026): "Seus 100 NIKS Points chegaram" — components/AvisoCortesia.tsx */}
      {/* Sempre montado (01/dez/2026): desmontar a cada troca destas flags fazia o aviso vibrar e
          contar `cortesia_aviso_visto` de novo a cada ~3 s. Agora só esconde. */}
      <AvisoCortesia oculto={!!(tutorialHomeNaTela || showProdutosCoachMarks || guiaAtiva || tutorialGruposAtivo)} />
      {/* Convite de grupo aberto pelo link (lib/convitePendente.ts): só depois do guard. */}
      {!tutorialHomeNaTela && !showProdutosCoachMarks && !guiaAtiva && !tutorialGruposAtivo && <ConvitePendente />}
      {/* Toque em qualquer push (inclusive o que abriu o app) → lib/pushToque.ts. Fora do
          tutorial também: o toque do lote espera o aviso montar. */}
      <ToquePush />
      <AvisoCadeado />
    </View>
  );
}

const styles = StyleSheet.create({
  fade: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
  },
  // Barra flutuante (nav "splitHouse" da 57d): casa + pílula, centralizadas, gap 14.
  navbar: {
    position: 'absolute',
    left: 0, right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
  },
  homeBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'rgb(192,32,106)',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 11,
    elevation: 8,
  },
  // Borda de 1,5 pt em degradê = o degradê por fora + a pílula branca por dentro.
  pillBorder: {
    height: 60,
    borderRadius: 30,
    padding: 1.5,
    shadowColor: 'rgb(192,32,106)',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 11,
    elevation: 8,
  },
  pill: {
    flex: 1,
    borderRadius: 28.5,
    paddingHorizontal: 10 - 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  item: {
    width: 60,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Liquid Glass (TESTE): mesmas medidas da casa e da pílula, sem fundo nem sombra rosa
  // (o vidro do sistema tem sombra e brilho próprios).
  homeVidro: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  homeToque: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillVidro: {
    width: PILL_W,
    height: 60,
    borderRadius: 30,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});

// Mesmo visual das telas de erro (components/ErroAba.tsx), sem navbar: o app ainda não abriu.
const estilosFalha = StyleSheet.create({
  tela: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: '#F9F2F5' },
  titulo: { fontSize: 22, fontWeight: '700', letterSpacing: -0.5, color: '#121212', textAlign: 'center' },
  botao: { height: 52, paddingHorizontal: 32, borderRadius: 100, backgroundColor: '#FF5EA8', justifyContent: 'center', marginTop: 8 },
  botaoTexto: { fontSize: 17, fontWeight: '600', letterSpacing: -0.4, color: '#FFFFFF' },
  secundario: { height: 44, paddingHorizontal: 24, justifyContent: 'center' },
  secundarioTexto: { fontSize: 16, fontWeight: '600', letterSpacing: -0.3, color: '#FF5EA8' },
});
