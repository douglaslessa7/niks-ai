import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ScanLoadingView } from '../../components/scan/ScanLoadingView';
import { ObPillButton } from '../../components/onboarding/kit';
import { haptics } from '../../lib/haptics';
import { analisarEspinha, fotoAtual, lerUltimaAnalise, limparFoto, salvarUltimaAnalise } from '../../lib/sosEspinha';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';

// Carregamento do SOS espinha: a tela única de loading dos scans, com a foto dela e a linha
// de scan no disco. Os três desfechos sem análise têm texto e botão próprios.

type Aviso = { titulo: string; texto: string; botao: string; acao: () => void };

const DISCO = 224;

function FotoComScan({ uri }: { uri?: string }) {
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(y, { toValue: DISCO - 2, duration: 1500, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(y, { toValue: 0, duration: 1500, easing: Easing.linear, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [y]);
  return (
    <View style={{ width: DISCO, height: DISCO, borderRadius: DISCO / 2, overflow: 'hidden', backgroundColor: '#FFE3EF' }}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, backgroundColor: '#FF5EA8', transform: [{ translateY: y }] }} />
    </View>
  );
}

export default function SosLoading() {
  const router = useRouter();
  const [percentual, setPercentual] = useState(0);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [uri] = useState(() => fotoAtual()?.uri);
  const vivoRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const atualRef = useRef(0);
  const rodandoRef = useRef(false);

  // Cerca de 9 s até 92%, o tempo típico da análise; depois anda devagar até 99.
  const andar = useCallback(() => {
    if (atualRef.current >= 99) return;
    const c = atualRef.current;
    timerRef.current = setTimeout(() => {
      atualRef.current += 1;
      setPercentual(atualRef.current);
      andar();
    }, c < 60 ? 70 : c < 80 ? 130 : c < 92 ? 300 : 3000);
  }, []);

  const pararBarra = () => { if (timerRef.current) clearTimeout(timerRef.current); };

  const outraFoto = useCallback(() => { haptics.tap(); router.back(); }, [router]);

  const executar = useCallback(async () => {
    if (rodandoRef.current) return;
    rodandoRef.current = true;
    setAviso(null);
    atualRef.current = 0;
    setPercentual(0);
    andar();
    const inicio = Date.now();
    const r = await analisarEspinha();
    rodandoRef.current = false;
    // Mixpanel: só status e contagens (nada da foto nem do texto da análise).
    const ms = Date.now() - inicio;
    if (r.status === 'ok') {
      const a = r as any;
      trackFora('sos_resultado', {
        ms,
        produtos: Array.isArray(a.produtos) ? a.produtos.length : null,
        cuidados: Array.isArray(a.cuidados) ? a.cuidados.length : null,
      });
    } else {
      trackFora('sos_erro', { ms, motivo: r.status, motivo_foto: r.status === 'precisa_foto' ? (r.motivo ?? null) : null });
    }
    if (!vivoRef.current) return;
    pararBarra();

    if (r.status === 'ok') {
      await salvarUltimaAnalise(r);
      limparFoto();
      setPercentual(100);
      haptics.success();
      setTimeout(() => { if (vivoRef.current) router.replace('/(scan)/sos-resultado' as any); }, 400);
      return;
    }
    if (r.status === 'precisa_foto') {
      // O motivo vem do servidor (01/dez/2026); sem ele (servidor antigo), o texto de sempre.
      const textoPorMotivo: Record<string, string> = {
        escura: t('A foto ficou escura. Vá para perto de uma janela ou luz clara.'),
        borrada: t('A foto ficou tremida. Segure o celular firme e espere o foco.'),
        longe: t('A espinha ficou pequena demais. Aproxime o celular, a um palmo do rosto.'),
        sem_pele: t('Não encontrei pele na foto. Aponte a câmera para a espinha.'),
        sem_lesao: t('Não vi nenhuma espinha. Deixe a espinha bem no centro da foto.'),
      };
      const texto = (r.motivo && textoPorMotivo[r.motivo]) || t('Tire outra foto, com boa luz e com a espinha no centro.');
      setAviso({ titulo: t('Não consegui ver bem'), texto, botao: t('Tirar outra foto'), acao: outraFoto });
    } else if (r.status === 'limite') {
      const temUltima = !!(await lerUltimaAnalise());
      if (!vivoRef.current) return;
      setAviso({
        titulo: t('Você já fez 5 análises hoje'),
        texto: t('Amanhã você pode analisar de novo. Até lá, siga os cuidados da sua última análise.'),
        botao: temUltima ? t('Ver minha última análise') : t('Concluir'),
        acao: () => { haptics.tap(); router.replace((temUltima ? '/(scan)/sos-resultado' : '/(app)/home') as any); },
      });
    } else {
      setAviso({ titulo: t('Não deu para analisar agora'), texto: t('Verifique sua internet e tente de novo.'), botao: t('Tentar novamente'), acao: () => { haptics.tap(); executar(); } });
    }
  }, [andar, outraFoto, router]);

  useEffect(() => {
    vivoRef.current = true;
    executar();
    return () => { vivoRef.current = false; pararBarra(); limparFoto(); };
    // Só na montagem: refazer este efeito apagaria a foto no meio da análise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (aviso) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F9F2F5', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
        <LinearGradient colors={['#FFE3EF', '#FCEAF2', '#F9F2F5', '#F9F2F5']} locations={[0, 0.3, 0.6, 1]} style={StyleSheet.absoluteFill} />
        <Text style={{ fontSize: 24, fontWeight: '700', letterSpacing: -0.5, color: '#121212', textAlign: 'center' }}>{aviso.titulo}</Text>
        <Text style={{ fontSize: 16, lineHeight: 23, color: '#515151', textAlign: 'center', marginTop: 10, marginBottom: 28 }}>{aviso.texto}</Text>
        <ObPillButton label={aviso.botao} onPress={aviso.acao} width={280} />
      </View>
    );
  }

  return (
    <ScanLoadingView
      kind="sos"
      percentage={percentual}
      showDemandNotice={false}
      countdown={0}
      countdownPaused={false}
      showError={false}
      onRetry={executar}
      center={<FotoComScan uri={uri} />}
    />
  );
}
