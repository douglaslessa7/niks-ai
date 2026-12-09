// ─────────────────────────────────────────────────────────────────────────────
// "Seu dia" na aba Rotina (item 9 da 1.68): manhã e noite juntas numa tela, na ordem
// numerada do dia. Só os passos que valem hoje ganham número (lib/rotinaSemana
// `numerarDoDia`, a mesma conta do contador "k/n"); o de outro dia aparece apagado,
// com "Hoje não". Tocar num período leva a lista de cima para ele.
// ─────────────────────────────────────────────────────────────────────────────
import { View, Text, TouchableOpacity } from 'react-native';
import type { MinhaRotina, PassoRotina } from '../../lib/minhaRotina';
import { nomeDoPasso } from '../../lib/minhaRotina';
import { numerarDoDia, valeNoDia } from '../../lib/rotinaSemana';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';

const INK = '#121212';
const MUTED = '#8A8387';
const PINK = '#FF5EA8';
const PINK_TEXT = '#E8468F';

function Bloco({ titulo, passos, hojeDia, ativo, onPress }: {
  titulo: string; passos: PassoRotina[]; hojeDia: string; ativo: boolean; onPress: () => void;
}) {
  const numeros = numerarDoDia(passos.map((p) => valeNoDia(p, hojeDia)));
  const total = numeros.filter((n) => n != null).length;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
      className="flex-1 rounded-[13px] bg-white p-3"
      style={[
        { minWidth: 0, shadowColor: '#783C48', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 1 },
        ativo && { borderWidth: 1.5, borderColor: '#F4A6C6' },
      ]}
    >
      <View className="flex-row items-baseline justify-between">
        <Text className="text-[15px] font-semibold" style={{ color: INK, letterSpacing: -0.3 }}>{titulo}</Text>
        <Text className="text-[13px]" style={{ color: MUTED }}>
          {total === 1 ? t('{{n}} passo', { n: total }) : t('{{n}} passos', { n: total })}
        </Text>
      </View>
      <View className="mt-2" style={{ gap: 7 }}>
        {passos.map((p, i) => {
          const num = numeros[i];
          return (
            <View key={p.id} className="flex-row items-start" style={{ gap: 7, opacity: num == null ? 0.5 : 1 }}>
              <View
                className="w-[18px] h-[18px] rounded-full items-center justify-center"
                style={num == null ? { borderWidth: 1, borderColor: '#E3D6DC' } : { backgroundColor: '#FFE8F2' }}
              >
                <Text className="text-[11px] font-bold" style={{ color: num == null ? MUTED : PINK_TEXT }}>{num ?? '–'}</Text>
              </View>
              <View className="flex-1" style={{ minWidth: 0 }}>
                <Text className="text-[13px] font-medium" style={{ color: INK, letterSpacing: -0.1, lineHeight: 17 }} numberOfLines={2}>
                  {nomeDoPasso(p)}
                </Text>
                {num == null && <Text className="text-[11px]" style={{ color: MUTED }}>{t('Hoje não')}</Text>}
              </View>
            </View>
          );
        })}
        {!passos.length && <Text className="text-[13px]" style={{ color: MUTED }}>{t('Sem passos')}</Text>}
      </View>
    </TouchableOpacity>
  );
}

export default function ResumoManhaNoite({ rotina, hojeDia, periodo, onEscolher }: {
  rotina: MinhaRotina; hojeDia: string; periodo: 'am' | 'pm'; onEscolher: (p: 'am' | 'pm') => void;
}) {
  if (!rotina.am.length && !rotina.pm.length) return null;
  const escolher = (p: 'am' | 'pm') => { haptics.select(); onEscolher(p); };
  return (
    <View className="mx-[18px] mt-[30px]">
      {/* PROPOSTO (09/dez/2026), aguarda OK do Felipe. */}
      <Text className="text-[20px] font-semibold" style={{ color: INK, letterSpacing: -0.5, lineHeight: 24 }}>{t('Seu dia')}</Text>
      <Text className="mt-[3px] text-[15px]" style={{ color: MUTED, letterSpacing: -0.2 }}>{t('Manhã e noite, na ordem de hoje.')}</Text>
      <View className="mt-3 flex-row" style={{ gap: 9 }}>
        <Bloco titulo={t('Manhã')} passos={rotina.am} hojeDia={hojeDia} ativo={periodo === 'am'} onPress={() => escolher('am')} />
        <Bloco titulo={t('Noite')} passos={rotina.pm} hojeDia={hojeDia} ativo={periodo === 'pm'} onPress={() => escolher('pm')} />
      </View>
      <View className="mt-2 flex-row items-center justify-center" style={{ gap: 5 }}>
        <View className="w-[6px] h-[6px] rounded-full" style={{ backgroundColor: PINK }} />
        <Text className="text-[12px]" style={{ color: MUTED }}>{t('Toque para ver os detalhes de cada período.')}</Text>
      </View>
    </View>
  );
}
