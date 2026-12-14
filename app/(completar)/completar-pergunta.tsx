import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { useOnMount } from '../../components/onboarding/kit';
import { type PassoCompletar, lerFaltam, proximoPasso } from '../../lib/perfilSeguranca';
import { AlergiaQual, PerguntaEscolhaTela } from '../(scan)/pergunta';
import { TipoPeleTela } from '../(onboarding)/skin-type';
import { QueixasTela } from '../(onboarding)/concerns';
import { IdadeTela } from '../(onboarding)/birthday';

// Uma pergunta do "Completar perfil" (14/dez/2026): as MESMAS telas do onboarding (textos e
// traduções de hoje), só com outro "Continuar". `?q=<passo>&faltam=<lista>`; ordem e regra em
// `lib/perfilSeguranca.ts`. A resposta fica no store; tudo é gravado junto no fim (`completar-salvando`).
const PASSOS: PassoCompletar[] = ['gravidez', 'tipoPele', 'queixas', 'idade', 'alergia', 'alergiaQual', 'isotretinoina'];

export default function CompletarPerfilPergunta() {
  const router = useRouter();
  const { track } = useMixpanel();
  const { q: qParam, faltam: param, demo } = useLocalSearchParams<{ q?: string; faltam?: string; demo?: string }>();
  const extra = __DEV__ && demo === '1' ? { demo: '1' } : {};
  const faltam = lerFaltam(param);
  const q: PassoCompletar = PASSOS.includes(qParam as PassoCompletar) ? (qParam as PassoCompletar) : faltam[0];

  useOnMount(() => track('completar_perfil_pergunta', { pergunta: q }));

  const seguir = (resposta?: string) => {
    const prox = proximoPasso(faltam, q, resposta);
    if (prox === 'fim') router.replace({ pathname: '/(completar)/completar-salvando', params: { faltam: faltam.join(','), ...extra } } as any);
    else router.push({ pathname: '/(completar)/completar-pergunta', params: { q: prox, faltam: faltam.join(','), ...extra } } as any);
  };
  const voltar = () => router.back();

  if (q === 'tipoPele') return <TipoPeleTela onContinue={() => seguir()} onBack={voltar} />;
  if (q === 'queixas') return <QueixasTela onContinue={() => seguir()} onBack={voltar} />;
  if (q === 'idade') return <IdadeTela onContinue={() => seguir()} onBack={voltar} />;
  if (q === 'alergiaQual') return <AlergiaQual onContinue={seguir} onBack={voltar} />;
  return <PerguntaEscolhaTela q={q} onContinue={seguir} onBack={voltar} />;
}
