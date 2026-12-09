// ─────────────────────────────────────────────────────────────────────────────
// "Montar minha rotina com o que eu tenho" (Estante) / "Refazer minha rotina" (Rotina) —
// item 2 da build 1.68. Antes a única entrada permanente era a 1ª opção de uma conversa
// nova do chat. Os dois usam o que já existe:
//   · "Usar o que já está na estante" → refazer pela estante (pedido S2, `lib/refazerRotina`),
//     que volta como PROPOSTA (tela `rotina-proposta`). Só para contas do gravador único
//     (pedido S1) e com `REFAZER_NO_SERVIDOR` ligado.
//   · "Fotografar mais produtos" → o lote de sempre (`abrirMontarRotina`, 1 por dia).
// Fora do gravador (ou sem o S2 no ar): vai direto ao lote (decisão do Felipe, 09/dez/2026).
// Textos PROPOSTO, aguardam OK.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';
import { Text, TouchableOpacity, ActivityIndicator, Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getUserId } from '../../lib/currentUser';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { useAppStore } from '../../store/onboarding';
import { abrirMontarRotina } from '../../lib/abrirMontarRotina';
import { loteDeHoje } from '../../lib/rotinaLotes';
import { REFAZER_NO_SERVIDOR, contaNoGravador, refazerRotina } from '../../lib/refazerRotina';

export default function MontarComOQueTenho({ onde }: { onde: 'rotina' | 'estante' }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const rotulo = onde === 'rotina' ? t('Refazer minha rotina') : t('Montar minha rotina com o que eu tenho');

  const fotografar = async () => {
    const uid = await getUserId().catch(() => null);
    const lote = uid ? await loteDeHoje(uid).catch(() => null) : null;
    abrirMontarRotina(router, lote, onde === 'rotina' ? 'botao_rotina' : 'botao_estante');
  };

  const pelaEstante = async () => {
    setOcupado(true);
    try {
      const res = await refazerRotina({
        modo: 'propor', motivo: onde === 'rotina' ? 'botao_rotina' : 'botao_estante', baseEm: new Date().toISOString(),
      });
      trackFora('rotina_refazer_estante', { onde, resultado: res.suportado ? (res.ok ? res.resultado.status : res.erro) : 'sem_suporte' });
      if (res.suportado && res.ok) {
        haptics.success();
        useAppStore.getState().setRotinaRefeita(res.resultado);
        router.push('/rotina-proposta' as any);
      } else if (res.suportado && !res.ok && res.erro === 'teto_do_dia') {
        Alert.alert(t('Você já montou uma rotina hoje'), t('Dá para montar uma por dia. Tente de novo amanhã.'));
      } else if (res.suportado && !res.ok && res.erro === 'rede') {
        haptics.error();
        Alert.alert(t('Não deu certo'), t('Tente de novo em instantes.'));
      } else {
        await fotografar(); // fora do gravador / sem rotina ideal / servidor antigo: o lote
      }
    } finally {
      setOcupado(false);
    }
  };

  const tocar = async () => {
    if (ocupado) return;
    haptics.tap();
    trackFora('rotina_montar_tocado', { onde });
    const comEstante = REFAZER_NO_SERVIDOR && await contaNoGravador();
    if (!comEstante) { await fotografar(); return; }
    Alert.alert(rotulo, t('Como você quer montar?'), [
      { text: t('Usar o que já está na estante'), onPress: () => { void pelaEstante(); } },
      { text: t('Fotografar mais produtos'), onPress: () => { void fotografar(); } },
      { text: t('Cancelar'), style: 'cancel' },
    ]);
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={tocar}
      disabled={ocupado}
      className="mt-4 h-[50px] rounded-full bg-white flex-row items-center justify-center"
      style={{ gap: 8, borderWidth: 1.5, borderColor: '#FF5EA8' }}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
    >
      {ocupado ? (
        <View className="flex-row items-center" style={{ gap: 8 }}>
          <ActivityIndicator color="#FF5EA8" />
          <Text className="text-[16px] font-semibold text-[#D63F86]">{t('Montando sua rotina…')}</Text>
        </View>
      ) : (
        <Text className="text-[16px] font-semibold text-[#D63F86]" style={{ letterSpacing: -0.3 }}>{rotulo}</Text>
      )}
    </TouchableOpacity>
  );
}
