// Android: folha de opções no lugar da `ActionSheetIOS` do iPhone. Usada para escolher a
// integrante (Denunciar, Bloquear, Remover) na tela do grupo e, sem título, para as opções do
// chat (câmera ou galeria) e do Perfil (foto ou nome), com as mesmas opções do iPhone.
// No iPhone a mesma escolha é a `ActionSheetIOS` de `app/(app)/grupo.tsx`, que não existe no
// Android. O `Alert` do Android não serve: mostra no máximo 3 botões e o grupo pode ter mais
// integrantes. Mesmas opções do iPhone e "Cancelar" separado. `titulo` vazio = sem título.
// O arquivo `EscolherIntegrante.tsx` (iPhone) não desenha nada.
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';

const INK = '#121212';

export type Escolha<T extends { nome: string }> = {
  titulo: string;
  lista: T[];
  fn: (m: T) => void;
};

export default function EscolherIntegrante<T extends { nome: string }>({
  escolha,
  onFechar,
}: {
  escolha: Escolha<T> | null;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={!!escolha}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onFechar}
    >
      <Pressable style={styles.veu} onPress={() => { haptics.tap(); onFechar(); }} accessibilityLabel={t('Fechar')} />
      {escolha && (
        <View style={[styles.folha, { paddingBottom: 24 + insets.bottom }]}>
          <View style={styles.alca} />
          {escolha.titulo ? <Text style={styles.titulo}>{escolha.titulo}</Text> : null}
          <ScrollView style={[styles.card, !escolha.titulo && styles.cardSemTitulo]} bounces={false}>
            {escolha.lista.map((m, i) => (
              <TouchableOpacity
                key={`${i}-${m.nome}`}
                activeOpacity={0.7}
                onPress={() => {
                  haptics.tap();
                  onFechar();
                  escolha.fn(m);
                }}
                style={[styles.item, i < escolha.lista.length - 1 && styles.itemLinha]}
              >
                <Text style={styles.itemT} numberOfLines={1}>{m.nome}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity activeOpacity={0.7} onPress={() => { haptics.tap(); onFechar(); }} style={styles.cancelar}>
            <Text style={styles.cancelarT}>{t('Cancelar')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  veu: { flex: 1, backgroundColor: 'rgba(18,18,18,0.34)' },
  folha: {
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '75%', paddingTop: 8, paddingHorizontal: 16,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#F6F1F4',
  },
  alca: { width: 36, height: 5, borderRadius: 100, backgroundColor: '#DCD3D8', alignSelf: 'center' },
  titulo: { marginTop: 14, fontSize: 15, fontWeight: '600', color: '#818181', textAlign: 'center' },
  card: { marginTop: 12, borderRadius: 16, backgroundColor: '#fff', flexGrow: 0 },
  cardSemTitulo: { marginTop: 16 },
  item: { height: 56, paddingHorizontal: 16, justifyContent: 'center' },
  itemLinha: { borderBottomWidth: 1, borderBottomColor: 'rgba(18,18,18,0.07)' },
  itemT: { fontSize: 17, lineHeight: 22, color: INK },
  cancelar: { marginTop: 12, height: 50, borderRadius: 100, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  cancelarT: { fontSize: 17, fontWeight: '600', color: INK },
});
