import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { t } from '../lib/i18n';
import { useAppStore } from '../store/onboarding';
import { trackFora } from '../lib/mixpanel/MixpanelProvider';

/**
 * Inicia o scan de rosto direto, sem passar pelo bottom sheet de escolha de tipo
 * (o ScanModal saiu do fluxo: a home vai direto pro rosto e o scan de produto
 * ficou só na tela de recomendação).
 *
 * O consentimento de IA NÃO é pedido aqui — ele vive na própria tela de câmera,
 * em hooks/useScanConsentGate.
 */
export function useFaceScan() {
  const router = useRouter();
  const setScanSource = useAppStore((s) => s.setScanSource);
  const scanTutorialSeen = useAppStore((s) => s.scanTutorialSeen);

  const startFaceScan = (origem?: string) => {
    trackFora('scan_started', { contexto: 'app', origem: origem ?? null, tutorial: !scanTutorialSeen });
    setScanSource('app');
    // O tutorial de preparação (scan-prep-app) é mostrado UMA vez só na vida.
    // Depois de visto (flag persistido no store), o botão vai direto para a câmera.
    if (scanTutorialSeen) {
      // Nova análise (item 6 da build 1.68): o tutorial já foi visto, então antes da câmera
      // um lembrete curto do que mais muda o resultado. Texto PROPOSTO, aguarda OK.
      Alert.alert(
        t('Antes da sua nova análise'),
        t('Para comparar com a anterior: rosto limpo e sem maquiagem, luz natural de frente, sem óculos e com o cabelo preso.'),
        [
          { text: t('Cancelar'), style: 'cancel', onPress: () => trackFora('scan_aviso_cancelado', { origem: origem ?? null }) },
          // Câmera do giro em modo app: 3 fotos (frente + os dois lados). A `camera-multi`
          // (6 fotos com expressões) saiu do fluxo em out/2026.
          { text: t('Estou pronta'), onPress: () => router.push('/(scan)/camera?modo=app' as any) },
        ],
      );
    } else {
      router.push('/(scan)/scan-prep-app' as any);
    }
  };

  return { startFaceScan };
}
