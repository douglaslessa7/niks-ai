import { useEffect, useRef, useState } from 'react';
import { View, Text, Image, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Device from 'expo-device';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Ellipse } from 'react-native-svg';
import Sensivel from '../../components/Sensivel';
import { haptics } from '../../lib/haptics';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { t } from '../../lib/i18n';
import { registrarFotoPartida } from '../../lib/boasVindas';
import { registrarErroApp } from '../../lib/erroApp';
import { comTempoMaximo } from '../../lib/comTempoMaximo';
import { BvScreen } from '../../components/boasVindas/kit';
import { PC, usePcFrame } from '../../components/posCompra/pcKit';

// Pós-compra v2 · tela 6 "Registre o seu antes"
// (design-handoff/pos-compra-v2/06-foto-de-ponto-de-partida.html).
// Mesma lógica da bv-foto: câmera FRONTAL de verdade dentro do card, com a moldura oval
// tracejada; a foto fica no cache do app (`registrarFotoPartida`) e, depois do cadastro, vira a
// Foto do dia 1. Não vai para IA nenhuma.
// Sem câmera (simulador) ou sem permissão: o card mostra a selfie do design (o oval já vem
// desenhado nela) e o disparo segue sem foto (em dev no simulador, abre a galeria).
// 1.71: a câmera só dispara depois de pronta (`onCameraReady`) e com tempo máximo. Depois do
// primeiro erro da câmera, ou de 10 s na tela, aparece "Pular por agora": antes, um erro da
// câmera deixava a tela sem saída (e reabrir o app voltava para ela). Pulada, a foto do dia
// fica para o fim do primeiro skincare, que começa pela Home. Erro vai para `erros_app`
// (tela `pc-foto`) e para o Mixpanel (`pc_foto_erro`).
const SELFIE = require('../../assets/pos-compra/selfie.jpg');
// Oval do design, medido na selfie (350 × 378): centro (175, 176), raios 102 × 137.
const OVAL = { cx: 175 / 350, cy: 176 / 378, rx: 102 / 350, ry: 137 / 378 };
const PULAR_DEPOIS_MS = 10_000;
const FOTO_MAX_MS = 8_000;

