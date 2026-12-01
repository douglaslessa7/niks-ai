// "Seus produtos mudaram" (01/dez/2026) — quando a recomendação de produtos muda, ela vê O QUE mudou
// e POR QUÊ, uma vez. Caso real (caso de suporte de 30/nov/2026): os produtos mudaram todos em 30 min,
// sem explicação, e ela ficou sem saber quais eram os certos.
// Dado: `recomendacoes_produtos.troca` (gravado pelo motor, _shared/motor/estabilidade.ts).
// Visto: AsyncStorage por conta (`produtos_troca_vista:<uid>` = o `em` da troca já vista).
import { useCallback, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserId } from '../../lib/currentUser';
import { haptics } from '../../lib/haptics';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';

type Mudanca = {
  passo: string;
  motivo: 'ativo_mudou' | 'nao_serve_mais' | 'saiu_do_catalogo' | 'produto_de_casa' | 'passo_novo' | 'passo_saiu';
  antes: { id: string; nome: string } | null;
  depois: { id: string; nome: string } | null;
};
type Troca = { em: string; gatilho: 'novo_scan' | 'perfil'; mudancas: Mudanca[] };

const chave = (uid: string) => `produtos_troca_vista:${uid}`;

// ⚠️ Textos propostos — aguardam aprovação do produto.
const ABERTURA: Record<Troca['gatilho'], string> = {
  novo_scan: 'Sua nova análise de pele mudou o que a sua rotina precisa.',
  perfil: 'Atualizamos sua rotina com as informações mais recentes do seu perfil.',
};
const POR_QUE: Record<Mudanca['motivo'], string> = {
  ativo_mudou: 'o ativo deste passo mudou',
  nao_serve_mais: 'o produto anterior não é mais o indicado para você',
  saiu_do_catalogo: 'o produto anterior saiu do nosso catálogo',
  produto_de_casa: 'você já tem um produto em casa que serve',
  passo_novo: 'passo novo na sua rotina',
  passo_saiu: 'este passo saiu da sua rotina',
};

export function textoDaMudanca(m: Mudanca): string {
  const de = m.antes?.nome, para = m.depois?.nome;
  if (de && para) return `${m.passo}: ${de} → ${para} (${POR_QUE[m.motivo]}).`;
  if (para) return `${m.passo}: ${para} (${POR_QUE[m.motivo]}).`;
  return `${m.passo}: ${POR_QUE[m.motivo]}.`;
}

export default function AvisoTrocaProdutos() {
  const [troca, setTroca] = useState<Troca | null>(null);
  const [uid, setUid] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let vivo = true;
    (async () => {
      try {
        const id = await getUserId();
        if (!id) return;
        const { data } = await supabase.from('recomendacoes_produtos').select('troca').eq('user_id', id).maybeSingle();
        const t = (data as { troca?: Troca | null } | null)?.troca ?? null;
        if (!t?.em || !Array.isArray(t.mudancas) || !t.mudancas.length) return;
        if ((await AsyncStorage.getItem(chave(id))) === t.em) return; // já viu esta troca
        if (vivo) { setUid(id); setTroca(t); trackFora('produtos_troca_vista', { gatilho: t.gatilho, mudancas: t.mudancas.length }); }
      } catch { /* sem a coluna (app novo, banco antigo) ou sem rede: não mostra */ }
    })();
    return () => { vivo = false; };
  }, []));

  if (!troca) return null;
  const fechar = () => {
    haptics.tap();
    if (uid) void AsyncStorage.setItem(chave(uid), troca.em);
    setTroca(null);
  };
  return (
    <View style={{ marginTop: 24, marginHorizontal: 18, padding: 16, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#FFC2DB', gap: 8 }}>
      <Text style={{ fontSize: 17, fontWeight: '700', color: '#121212' }}>Seus produtos mudaram</Text>
      <Text style={{ fontSize: 14, lineHeight: 19, color: '#515151' }}>{ABERTURA[troca.gatilho] ?? ABERTURA.perfil}</Text>
      {troca.mudancas.slice(0, 5).map((m, i) => (
        <Text key={i} style={{ fontSize: 14, lineHeight: 19, color: '#121212' }}>• {textoDaMudanca(m)}</Text>
      ))}
      <Text style={{ fontSize: 13, lineHeight: 18, color: '#818181' }}>Os outros passos continuam com os mesmos produtos.</Text>
      <TouchableOpacity onPress={fechar} activeOpacity={0.85} style={{ alignSelf: 'flex-start', marginTop: 4, paddingVertical: 9, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#FF5EA8' }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: '#FFFFFF' }}>Entendi</Text>
      </TouchableOpacity>
    </View>
  );
}
