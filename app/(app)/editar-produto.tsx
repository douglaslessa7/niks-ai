// ─────────────────────────────────────────────────────────────────────────────
// Editar produto da estante (item 7 da build 1.68): nome, marca, variante (só com a coluna
// no banco, pedido S5) e "Trocar foto", que abre o scan: o resultado troca a foto e o scan
// deste item (`estanteItemAlvo`, lido pela product-result). Aberto pelo "Editar" da ficha
// do produto da estante (ProdutoEstanteOverlay). Textos PROPOSTO, aguardam OK.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from '../../components/StatusBarDaTela';
import { supabase } from '../../lib/supabase';
import { editarItemColecao } from '../../lib/colecao';
import { VARIANTE_NA_ESTANTE } from '../../lib/correcaoProduto';
import { useAppStore } from '../../store/onboarding';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { voltar } from '../../lib/navegar';

const PINK = '#FF5EA8';

function Campo({ rotulo, valor, onChange, placeholder }: { rotulo: string; valor: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <View className="mt-5">
      <Text className="text-[15px] font-semibold text-[#121212] mb-2">{rotulo}</Text>
      <View className="bg-white rounded-[12px] px-4" style={{ height: 48, justifyContent: 'center' }}>
        <TextInput value={valor} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#8A8387" selectionColor={PINK} maxLength={120} style={{ fontSize: 16, color: '#121212' }} accessibilityLabel={rotulo} />
      </View>
    </View>
  );
}

export default function EditarProduto() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [nome, setNome] = useState('');
  const [marca, setMarca] = useState('');
  const [variante, setVariante] = useState('');
  const [inicial, setInicial] = useState<string | null>(null);
  const [erro, setErro] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!id) { setErro(true); return; }
    const cols = VARIANTE_NA_ESTANTE ? 'nome, marca, variante' : 'nome, marca';
    void supabase.from('colecao_produtos').select(cols).eq('id', id).maybeSingle().then(({ data, error }) => {
      if (error || !data) { setErro(true); return; }
      const d = data as { nome?: string | null; marca?: string | null; variante?: string | null };
      setNome(d.nome ?? ''); setMarca(d.marca ?? ''); setVariante(d.variante ?? '');
      setInicial(JSON.stringify([d.nome ?? '', d.marca ?? '', d.variante ?? '']));
    });
  }, [id]);

  const mudou = inicial !== null && inicial !== JSON.stringify([nome.trim(), marca.trim(), variante.trim()]);
  const ok = nome.trim().length >= 2;

  const salvar = async () => {
    if (!id || !mudou || !ok || salvando) return;
    haptics.action();
    setSalvando(true);
    try {
      await editarItemColecao(id, {
        nome: nome.trim(), marca: marca.trim() || null,
        ...(VARIANTE_NA_ESTANTE ? { variante: variante.trim() || null } : {}),
      });
      trackFora('estante_produto_editado', { variante: VARIANTE_NA_ESTANTE && !!variante.trim() });
      haptics.success();
      voltar('/(app)/recomendacao-produtos' as any);
    } catch {
      haptics.error();
      Alert.alert(t('Não deu para salvar'), t('Tente de novo em instantes.'));
    } finally {
      setSalvando(false);
    }
  };

  const trocarFoto = () => {
    if (!id) return;
    haptics.tap();
    trackFora('estante_trocar_foto', {});
    useAppStore.getState().setEstanteItemAlvo({ colecaoId: id, em: Date.now() });
    router.push('/(scan)/product-camera' as any);
  };

  return (
    <View className="flex-1 bg-[#F9F3F6]">
      <StatusBar style="dark" />
      <View className="flex-row items-center px-5" style={{ paddingTop: insets.top + 8, height: insets.top + 52 }}>
        <TouchableOpacity onPress={() => { haptics.tap(); voltar('/(app)/recomendacao-produtos' as any); }} hitSlop={12} accessibilityLabel={t('Voltar')}>
          <Text className="text-[17px] text-[#FF5EA8]">{t('Voltar')}</Text>
        </TouchableOpacity>
        <Text className="flex-1 text-center text-[17px] font-semibold text-[#121212] mr-12">{t('Editar produto')}</Text>
      </View>
      {erro ? (
        <View className="flex-1 items-center justify-center">
          <Text className="text-[16px] text-[#6E6468]">{t('Não deu pra carregar esse produto agora.')}</Text>
        </View>
      ) : inicial === null ? (
        <View className="flex-1 items-center justify-center"><ActivityIndicator color={PINK} /></View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
          <Campo rotulo={t('Nome')} valor={nome} onChange={setNome} placeholder={t('Nome do produto')} />
          <Campo rotulo={t('Marca')} valor={marca} onChange={setMarca} />
          {VARIANTE_NA_ESTANTE && <Campo rotulo={t('Variante')} valor={variante} onChange={setVariante} placeholder={t('Ex: FPS 50, cor clara, 50 ml')} />}
          <TouchableOpacity activeOpacity={0.8} onPress={trocarFoto} className="mt-6 h-[50px] rounded-full bg-white items-center justify-center" style={{ borderWidth: 1.5, borderColor: PINK }} accessibilityRole="button">
            <Text className="text-[16px] font-semibold text-[#D63F86]">{t('Trocar foto (escanear de novo)')}</Text>
          </TouchableOpacity>
          <Text className="text-[13px] text-[#6E6468] mt-2 text-center">{t('A análise nova substitui a foto e a nota deste produto.')}</Text>
        </ScrollView>
      )}
      {inicial !== null && !erro && (
        <View className="absolute left-5 right-5" style={{ bottom: insets.bottom + 16 }}>
          <TouchableOpacity activeOpacity={0.85} onPress={salvar} disabled={!mudou || !ok || salvando} className="h-[54px] rounded-full items-center justify-center" style={{ backgroundColor: PINK, opacity: mudou && ok ? 1 : 0.45 }}>
            {salvando ? <ActivityIndicator color="#fff" /> : <Text className="text-[17px] font-semibold text-white">{t('Salvar')}</Text>}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}
