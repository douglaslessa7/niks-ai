// "Estamos confirmando seu pagamento" / "Ainda não recebemos a confirmação da Apple" (correção
// 2b). Um componente só para o paywall do onboarding e o cadeado da convidada: a regra e o laço
// moram em lib/esperaCompra.ts. Só desenha o conteúdo; quem usa decide o fundo e o container.
import { ActivityIndicator, Platform, Text, TouchableOpacity } from 'react-native';
import { t } from '../../lib/i18n';
import { OB, ObPillButton } from '../onboarding/kit';
import type { Confirmando } from '../../lib/esperaCompra';

export default function ConfirmandoPagamento({ estado, onRestaurar, secundario, terciario }: {
  estado: Exclude<Confirmando, null>;
  onRestaurar: () => void;
  /** Ação de baixo na tela "falhou" (ex.: "Voltar aos planos", "Tentar de novo"). */
  secundario: { label: string; onPress: () => void };
  /** Saída discreta opcional na tela "falhou" (ex.: "Agora não" no cadeado). */
  terciario?: { label: string; onPress: () => void };
}) {
  if (estado === 'esperando') {
    return (
      <>
        <ActivityIndicator color={OB.pink} />
        <Text style={{ marginTop: 24, fontSize: 20, lineHeight: 26, fontWeight: '700', color: OB.ink, textAlign: 'center' }}>
          {t('Estamos confirmando seu pagamento')}
        </Text>
        <Text style={{ marginTop: 8, fontSize: 16, lineHeight: 22, color: OB.sub, textAlign: 'center' }}>
          {t('Isso costuma levar alguns segundos.')}
        </Text>
      </>
    );
  }
  return (
    <>
      <Text style={{ fontSize: 20, lineHeight: 26, fontWeight: '700', color: OB.ink, textAlign: 'center' }}>
        {Platform.OS === 'android' ? t('Ainda não recebemos a confirmação do Google Play') : t('Ainda não recebemos a confirmação da Apple')}
      </Text>
      <Text style={{ marginTop: 8, marginBottom: 28, fontSize: 16, lineHeight: 22, color: OB.sub, textAlign: 'center' }}>
        {t('Se o valor já foi cobrado, toque em "Restaurar compra". Você não paga de novo.')}
      </Text>
      <ObPillButton label={t('Restaurar compra')} onPress={onRestaurar} />
      <TouchableOpacity onPress={secundario.onPress} activeOpacity={0.7} style={{ marginTop: 18, paddingVertical: 8, paddingHorizontal: 16 }}>
        <Text style={{ fontSize: 16, lineHeight: 22, fontWeight: '600', color: OB.sub, textAlign: 'center' }}>{secundario.label}</Text>
      </TouchableOpacity>
      {terciario && (
        <TouchableOpacity onPress={terciario.onPress} activeOpacity={0.7} style={{ marginTop: 4, paddingVertical: 8, paddingHorizontal: 16 }}>
          <Text style={{ fontSize: 14, lineHeight: 20, color: OB.sub, textAlign: 'center' }}>{terciario.label}</Text>
        </TouchableOpacity>
      )}
    </>
  );
}
