// ─────────────────────────────────────────────────────────────────────────────
// "Não é esse" no resultado do scan (item 7 da build 1.68; pedido S4 ao servidor).
// Mostra as alternativas que a identificação devolveu, a busca por nome no catálogo e,
// se nada servir, marca + nome digitados. Escolher → nova análise com o produto corrigido
// (a tela de resultado cuida disso). Só aparece com `CORRIGIR_PRODUTO_NO_SERVIDOR`.
// Textos PROPOSTO, aguardam OK.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { buscarNoCatalogo, type ProdutoAlternativo } from '../../lib/correcaoProduto';

const PINK = '#FF5EA8';

function Linha({ p, onPress }: { p: ProdutoAlternativo; onPress: () => void }) {
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} className="bg-white rounded-[14px] px-4 py-3 mb-2" accessibilityRole="button">
      {!!p.marca && <Text className="text-[12px] font-semibold uppercase text-[#8A8387]">{p.marca}</Text>}
      <Text className="text-[16px] text-[#121212]">{p.nome}</Text>
    </TouchableOpacity>
  );
}

export default function CorrigirProdutoSheet({ aberta, alternativas, onEscolher, onFechar }: {
  aberta: boolean;
  alternativas: ProdutoAlternativo[];
  onEscolher: (p: ProdutoAlternativo) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState<ProdutoAlternativo[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [marca, setMarca] = useState('');
  const [nome, setNome] = useState('');

  useEffect(() => { if (!aberta) { setBusca(''); setAchados(null); setMarca(''); setNome(''); } }, [aberta]);
  // Busca com uma pausa curta depois da última letra.
  useEffect(() => {
    if (busca.trim().length < 2) { setAchados(null); return; }
    let vivo = true;
    setBuscando(true);
    const id = setTimeout(() => {
      void buscarNoCatalogo(busca).then((r) => { if (vivo) setAchados(r); }).finally(() => { if (vivo) setBuscando(false); });
    }, 350);
    return () => { vivo = false; clearTimeout(id); };
  }, [busca]);

  const escolher = (p: ProdutoAlternativo) => { haptics.action(); onEscolher(p); };
  const digitadoOk = nome.trim().length >= 2;

  return (
    <Modal visible={aberta} transparent animationType="slide" onRequestClose={onFechar}>
      <KeyboardAvoidingView className="flex-1 justify-end" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableOpacity className="flex-1" activeOpacity={1} onPress={onFechar} accessibilityLabel={t('Fechar')} />
        <View className="bg-[#F9F3F6] rounded-t-[22px] px-5 pt-4" style={{ maxHeight: '85%', paddingBottom: insets.bottom + 12 }}>
          <View className="flex-row items-center mb-3">
            <Text className="flex-1 text-[20px] font-bold text-[#121212]">{t('Qual é o produto?')}</Text>
            <TouchableOpacity onPress={() => { haptics.tap(); onFechar(); }} hitSlop={10} accessibilityLabel={t('Fechar')}>
              <Text className="text-[16px] text-[#6E6468]">{t('Fechar')}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {alternativas.length > 0 && (
              <>
                <Text className="text-[15px] font-semibold text-[#121212] mb-2">{t('Pode ser um destes')}</Text>
                {alternativas.map((p) => <Linha key={`${p.marca}|${p.nome}`} p={p} onPress={() => escolher(p)} />)}
              </>
            )}

            <Text className="text-[15px] font-semibold text-[#121212] mt-3 mb-2">{t('Buscar pelo nome')}</Text>
            <View className="bg-white rounded-[12px] px-4" style={{ height: 46, justifyContent: 'center' }}>
              <TextInput value={busca} onChangeText={setBusca} placeholder={t('Ex: Effaclar, Cicaplast...')} placeholderTextColor="#8A8387" selectionColor={PINK} autoCorrect={false} style={{ fontSize: 16, color: '#121212' }} />
            </View>
            <View className="mt-2">
              {buscando && <ActivityIndicator color={PINK} />}
              {!buscando && achados?.length === 0 && <Text className="text-[14px] text-[#6E6468]">{t('Não achamos no nosso catálogo. Digite abaixo.')}</Text>}
              {!buscando && achados?.map((p) => <Linha key={p.produto_id ?? p.nome} p={p} onPress={() => escolher(p)} />)}
            </View>

            <Text className="text-[15px] font-semibold text-[#121212] mt-3 mb-2">{t('Ou digite como está na embalagem')}</Text>
            <View className="bg-white rounded-[12px] px-4 mb-2" style={{ height: 46, justifyContent: 'center' }}>
              <TextInput value={marca} onChangeText={setMarca} placeholder={t('Marca')} placeholderTextColor="#8A8387" selectionColor={PINK} style={{ fontSize: 16, color: '#121212' }} />
            </View>
            <View className="bg-white rounded-[12px] px-4" style={{ height: 46, justifyContent: 'center' }}>
              <TextInput value={nome} onChangeText={setNome} placeholder={t('Nome do produto')} placeholderTextColor="#8A8387" selectionColor={PINK} style={{ fontSize: 16, color: '#121212' }} />
            </View>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!digitadoOk}
              onPress={() => escolher({ produto_id: null, marca: marca.trim() || null, nome: nome.trim() })}
              className="mt-4 mb-2 h-[50px] rounded-full items-center justify-center"
              style={{ backgroundColor: PINK, opacity: digitadoOk ? 1 : 0.45 }}
            >
              <Text className="text-[16px] font-semibold text-white">{t('Analisar este produto')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