export default function PcFoto() {
  const router = useRouter();
  const { track } = useMixpanel();
  const { top, bottom } = usePcFrame();
  const { width, height } = useWindowDimensions();
  const [perm, pedirPerm] = useCameraPermissions();
  const [foto, setFoto] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const cam = useRef<CameraView>(null);
  const tirando = useRef(false);
  const [pronta, setPronta] = useState(false);
  const [mostrarPular, setMostrarPular] = useState(false);
  const pularPor = useRef<'erro' | 'tempo' | null>(null);
  const erros = useRef(0);
  const simulador = !Device.isDevice;
  const cameraOk = !simulador && !!perm?.granted;

  useEffect(() => {
    if (!simulador && perm && !perm.granted && perm.canAskAgain) void pedirPerm();
  }, [perm?.granted]);

  useEffect(() => {
    const id = setTimeout(() => {
      if (!pularPor.current) pularPor.current = 'tempo';
      setMostrarPular(true);
    }, PULAR_DEPOIS_MS);
    return () => clearTimeout(id);
  }, []);

  // Card de 350 × 378 no design; encolhe em tela baixa para não encostar no disparo.
  const cardW = width - 40;
  const cabecalho = 10 + 32 + 14 - 6 + 40 + 14 + 24 + 14;
  const rodape = 14 + 70 + 14 + 16 + 14 + 20; // + linha do "Pular por agora" (1.71)
  const cardH = Math.max(240, Math.min(cardW * (378 / 350), height - top - cabecalho - rodape - bottom - 8));

  const seguir = (tirou: boolean, pulou = false) => {
    track('boas_vindas_foto', {
      tirou, fluxo: 'pos_compra_v2',
      ...(pulou ? { pulou: true, motivo_pular: pularPor.current, erros_camera: erros.current } : {}),
    });
    router.push('/(onboarding)/pc-projecao' as any);
  };

  const falhou = (etapa: 'disparo' | 'montagem', e: unknown) => {
    erros.current += 1;
    const err = e instanceof Error ? e : new Error(String(e));
    console.warn('[pc-foto] falhou', etapa, err);
    registrarErroApp('pc-foto', err);
    track('pc_foto_erro', {
      etapa, nome: err.name, mensagem: String(err.message ?? '').slice(0, 200),
      pronta, tentativa: erros.current,
    });
    pularPor.current = 'erro';
    setMostrarPular(true);
  };

  const pular = () => {
    if (tirando.current) return;
    tirando.current = true;
    haptics.tap();
    seguir(false, true);
  };

  const disparar = async () => {
    if (tirando.current) return;
    if (cameraOk && !pronta) return; // o botão fica apagado até a câmera ficar pronta
    tirando.current = true;
    haptics.action();
    try {
      let uri: string | null = null;
      if (cameraOk) {
        const pic = cam.current?.takePictureAsync({ quality: 0.8 });
        uri = (pic ? (await comTempoMaximo(pic, FOTO_MAX_MS, 'takePictureAsync'))?.uri : null) ?? null;
      } else if (__DEV__ && simulador) {
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] as any, quality: 0.8 });
        uri = r.canceled ? null : r.assets?.[0]?.uri ?? null;
      }
      if (!uri) { seguir(false); return; }
      const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1080 } }], {
        compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true,
      });
      setFlash(true);
      setFoto(small.uri);
      haptics.success();
      if (small.base64) await registrarFotoPartida(small.base64);
      setTimeout(() => { setFlash(false); seguir(true); }, 700);
    } catch (e) {
      tirando.current = false;
      falhou('disparo', e);
    }
  };

  const disparoApagado = cameraOk && !pronta;

  const comOval = !!foto || cameraOk;

  return (
    <BvScreen fundo={<View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#FFFFFF' }} />}>
      <View style={{ flex: 1, paddingTop: top, paddingBottom: bottom, paddingHorizontal: 20, gap: 14 }}>
        <Text style={{ marginTop: 10, fontSize: 28, lineHeight: 32, fontWeight: '700', letterSpacing: -0.4, color: PC.ink }}>
          {t('Registre o seu antes')}
        </Text>
        <Text style={{ marginTop: -6, fontSize: 14, lineHeight: 20, color: PC.body }}>
          {t('Essa é a sua foto de ponto de partida. Daqui a 4 semanas, a gente compara.')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[t('Luz natural de frente'), t('Sem maquiagem')].map((dica) => (
            <View key={dica} style={{ backgroundColor: PC.blush, borderRadius: 12, paddingVertical: 5, paddingHorizontal: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: PC.ink }}>{dica}</Text>
            </View>
          ))}
        </View>

        <View style={{ width: cardW, height: cardH, borderRadius: 22, overflow: 'hidden', backgroundColor: '#EFE8E6' }}>
          {foto ? (
            <Image source={{ uri: foto }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" />
          ) : cameraOk ? (
            <Sensivel style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
              <CameraView
                ref={cam}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
                facing="front"
                mirror
                onCameraReady={() => setPronta(true)}
                onMountError={(ev) => falhou('montagem', new Error(ev?.message ?? 'onMountError'))}
              />
            </Sensivel>
          ) : (
            <Image source={SELFIE} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} resizeMode="cover" />
          )}
          {comOval && (
            <Svg pointerEvents="none" width={cardW} height={cardH} style={{ position: 'absolute', top: 0, left: 0 }}>
              <Ellipse
                cx={cardW * OVAL.cx} cy={cardH * OVAL.cy} rx={cardW * OVAL.rx} ry={cardH * OVAL.ry}
                fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={2.5} strokeDasharray="8 6"
              />
            </Svg>
          )}
          {flash && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.55)' }} />}
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 14 }}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={disparar}
            disabled={disparoApagado}
            accessibilityRole="button"
            accessibilityLabel={t('Tirar foto')}
            accessibilityState={{ disabled: disparoApagado }}
            style={{ width: 70, height: 70, borderRadius: 35, borderWidth: 3, borderColor: PC.pink, alignItems: 'center', justifyContent: 'center', opacity: disparoApagado ? 0.4 : 1 }}
          >
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: PC.pink }} />
          </TouchableOpacity>
          <Text style={{ fontSize: 12, color: PC.sub }}>{t('Só você vê. Fica guardada no seu perfil.')}</Text>
          {mostrarPular && (
            <TouchableOpacity onPress={pular} accessibilityRole="button" hitSlop={10}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: PC.ink, textDecorationLine: 'underline' }}>
                {t('Pular por agora')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </BvScreen>
  );
}
