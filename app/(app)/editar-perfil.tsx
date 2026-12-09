// ─────────────────────────────────────────────────────────────────────────────
// Editar perfil (item 5 da build 1.68; pedido de 8 usuárias). Todas as respostas do
// onboarding numa tela, com as MESMAS perguntas, opções e valores gravados
// (components/onboarding/personalizacao.ts e answers.ts). Gestação primeiro.
//
// Ao salvar (decisão do Felipe, 09/dez/2026), pela classificação de lib/perfilRestricao:
//   · mais restritiva (gestação, tentante, amamentando, isotretinoína, pele sensível,
//     reação nova) → refaz a rotina SEM perguntar (pedido S3) e mostra o que saiu e por quê.
//     Sem o S3 no servidor (`REFAZER_NO_SERVIDOR`): confere os passos com a regra de aviso
//     do app e mostra os que pedem cuidado (lib/conferirRotinaPerfil). Nada é gravado.
//   · menos restritiva ou outra resposta → pergunta se quer refazer. Sim: proposta (S2);
//     sem o S2, o lote com fotos (abrirMontarRotina).
// Textos novos: PROPOSTO, aguardam OK do Felipe.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from '../../components/StatusBarDaTela';
import { supabase } from '../../lib/supabase';
import { getUserId } from '../../lib/currentUser';
import { invalidateCache } from '../../lib/cache';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { voltar } from '../../lib/navegar';
import { useAppStore } from '../../store/onboarding';
import { PERGUNTAS } from '../../components/onboarding/personalizacao';
import { CONCERN_LABELS } from '../../components/onboarding/answers';
import { classificarMudanca, type PerfilSeguranca, type MotivoRestricao } from '../../lib/perfilRestricao';
import { refazerRotina, type ResultadoRefazer } from '../../lib/refazerRotina';
import { conferirRotinaComPerfil } from '../../lib/conferirRotinaPerfil';
import { abrirMontarRotina } from '../../lib/abrirMontarRotina';
import { loteDeHoje } from '../../lib/rotinaLotes';

const PINK = '#FF5EA8';
const MAX_QUEIXAS = 3;

// Perguntas de uma opção, na ordem da tela (gestação primeiro). Valor = o gravado no onboarding.
type Simples = 'gravidez' | 'tipoPele' | 'alergia' | 'isotretinoina' | 'tempoSol' | 'protetor' | 'acidos' | 'maquiagem' | 'orcamento';
const ANTES_DAS_QUEIXAS: Simples[] = ['gravidez', 'tipoPele'];
const DEPOIS_DAS_QUEIXAS: Simples[] = ['alergia', 'isotretinoina', 'tempoSol', 'protetor', 'acidos', 'maquiagem', 'orcamento'];

type Respostas = Record<Simples, string | null> & { concerns: string[]; allergy_description: string };

const COLUNAS = 'pregnancy_status, tipo_pele, concerns, allergy_type, allergy_description, isotretinoina, sun_exposure, sunscreen, frequency, makeup, orcamento_faixa';

function daLinha(u: any): Respostas {
  return {
    gravidez: u?.pregnancy_status ?? null,
    tipoPele: u?.tipo_pele ?? null,
    alergia: u?.allergy_type ?? null,
    isotretinoina: u?.isotretinoina === true ? 'sim' : u?.isotretinoina === false ? 'nao' : null,
    tempoSol: u?.sun_exposure ?? null,
    protetor: u?.sunscreen ?? null,
    acidos: u?.frequency ?? null,
    maquiagem: u?.makeup ?? null,
    orcamento: u?.orcamento_faixa != null ? String(u.orcamento_faixa) : null,
    concerns: Array.isArray(u?.concerns) ? u.concerns : [],
    allergy_description: u?.allergy_description ?? '',
  };
}

function paraLinha(r: Respostas) {
  return {
    pregnancy_status: r.gravidez,
    tipo_pele: r.tipoPele,
    allergy_type: r.alergia,
    // "Qual ativo" só vale com reação (como no onboarding).
    allergy_description: r.alergia === 'reaction' ? (r.allergy_description.trim() || null) : null,
    isotretinoina: r.isotretinoina === 'sim' ? true : r.isotretinoina === 'nao' ? false : null,
    sun_exposure: r.tempoSol,
    sunscreen: r.protetor,
    frequency: r.acidos,
    makeup: r.maquiagem,
    orcamento_faixa: r.orcamento && ['1', '2', '3'].includes(r.orcamento) ? Number(r.orcamento) : null,
    concerns: r.concerns,
  };
}

