import { Stack, useRouter } from 'expo-router';
import { t } from '../../lib/i18n';
import { ObChoiceScreen } from '../../components/onboarding/kit';
import { useTelaPosCompra } from '../../components/boasVindas/kit';
import { useAppStore } from '../../store/onboarding';
import { escolherSemProdutos } from '../../lib/posCompraV2';
import { ehModoRotina, escolherModoRotina, type ModoRotina } from '../../lib/modoRotina';

// Pós-compra · "Como você quer que a NIKS monte sua rotina?" (14/dez/2026). Logo depois do
// pagamento, entre o "Parabéns" (pc-boas-vindas) e o "Vamos ver o que você já tem"
// (pc-criar-rotina). O layout é o das perguntas do onboarding (`ObChoiceScreen`, como em
// `(scan)/pergunta.tsx`), com a etiqueta "ÚLTIMO AJUSTE" acima do título. A frase de cada opção
// só aparece ao tocar nela (`reveal`: o cartão cresce com a frase, como no onboarding).
//   · "Com o que eu já tenho" / "Meus produtos + melhorias" → pc-criar-rotina (scan dos produtos).
//   · "Do zero" → pula o scan: o mesmo caminho do "Não tenho produtos agora" (pc-gerando).
// A escolha vai para `users.modo_rotina` (`lib/modoRotina.ts`).
export default function PcModoRotina() {
  const router = useRouter();
  useTelaPosCompra();
  const atual = useAppStore((s) => s.onboarding.modo_rotina);

  const continuar = (v: ModoRotina) => {
    escolherModoRotina(v, 'escolha');
    if (v === 'zero') {
      escolherSemProdutos();
      router.push('/(onboarding)/pc-gerando' as any);
    } else {
      router.push('/(onboarding)/pc-criar-rotina' as any);
    }
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ObChoiceScreen<ModoRotina>
        etiqueta={t('ÚLTIMO AJUSTE')}
        title={t('Como você quer que a NIKS monte sua rotina?')}
        options={[
          { value: 'casa', label: t('Com o que eu já tenho'), reveal: t('A NIKS monta sua rotina com os produtos da sua casa. Só sugere algo novo se faltar um passo.') },
          { value: 'misto', label: t('Meus produtos + melhorias'), reveal: t('Uso o que tenho, e a NIKS troca o que não combinar com a minha pele por opções melhores.') },
          { value: 'zero', label: t('Do zero'), reveal: t('Não tenho produtos ou quero recomeçar. A NIKS escolhe tudo pensando na minha pele.') },
        ]}
        initial={ehModoRotina(atual) ? atual : null}
        centerOptions
        onSelect={() => {}}
        onContinue={continuar}
      />
    </>
  );
}
