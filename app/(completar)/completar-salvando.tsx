import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { t } from '../../lib/i18n';
import { haptics } from '../../lib/haptics';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { camposDasRespostas, lerFaltam } from '../../lib/perfilSeguranca';
import { useAppStore } from '../../store/onboarding';
import { contaPagaVazia, salvarPerfilCompletado } from '../../lib/completarPerfil';
import { useFaceScan } from '../../hooks/useFaceScan';
import { prepararPropostaDeRotina, reaplicarTrava } from '../../lib/propostaRotina';
import { OB, ObScreen, ObTitle, ObSubtitle, ObPillButton, useObFrame } from '../../components/onboarding/kit';

// Fim do "Completar perfil" (14/dez/2026): grava as respostas e confere (`lib/completarPerfil.ts`).
// Gravou → reaplica a trava na conta (migration 20261231320000) → prepara a rotina nova como
// proposta em segundo plano (`lib/propostaRotina.ts`) → Home (o portão relê e libera). 1.71: conta sem scan do rosto e sem rotina nenhuma (compra
// e onboarding ficaram em outro aparelho) → Home e o scan do rosto abre, como no `compra_sem_scan`;
// o primeiro scan in-app gera a rotina. Falhou → erro com "Tentar de novo": sem a gravidez na
// conta ela não segue (é a regra do portão), e a resposta continua no aparelho.
export default function CompletarPerfilSalvando() {
  const router = useRouter();
  const { track } = useMixpanel();
  const { y, buttonBottom } = useObFrame();
  const { faltam: param, demo } = useLocalSearchParams<{ faltam?: string; demo?: string }>();
  const [falhou, setFalhou] = useState(false);
  const { startFaceScan } = useFaceScan();

  const salvar = useCallback(async () => {
    setFalhou(false);
    const faltam = lerFaltam(param);
    // Só desenvolvimento (Metro): demonstração, nada é gravado; o aparelho esquece as respostas.
    if (__DEV__ && demo === '1') {
      console.log('[completarPerfil] DEMO — respostas (não gravadas):', JSON.stringify(camposDasRespostas(useAppStore.getState().onboarding, faltam)));
      useAppStore.setState({ respostasPendentesEm: null });
      router.replace('/(app)/home');
      return;
    }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) { router.replace('/' as any); return; }
      await salvarPerfilCompletado(session.user.id, faltam);
      track('completar_perfil_concluido', { perguntas: faltam.length, lista: faltam.join(',') });
      // Segurança antes de tudo: o que já estava gravado passa pela trava com o perfil novo.
      await reaplicarTrava();
      // Conta vazia: sem scan não há proposta; vai ao scan do rosto, que cria a rotina.
      if (await contaPagaVazia(session.user.id)) {
        track('completar_perfil_sem_scan', {});
        router.replace('/(app)/home');
        setTimeout(() => startFaceScan('completar_perfil_sem_scan'), 600);
        return;
      }
      // A rotina nova como proposta, em segundo plano (o cartão aparece na Home quando ficar pronta).
      void prepararPropostaDeRotina(session.user.id);
      router.replace('/(app)/home');
    } catch (e) {
      console.warn('[completarPerfil] gravação falhou:', e);
      track('completar_perfil_erro', { erro: String((e as Error)?.message ?? e).slice(0, 120) });
      setFalhou(true);
    }
  }, [param, demo]);

  useEffect(() => { void salvar(); }, []);

  if (!falhou) {
    return (
      <ObScreen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={OB.pink} />
        </View>
      </ObScreen>
    );
  }
  return (
    <ObScreen>
      <View style={{ position: 'absolute', left: 13, right: 13, top: y(360) }}>
        <ObTitle>{t('Não conseguimos salvar agora')}</ObTitle>
        <ObSubtitle style={{ marginTop: 12 }}>{t('Confira a internet e tente de novo.')}</ObSubtitle>
      </View>
      <ObPillButton label={t('Tentar de novo')} onPress={() => { haptics.action(); void salvar(); }} bottom={buttonBottom} />
    </ObScreen>
  );
}
