import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { lerFaltam } from '../../lib/perfilSeguranca';
import { limparRespostasPerguntadas } from '../../lib/completarPerfil';
import { ObScreen, ObTitle, ObPillButton, ObLogoHalo, useObFrame, useOnMount } from '../../components/onboarding/kit';

// Abertura do "Completar perfil" (14/dez/2026): mesmo esqueleto da tela rosa da conta sem
// onboarding (`(onboarding)/conta-sem-onboarding`), com o título aprovado e o botão. Sem voltar.
// `?faltam=gravidez,queixas,…` vem do portão (`lib/completarPerfil.ts`).
export default function CompletarPerfilAbertura() {
  const router = useRouter();
  const { track } = useMixpanel();
  const { y, buttonBottom } = useObFrame();
  const { faltam: param, demo } = useLocalSearchParams<{ faltam?: string; demo?: string }>();
  const faltam = lerFaltam(param);
  // Só desenvolvimento (Metro): `?demo=1` mostra o fluxo sem gravar nada na conta.
  const extra = __DEV__ && demo === '1' ? { demo: '1' } : {};

  useOnMount(() => track('completar_perfil_visto', { perguntas: faltam.length, lista: faltam.join(',') }));

  const comecar = () => {
    haptics.action();
    limparRespostasPerguntadas(faltam);
    router.push({ pathname: '/(completar)/completar-pergunta', params: { q: faltam[0], faltam: faltam.join(','), ...extra } } as any);
  };

  return (
    <ObScreen>
      <ObLogoHalo top={96} />
      <View style={{ position: 'absolute', left: 13, right: 13, top: y(436) }}>
        <ObTitle>{t('Falta só um pouco pra sua rotina ficar certa pra você')}</ObTitle>
      </View>
      <ObPillButton onPress={comecar} bottom={buttonBottom} />
    </ObScreen>
  );
}
