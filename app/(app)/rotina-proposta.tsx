// ─────────────────────────────────────────────────────────────────────────────
// Rotina refeita pela estante (lib/refazerRotina, pedidos S2/S3): mostra o resultado que
// está no store (`rotinaRefeita`).
//   · `proposta`: textos aprovados (09/dez/2026) "Montamos uma nova rotina para você",
//     "Montamos uma rotina com {{usados}} dos seus {{total}} produtos. Sua rotina atual não foi
//     alterada.", "Usar a nova rotina" / "Manter a atual" e o erro "Não deu certo. Tentar de
//     novo". Fechar pelo X não decide: a proposta fica guardada no servidor.
//   · `aplicada`: "Sua rotina está pronta" (aprovado).
//   · `igual` / `vazia`: textos PROPOSTO.
// Produto que veio da estante dela leva o selo "Da sua estante" (PROPOSTO, item 10).
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from '../../components/StatusBarDaTela';
import { useAppStore } from '../../store/onboarding';
import { recusarProposta, usarProposta } from '../../lib/rotinaLotes';
import { getUserId } from '../../lib/currentUser';
import { invalidateCache } from '../../lib/cache';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import type { PassoRefeito } from '../../lib/refazerRotina';

const PINK = '#FF5EA8';

function Passo({ p, n }: { p: PassoRefeito; n: number }) {
  const produto = p.produto ? [p.produto.marca, p.produto.nome].filter(Boolean).join(' · ') : null;
  return (
    <View className="flex-row bg-white rounded-[18px] px-4 py-3 mb-2" style={{ gap: 12 }}>
      <Text className="text-[15px] font-semibold text-[#FF5EA8] w-5">{n}</Text>
      <View className="flex-1" style={{ gap: 2 }}>
        <Text className="text-[16px] font-semibold text-[#121212]">{p.nome}</Text>
        {!!produto && <Text className="text-[14px] text-[#6E6468]">{produto}</Text>}
        {p.da_estante && (
          <View className="self-start mt-1 rounded-full bg-[#E2F1EF] px-2.5 py-0.5">
            <Text className="text-[12px] font-semibold text-[#2E6B62]">{t('Da sua estante')}</Text>
          </View>
        )}
        {!!p.dias?.length && <Text className="text-[13px] text-[#6E6468]">{p.dias.map((d) => t(d)).join(' · ')}</Text>}
        {!!p.aviso_texto && <Text className="text-[13px] text-[#B3261E]">{p.aviso_texto}</Text>}
      </View>
    </View>
  );
}

