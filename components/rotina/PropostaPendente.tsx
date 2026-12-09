// ─────────────────────────────────────────────────────────────────────────────
// Cartão "a nova rotina está esperando" na aba Rotina (gravador único, 09/dez/2026).
// O lote vira PROPOSTA quando a rotina dela mudou depois da base dele; ela decide no
// resultado do lote ("Usar a nova rotina" / "Manter a atual"). Se fechou no X ou
// dispensou o aviso do topo, a proposta continua guardada e volta por aqui, por até
// 7 dias, enquanto for o lote mais recente (`propostaPendente`).
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCachedQuery } from '../../lib/cache';
import { getUserId, useUserId } from '../../lib/currentUser';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { propostaPendente } from '../../lib/rotinaLotes';

export default function PropostaPendente() {
  const router = useRouter();
  const userId = useUserId();
  const buscar = useCallback(async () => {
    const uid = await getUserId();
    return uid ? propostaPendente(uid) : null;
  }, []);
  const { data: lote, refresh } = useCachedQuery(
    userId ? `propostapendente:${userId}` : null,
    buscar,
    { enabled: Boolean(userId), staleMs: 0 },
  );
  // Voltou do resultado (decidiu ou não): relê.
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  if (!lote) return null;
  const abrir = () => {
    haptics.tap();
    trackFora('rotina_proposta_retomada', { lote_id: lote.id });
    router.push({ pathname: '/(scan)/lote-resultado', params: { id: lote.id } } as any);
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={abrir}
      className="mt-4 mx-1 rounded-[20px] bg-white px-4 py-3.5 flex-row items-center"
      style={{ gap: 12, shadowColor: '#781E46', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 12 }}
      accessibilityRole="button"
    >
      <View className="flex-1" style={{ gap: 2 }}>
        {/* PROPOSTO (09/dez/2026), aguarda OK do Felipe. */}
        <Text className="text-[16px] font-semibold text-[#121212]" style={{ letterSpacing: -0.3 }}>
          {t('Sua nova rotina está esperando')}
        </Text>
        <Text className="text-[14px] text-[#6E6468]" style={{ letterSpacing: -0.2 }}>
          {t('Veja e escolha se quer usar.')}
        </Text>
      </View>
      <View className="h-[34px] px-4 rounded-full bg-[#FF5EA8] items-center justify-center">
        <Text className="text-[15px] font-semibold text-white">{t('Ver')}</Text>
      </View>
    </TouchableOpacity>
  );
}
