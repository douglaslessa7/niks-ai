// Tag do status do produto no passo da Rotina ("Quero comprar", "Acabou") — 16/nov/2026,
// pedido do produto: o status deixou de ir colado no nome ("Quero comprar · La Roche-Posay ·
// …"). Mesma cor e ponto da pílula de status da estante (`ProdutoEstanteOverlay`), em tamanho
// de selo. "Tenho em casa" (ou sem status, cache antigo) não mostra nada.
// 10/dez/2026: produto do CATÁLOGO no passo que ela ainda não tem ("quero comprar") é uma
// sugestão — mesma cor do "Quero comprar", com o texto "Sugestão · você ainda não tem". Vale
// tanto para o produto ligado direto ao catálogo (`origem: 'catalogo'`) quanto para o item da
// estante que veio do catálogo (`catalogoId`): é assim que o motor grava as sugestões dele.
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { STATUS_COLECAO, type ColecaoStatus } from '../../lib/colecao';
import type { OrigemProduto } from '../../lib/minhaRotina';
import { t } from '../../lib/i18n';

export function TagStatusProduto({ status, origem, catalogoId, style }: {
  status?: ColecaoStatus | null; origem?: OrigemProduto | null; catalogoId?: string | null; style?: StyleProp<ViewStyle>;
}) {
  if (!status || status === 'tenho') return null;
  const info = STATUS_COLECAO[status];
  const sugestao = status === 'quero_comprar' && (origem === 'catalogo' || !!catalogoId);
  const rotulo = sugestao ? t('Sugestão · você ainda não tem') : t(info.rotulo);
  return (
    <View style={[s.tag, { backgroundColor: info.fundo }, style]} accessibilityLabel={rotulo}>
      <View style={[s.ponto, { backgroundColor: info.cor }]} />
      <Text style={[s.txt, { color: info.cor }]}>{rotulo}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10,
  },
  ponto: { width: 6, height: 6, borderRadius: 3 },
  txt: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: -0.1 },
});