export default function RotinaProposta() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const r = useAppStore((s) => s.rotinaRefeita);
  const [aplicando, setAplicando] = useState(false);
  const [erro, setErro] = useState(false);

  const sair = () => {
    useAppStore.getState().setRotinaRefeita(null);
    router.replace('/(app)/protocolo' as any);
  };
  const limparCache = async () => {
    const uid = await getUserId().catch(() => null);
    if (uid) { invalidateCache(`minharotina:${uid}`); invalidateCache(`propostapendente:${uid}`); }
  };

  if (!r) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F9F3F6]" style={{ gap: 16 }}>
        <Text className="text-[16px] text-[#6E6468]">{t('Essa rotina ainda não está pronta.')}</Text>
        <TouchableOpacity onPress={() => { haptics.tap(); sair(); }}>
          <Text className="text-[16px] font-semibold text-[#FF5EA8]">{t('Voltar')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const proposta = r.status === 'proposta' && !!r.versao_id;
  const titulo = proposta ? t('Montamos uma nova rotina para você')
    : r.status === 'aplicada' ? t('Sua rotina está pronta')
    // PROPOSTO (09/dez/2026), aguarda OK do Felipe.
    : r.status === 'igual' ? t('Sua rotina já está em dia')
    : t('Não deu para montar uma rotina');
  const texto = proposta
    ? t('Montamos uma rotina com {{usados}} dos seus {{total}} produtos. Sua rotina atual não foi alterada.', { usados: r.usados, total: r.total })
    // PROPOSTO (09/dez/2026), aguarda OK do Felipe.
    : r.status === 'aplicada' ? t('Usamos {{usados}} dos seus {{total}} produtos.', { usados: r.usados, total: r.total })
    : r.status === 'igual' ? t('Com o que você tem hoje, a melhor rotina é a que você já usa.')
    : t('Não achamos na sua estante produtos que sirvam para uma rotina. Sua rotina atual não foi alterada.');

  const usar = async () => {
    if (!r.versao_id || aplicando) return;
    haptics.action();
    setAplicando(true); setErro(false);
    try {
      await usarProposta(r.versao_id);
      await limparCache();
      trackFora('rotina_refeita_decidida', { decisao: 'usar' });
      haptics.success();
      sair();
    } catch {
      setErro(true); setAplicando(false);
    }
  };
  const manter = () => {
    haptics.tap();
    if (r.versao_id) void recusarProposta(r.versao_id).then(limparCache).catch(() => {});
    trackFora('rotina_refeita_decidida', { decisao: 'manter' });
    sair();
  };

  const manha = r.passos.filter((p) => p.periodo === 'manha').sort((a, b) => a.ordem - b.ordem);
  const noite = r.passos.filter((p) => p.periodo === 'noite').sort((a, b) => a.ordem - b.ordem);

  return (
    <View className="flex-1 bg-[#F9F3F6]">
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 56, paddingHorizontal: 20, paddingBottom: proposta ? 200 : 120 }}>
        <Text className="text-[28px] font-bold text-[#121212]" style={{ letterSpacing: -0.6 }}>{titulo}</Text>
        <Text className="text-[16px] text-[#6E6468] mt-2" style={{ lineHeight: 22 }}>{texto}</Text>

        {[{ titulo: t('Rotina da manhã'), lista: manha }, { titulo: t('Rotina da noite'), lista: noite }].map((g) => g.lista.length > 0 && (
          <View key={g.titulo} className="mt-6">
            <Text className="text-[17px] font-semibold text-[#121212] mb-2">{g.titulo}</Text>
            {g.lista.map((p, i) => <Passo key={`${p.periodo}-${p.ordem}`} p={p} n={i + 1} />)}
          </View>
        ))}

        {r.fora.length > 0 && (
          <View className="mt-6">
            <Text className="text-[17px] font-semibold text-[#121212] mb-2">{t('Ficaram de fora')}</Text>
            {r.fora.map((f) => (
              <View key={f.colecao_id} className="bg-white rounded-[18px] px-4 py-3 mb-2" style={{ gap: 2 }}>
                <Text className="text-[15px] font-semibold text-[#121212]">{[f.marca, f.nome].filter(Boolean).join(' · ') || t('Produto')}</Text>
                {!!f.motivo && <Text className="text-[14px] text-[#6E6468]">{f.motivo}</Text>}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Fechar (X): não decide nada; a proposta fica guardada. */}
      <TouchableOpacity
        onPress={() => { haptics.tap(); sair(); }}
        hitSlop={12}
        className="absolute right-5 h-9 w-9 rounded-full bg-white items-center justify-center"
        style={{ top: insets.top + 10 }}
        accessibilityLabel={t('Fechar')}
      >
        <Text className="text-[18px] text-[#121212]">✕</Text>
      </TouchableOpacity>

      <View className="absolute left-5 right-5" style={{ bottom: insets.bottom + 16, gap: 10 }}>
        {proposta ? (
          <>
            <TouchableOpacity activeOpacity={0.85} onPress={usar} disabled={aplicando} className="h-[54px] rounded-full items-center justify-center" style={{ backgroundColor: PINK }}>
              {aplicando
                ? <ActivityIndicator color="#fff" />
                : <Text className="text-[17px] font-semibold text-white">{erro ? t('Não deu certo. Tentar de novo') : t('Usar a nova rotina')}</Text>}
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.7} onPress={manter} disabled={aplicando} className="h-[44px] items-center justify-center">
              <Text className="text-[16px] font-semibold text-[#6E6468]">{t('Manter a atual')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity activeOpacity={0.85} onPress={() => { haptics.tap(); sair(); }} className="h-[54px] rounded-full items-center justify-center" style={{ backgroundColor: PINK }}>
            <Text className="text-[17px] font-semibold text-white">{t('Ver minha rotina')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