const seguranca = (l: ReturnType<typeof paraLinha>): PerfilSeguranca => ({
  pregnancy_status: l.pregnancy_status, concerns: l.concerns, isotretinoina: l.isotretinoina,
  allergy_type: l.allergy_type, allergy_description: l.allergy_description,
});

// Texto curto de cada motivo para o aviso (PROPOSTO).
const MOTIVO: Record<MotivoRestricao, string> = {
  gestacao: 'gestação',
  tentante: 'tentando engravidar',
  amamentando: 'amamentação',
  isotretinoina: 'isotretinoína',
  sensivel: 'pele sensível',
  reacao: 'reação nova',
};

function Opcao({ label, ativo, onPress }: { label: string; ativo: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      className={`rounded-full px-4 py-2.5 mr-2 mb-2 ${ativo ? 'bg-[#FF5EA8]' : 'bg-white'}`}
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
    >
      <Text className={`text-[15px] ${ativo ? 'text-white font-semibold' : 'text-[#121212]'}`}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function EditarPerfil() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [inicial, setInicial] = useState<Respostas | null>(null);
  const [r, setR] = useState<Respostas | null>(null);
  const [erroLer, setErroLer] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const ler = useCallback(async () => {
    setErroLer(false);
    const uid = await getUserId();
    if (!uid) { setErroLer(true); return; }
    const { data, error } = await supabase.from('users').select(COLUNAS).eq('id', uid).maybeSingle();
    if (error || !data) { setErroLer(true); return; }
    const resp = daLinha(data);
    setInicial(resp); setR(resp);
  }, []);
  useEffect(() => { void ler(); }, [ler]);

  const mudou = useMemo(() => !!r && !!inicial && JSON.stringify(paraLinha(r)) !== JSON.stringify(paraLinha(inicial)), [r, inicial]);
  const faltaQual = r?.alergia === 'reaction' && r.allergy_description.trim().length < 2;

  const escolher = (q: Simples, v: string) => { haptics.select(); setR((x) => (x ? { ...x, [q]: v } : x)); };
  const alternarQueixa = (c: string) => {
    setR((x) => {
      if (!x) return x;
      const tem = x.concerns.includes(c);
      if (!tem && x.concerns.length >= MAX_QUEIXAS) { haptics.error(); return x; }
      haptics.select();
      return { ...x, concerns: tem ? x.concerns.filter((y) => y !== c) : [...x.concerns, c] };
    });
  };

  // Depois de gravar: refazer sem perguntar (mais restritiva) ou perguntar.
  const mostrarResultado = (res: ResultadoRefazer) => {
    useAppStore.getState().setRotinaRefeita(res);
    router.push('/rotina-proposta' as any);
  };

  const refazerMaisRestritiva = async (uid: string, motivos: MotivoRestricao[]) => {
    const porque = motivos.map((m) => t(MOTIVO[m])).join(', ');
    const res = await refazerRotina({ modo: 'aplicar', motivo: 'perfil' });
    invalidateCache(`minharotina:${uid}`);
    if (res.suportado && res.ok) {
      const saiu = res.resultado.saiu;
      Alert.alert(
        t('Ajustamos sua rotina'),
        saiu.length
          ? t('Por causa da mudança no seu perfil ({{porque}}), tiramos da sua rotina:', { porque }) + '\n\n' + saiu.map((s) => `• ${s.nome}: ${s.motivo}`).join('\n')
          : t('Conferimos sua rotina com o seu perfil novo ({{porque}}) e não precisou mudar nada.', { porque }),
        [{ text: t('Ver minha rotina'), onPress: () => router.replace('/(app)/protocolo' as any) }],
      );
      return;
    }
    // Reserva: o servidor ainda não refaz. Só confere e avisa (nada é gravado).
    const cuidado = await conferirRotinaComPerfil(uid).catch(() => []);
    Alert.alert(
      t('Confira sua rotina'),
      cuidado.length
        ? t('Com o seu perfil novo ({{porque}}), estes produtos da sua rotina pedem cuidado:', { porque }) + '\n\n' + cuidado.map((c) => `• ${c.nome}: ${t(c.texto)}`).join('\n') + '\n\n' + t('Pare de usar até falar com seu médico.')
        : t('Com o seu perfil novo ({{porque}}), alguns produtos podem não ser indicados para você. Antes de usar ácidos ou retinol, fale com seu médico.', { porque }),
      [{ text: t('Ver minha rotina'), onPress: () => router.replace('/(app)/protocolo' as any) }],
    );
  };

  const perguntarRefazer = (uid: string) => {
    Alert.alert(
      t('Quer refazer sua rotina?'),
      t('Com as respostas novas, podemos montar sua rotina de novo. Você vê antes e escolhe se quer usar.'),
      [
        { text: t('Agora não'), style: 'cancel', onPress: () => voltar('/(app)/perfil' as any) },
        {
          text: t('Refazer'),
          onPress: async () => {
            trackFora('perfil_refazer_aceito', {});
            const res = await refazerRotina({ modo: 'propor', motivo: 'perfil_menos_restritivo', baseEm: new Date().toISOString() });
            if (res.suportado && res.ok) { mostrarResultado(res.resultado); return; }
            if (res.suportado && !res.ok && res.erro === 'teto_do_dia') {
              Alert.alert(t('Você já montou uma rotina hoje'), t('Dá para montar uma por dia. Tente de novo amanhã.'));
              return;
            }
            // Sem o S2 (ou fora do gravador): o lote com fotos.
            const lote = await loteDeHoje(uid).catch(() => null);
            abrirMontarRotina(router, lote, 'editar_perfil');
          },
        },
      ],
    );
  };

  const salvar = async () => {
    if (!r || !inicial || !mudou || salvando || faltaQual) return;
    haptics.action();
    setSalvando(true);
    try {
      const uid = await getUserId();
      if (!uid) throw new Error('sem sessão');
      const antes = paraLinha(inicial), depois = paraLinha(r);
      const campos = (Object.keys(depois) as (keyof typeof depois)[]).filter((k) => JSON.stringify(depois[k]) !== JSON.stringify(antes[k]));
      const patch = Object.fromEntries(campos.map((k) => [k, depois[k]]));
      const { error } = await supabase.from('users').update(patch).eq('id', uid);
      if (error) throw error;
      // O supabase-js não lança e update sob RLS pode falhar em silêncio: relê.
      const { data: relido } = await supabase.from('users').select(COLUNAS).eq('id', uid).maybeSingle();
      if (!relido || JSON.stringify(paraLinha(daLinha(relido))) !== JSON.stringify(depois)) throw new Error('não gravou');

      // O aparelho também guarda as respostas (regeneração usa o store se o perfil faltar).
      const set = useAppStore.getState().setOnboardingField;
      set('pregnancy_status', depois.pregnancy_status as any);
      set('skin_type', depois.tipo_pele as any);
      set('concerns', depois.concerns as any);
      set('allergy_type', depois.allergy_type as any);
      set('allergy_description', depois.allergy_description as any);
      set('isotretinoina', r.isotretinoina as any);
      set('sun_exposure', depois.sun_exposure as any);
      set('sunscreen', depois.sunscreen as any);
      set('frequency', depois.frequency as any);
      set('makeup', depois.makeup as any);
      set('orcamento', r.orcamento as any);

      const mudanca = classificarMudanca(seguranca(antes), seguranca(depois));
      trackFora('perfil_editado', { campos, mudanca: mudanca.tipo, motivos: mudanca.tipo === 'mais_restritiva' ? mudanca.motivos : [] });
      setInicial(r);
      haptics.success();
      if (mudanca.tipo === 'mais_restritiva') await refazerMaisRestritiva(uid, mudanca.motivos);
      else perguntarRefazer(uid);
    } catch (e) {
      console.warn('[editar-perfil] falha ao salvar', e);
      haptics.error();
      Alert.alert(t('Não deu para salvar'), t('Tente de novo em instantes.'));
    } finally {
      setSalvando(false);
    }
  };

  const secao = (q: Simples) => {
    const p = PERGUNTAS[q];
    return (
      <View key={q} className="mt-6">
        <Text className="text-[17px] font-semibold text-[#121212] mb-3" style={{ letterSpacing: -0.3 }}>{p.titulo}</Text>
        <View className="flex-row flex-wrap">
          {p.opcoes.map((o) => <Opcao key={o.value} label={o.label} ativo={r?.[q] === o.value} onPress={() => escolher(q, o.value)} />)}
        </View>
        {q === 'alergia' && r?.alergia === 'reaction' && (
          <View className="mt-1 rounded-[12px] bg-white" style={{ minHeight: 52, justifyContent: 'center' }}>
            <TextInput
              value={r.allergy_description}
              onChangeText={(v) => setR((x) => (x ? { ...x, allergy_description: v } : x))}
              multiline
              maxLength={60}
              placeholder={t('Ex: retinol, ácido glicólico, protetor solar X...')}
              placeholderTextColor="#8A8387"
              selectionColor={PINK}
              accessibilityLabel={t('Qual ativo ou produto causou?')}
              // multiline: sem `height` fixo, só maxHeight (lições técnicas).
              style={{ maxHeight: 120, fontSize: 16, lineHeight: 22, color: '#121212', paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14 }}
            />
          </View>
        )}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-[#F9F3F6]">
      <StatusBar style="dark" />
      <View className="flex-row items-center px-5" style={{ paddingTop: insets.top + 8, height: insets.top + 52 }}>
        <TouchableOpacity onPress={() => { haptics.tap(); voltar('/(app)/perfil' as any); }} hitSlop={12} accessibilityLabel={t('Voltar')}>
          <Text className="text-[17px] text-[#FF5EA8]">{t('Voltar')}</Text>
        </TouchableOpacity>
        <Text className="flex-1 text-center text-[17px] font-semibold text-[#121212] mr-12">{t('Editar perfil')}</Text>
      </View>

      {!r ? (
        <View className="flex-1 items-center justify-center" style={{ gap: 14 }}>
          {erroLer ? (
            <>
              <Text className="text-[16px] text-[#6E6468]">{t('Não deu pra carregar seu perfil agora.')}</Text>
              <TouchableOpacity onPress={() => { haptics.tap(); void ler(); }}>
                <Text className="text-[16px] font-semibold text-[#FF5EA8]">{t('Tentar de novo')}</Text>
              </TouchableOpacity>
            </>
          ) : <ActivityIndicator color={PINK} />}
        </View>
      ) : (
        <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
            <Text className="text-[15px] text-[#6E6468] mt-2" style={{ lineHeight: 21 }}>
              {t('Suas respostas deixam a sua rotina mais segura e certa para você.')}
            </Text>
            {ANTES_DAS_QUEIXAS.map(secao)}
            <View className="mt-6">
              <Text className="text-[17px] font-semibold text-[#121212] mb-1" style={{ letterSpacing: -0.3 }}>{t('O que mais te incomoda na sua pele?')}</Text>
              <Text className="text-[14px] text-[#6E6468] mb-3">{t('Selecione até 3.')}</Text>
              <View className="flex-row flex-wrap">
                {CONCERN_LABELS.map((c) => <Opcao key={c} label={t(c)} ativo={r.concerns.includes(c)} onPress={() => alternarQueixa(c)} />)}
              </View>
            </View>
            {DEPOIS_DAS_QUEIXAS.map(secao)}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {!!r && (
        <View className="absolute left-5 right-5" style={{ bottom: insets.bottom + 16 }}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={salvar}
            disabled={!mudou || salvando || faltaQual}
            className="h-[54px] rounded-full items-center justify-center"
            style={{ backgroundColor: PINK, opacity: !mudou || faltaQual ? 0.45 : 1 }}
            accessibilityState={{ disabled: !mudou || salvando || faltaQual }}
          >
            {salvando ? <ActivityIndicator color="#fff" /> : <Text className="text-[17px] font-semibold text-white">{t('Salvar')}</Text>}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}
