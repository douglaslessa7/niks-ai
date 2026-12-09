// ─────────────────────────────────────────────────────────────────────────────
// "Montamos isso para você porque…" na aba Rotina (item 10 da 1.68). Feito no app a
// partir do perfil (users) e do último scan (barreira), sem IA (decisão do Felipe,
// 09/dez/2026). Quais motivos e a ordem: lib/porqueRotina `motivosDaRotina`.
// Abre sozinho até ela tocar "Entendi" (guardado no aparelho, por conta); depois vira
// o link "Por que essa rotina?", que reabre.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, LayoutAnimation } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path } from 'react-native-svg';
import { supabase } from '../../lib/supabase';
import { useCachedQuery } from '../../lib/cache';
import { getUserId, useUserId } from '../../lib/currentUser';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { motivosDaRotina, type MotivoPorque } from '../../lib/porqueRotina';
import { CONCERN_REVEAL } from '../onboarding/answers';

const INK = '#121212';
const MUTED = '#8A8387';
const BODY = '#3D3A3C';
const PINK = '#FF5EA8';
const PINK_TEXT = '#E8468F';

const chaveVisto = (uid: string) => `niks_rotina_porque_visto_${uid}`;

// PROPOSTO (09/dez/2026), aguarda OK do Felipe.
const PELE: Record<string, string> = {
  Oleosa: t('Sua pele é oleosa: a limpeza e o hidratante foram pensados para ela.'),
  Seca: t('Sua pele é seca: a limpeza e o hidratante foram pensados para ela.'),
  Mista: t('Sua pele é mista: a limpeza e o hidratante foram pensados para ela.'),
  Normal: t('Sua pele é normal: a limpeza e o hidratante foram pensados para ela.'),
};

function textoDoMotivo(m: MotivoPorque): string {
  switch (m.tipo) {
    case 'gestacao':
      if (m.fase === 'gestacao') return t('Você está grávida: deixamos de fora os ativos não indicados na gravidez.');
      if (m.fase === 'tentante') return t('Você está tentando engravidar: deixamos de fora os ativos não indicados na gravidez.');
      if (m.fase === 'amamentando') return t('Você está amamentando: deixamos de fora os ativos não indicados nessa fase.');
      return t('Seu perfil não diz se você está grávida. Por segurança, deixamos de fora os ativos não indicados na gravidez.');
    case 'isotretinoina': return t('Você toma isotretinoína: escolhemos uma rotina mais suave.');
    case 'reacao': return t('Levamos em conta a reação que você contou no seu perfil.');
    case 'sensivel': return t('Sua pele é sensível: escolhemos produtos mais suaves.');
    case 'barreira': return t('Sua análise mostrou a barreira da pele fragilizada: a rotina ajuda a fortalecê-la.');
    case 'pele': return PELE[m.valor] ?? '';
    case 'queixa': return CONCERN_REVEAL[m.valor] ? `${t(m.valor)}: ${CONCERN_REVEAL[m.valor]}` : '';
    case 'alternado': return t('Os ativos mais fortes ficam em dias alternados, para a pele se acostumar.');
  }
}

export default function PorqueRotina({ temAlternado }: { temAlternado: boolean }) {
  const userId = useUserId();
  const buscar = useCallback(async () => {
    const uid = await getUserId();
    if (!uid) return null;
    const [u, sc] = await Promise.all([
      supabase.from('users').select('tipo_pele, concerns, pregnancy_status, isotretinoina, allergy_type').eq('id', uid).maybeSingle(),
      supabase.from('skin_scans').select('full_result').eq('user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (u.error) throw u.error;
    const fr = sc.data?.full_result as { barrier_status?: unknown } | null | undefined;
    return {
      tipoPele: (u.data?.tipo_pele as string | null) ?? null,
      concerns: Array.isArray(u.data?.concerns) ? (u.data!.concerns as string[]) : null,
      pregnancy_status: (u.data?.pregnancy_status as string | null) ?? null,
      isotretinoina: typeof u.data?.isotretinoina === 'boolean' ? u.data.isotretinoina : null,
      allergy_type: (u.data?.allergy_type as string | null) ?? null,
      barreira: typeof fr?.barrier_status === 'string' ? fr.barrier_status : null,
    };
  }, []);
  const { data: perfil } = useCachedQuery(userId ? `rotinaporque:${userId}` : null, buscar, { enabled: Boolean(userId) });

  // null = ainda lendo do aparelho (não pisca aberto e fecha).
  const [aberto, setAberto] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) return;
    let vivo = true;
    AsyncStorage.getItem(chaveVisto(userId)).then((v) => { if (vivo) setAberto(!v); }).catch(() => { if (vivo) setAberto(false); });
    return () => { vivo = false; };
  }, [userId]);

  if (!perfil || aberto == null) return null;
  const motivos = motivosDaRotina({ ...perfil, temAlternado }).map(textoDoMotivo).filter(Boolean);
  if (!motivos.length) return null;

  const animar = () => LayoutAnimation.configureNext(LayoutAnimation.create(220, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
  const entendi = () => {
    haptics.tap();
    animar();
    setAberto(false);
    trackFora('rotina_porque', { acao: 'entendi', motivos: motivos.length });
    if (userId) void AsyncStorage.setItem(chaveVisto(userId), '1').catch(() => {});
  };
  const reabrir = () => {
    haptics.tap();
    animar();
    setAberto(true);
    trackFora('rotina_porque', { acao: 'reabriu', motivos: motivos.length });
  };

  if (!aberto) {
    return (
      <TouchableOpacity activeOpacity={0.6} onPress={reabrir} className="mt-5 self-center h-[36px] flex-row items-center" style={{ gap: 4 }} accessibilityRole="button">
        {/* PROPOSTO (09/dez/2026). */}
        <Text className="text-[15px] font-medium" style={{ color: PINK_TEXT, letterSpacing: -0.3 }}>{t('Por que essa rotina?')}</Text>
        <Svg width={13} height={13} viewBox="0 0 24 24">
          <Path d="M9 6l6 6-6 6" fill="none" stroke={PINK_TEXT} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </TouchableOpacity>
    );
  }

  return (
    <View
      className="mx-[18px] mt-6 rounded-[13px] bg-white p-4"
      style={{ shadowColor: '#783C48', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 9 }}
    >
      {/* PROPOSTO (09/dez/2026), aguarda OK do Felipe. */}
      <Text className="text-[17px] font-semibold" style={{ color: INK, letterSpacing: -0.4 }}>{t('Montamos isso para você porque…')}</Text>
      <View className="mt-3" style={{ gap: 10 }}>
        {motivos.map((m, i) => (
          <View key={i} className="flex-row items-start" style={{ gap: 9 }}>
            <View className="mt-[7px] w-[6px] h-[6px] rounded-full" style={{ backgroundColor: PINK }} />
            <Text className="flex-1 text-[15px]" style={{ color: BODY, lineHeight: 21, letterSpacing: -0.25 }}>{m}</Text>
          </View>
        ))}
      </View>
      <Text className="mt-3 text-[13px]" style={{ color: MUTED, lineHeight: 18 }}>{t('Mudou algo? Ajuste no seu perfil.')}</Text>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={entendi}
        className="mt-3 self-start h-[36px] px-5 rounded-full items-center justify-center"
        style={{ backgroundColor: '#FFE8F2' }}
        accessibilityRole="button"
      >
        <Text className="text-[15px] font-semibold" style={{ color: PINK_TEXT }}>{t('Entendi')}</Text>
      </TouchableOpacity>
    </View>
  );
}
