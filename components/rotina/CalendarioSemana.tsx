// ─────────────────────────────────────────────────────────────────────────────
// "Sua semana" na aba Rotina (item 9 da 1.68): calendário seg–dom dos ativos que não
// são todo dia. Uma linha por passo alternado (manhã antes da noite), uma bolinha por
// dia; a coluna de hoje fica destacada. Some quando todos os passos são diários.
// Dados: lib/rotinaSemana `linhasDaSemana`.
// ─────────────────────────────────────────────────────────────────────────────
import { View, Text } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { SEMANA, type LinhaSemana } from '../../lib/rotinaSemana';
import { diaCurto } from '../../lib/frequencia';
import { t } from '../../lib/i18n';

const INK = '#121212';
const MUTED = '#8A8387';
const PINK = '#FF5EA8';
const PINK_DEEP = '#C0206A';

function IconePeriodo({ periodo }: { periodo: 'am' | 'pm' }) {
  return (
    <Svg width={12} height={12} viewBox="0 0 24 24">
      {periodo === 'am' ? (
        <>
          <Circle cx={12} cy={12} r={4} fill="none" stroke={MUTED} strokeWidth={2.2} />
          <Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" fill="none" stroke={MUTED} strokeWidth={2.2} strokeLinecap="round" />
        </>
      ) : (
        <Path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" fill="none" stroke={MUTED} strokeWidth={2.2} strokeLinejoin="round" />
      )}
    </Svg>
  );
}

export default function CalendarioSemana({ linhas, hojeDia }: { linhas: LinhaSemana[]; hojeDia: string }) {
  if (!linhas.length) return null;
  const iHoje = SEMANA.indexOf(hojeDia as (typeof SEMANA)[number]);
  return (
    <View className="mx-[18px] mt-[30px]">
      {/* PROPOSTO (09/dez/2026), aguarda OK do Felipe. */}
      <Text className="text-[20px] font-semibold" style={{ color: INK, letterSpacing: -0.5, lineHeight: 24 }}>{t('Sua semana')}</Text>
      <Text className="mt-[3px] text-[15px]" style={{ color: MUTED, letterSpacing: -0.2 }}>{t('Os ativos que não são todo dia.')}</Text>

      <View
        className="mt-3 rounded-[13px] bg-white px-3 pt-3 pb-1"
        style={{ shadowColor: '#783C48', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 1 }}
      >
        {/* Cabeçalho: Seg … Dom, hoje em rosa. */}
        <View className="flex-row items-center pb-2">
          <View className="flex-1" />
          {SEMANA.map((d, i) => (
            <View key={d} className="w-[30px] items-center">
              <Text
                className="text-[12px]"
                style={{ fontWeight: i === iHoje ? '700' : '500', color: i === iHoje ? PINK_DEEP : MUTED }}
              >
                {diaCurto(d)}
              </Text>
            </View>
          ))}
        </View>

        {linhas.map((l) => (
          <View
            key={l.id}
            className="flex-row items-center py-2.5"
            style={{ borderTopWidth: 1, borderTopColor: '#F3EDF0' }}
            accessible
            accessibilityLabel={`${l.nome}: ${SEMANA.filter((_, i) => l.dias[i]).map(diaCurto).join(', ')}`}
          >
            <View className="flex-1 flex-row items-center pr-2" style={{ gap: 5, minWidth: 0 }}>
              <IconePeriodo periodo={l.periodo} />
              <Text className="flex-shrink text-[14px] font-medium" style={{ color: INK, letterSpacing: -0.2 }} numberOfLines={2}>
                {l.nome}
              </Text>
            </View>
            {l.dias.map((vale, i) => (
              <View key={i} className="w-[30px] items-center">
                <View
                  className="w-[18px] h-[18px] rounded-full"
                  style={vale
                    ? { backgroundColor: PINK, opacity: i === iHoje ? 1 : 0.8 }
                    : { borderWidth: 1.5, borderColor: i === iHoje ? '#F4A6C6' : '#EFE3E8' }}
                />
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
