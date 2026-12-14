// ─────────────────────────────────────────────────────────────────────────────
// Rotina nova como PROPOSTA depois do "Completar perfil" (14/dez/2026, item 3 aprovado pelo Felipe).
// Nunca troca a rotina sem ela escolher.
//
//   1. Perfil gravado (`(completar)/completar-salvando`) → `prepararPropostaDeRotina` em segundo
//      plano: com o último scan da conta e o perfil novo, gera a rotina ideal (`fetchProtocol` →
//      Edge Function `generate-protocol`, que registra o custo em `ia_custos`) SEM gravar.
//      Sem scan na conta: nada a propor (o primeiro scan já gera com o perfil completo).
//      Mesmos passos da rotina de hoje: nada a propor.
//   2. A proposta fica no aparelho (AsyncStorage, 7 dias) e aparece na Home
//      (`components/rotina/PropostaRotina.tsx`): o que entra e o que sai, "Usar a nova rotina" /
//      "Manter a atual".
//   3. "Usar a nova rotina" → `saveProtocol` com `regenerate` (o mesmo caminho da regeneração do
//      1º scan): grava a rotina ideal e chama `recomendar-produtos`, que remonta a Minha rotina a
//      partir da estante — cópia antes, passos DELA preservados, produto dela primeiro nos passos
//      do motor (migration 20261231260000). "Manter a atual" → descarta.
//   Rotina mais nova na conta depois da proposta (ex.: scan no app) → a proposta é descartada.
// A segurança não espera a escolha: `reaplicarTrava` roda logo depois de gravar o perfil.
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { useAppStore, type ProtocolResult, type ScanResult } from '../store/onboarding';
import { fetchProtocol, saveProtocol } from './generateProtocol';
import { buildOnboardingDataFromUserRow } from './buildOnboardingDataFromUserRow';
import { invalidateCache } from './cache';
import { comTravaDaRotina } from './travaRotina';
import { trackFora } from './mixpanel/MixpanelProvider';
import { diferencaDePassos } from './perfilSeguranca';

const CHAVE = 'niks_proposta_rotina';
const VALIDADE_MS = 7 * 24 * 60 * 60_000;
const COLUNAS_PERFIL = 'goal_desire, makeup, genero, pregnancy_status, skincare_routine_type, skincare_routine_description, allergy_type, allergy_description, tipo_pele, concerns, sun_exposure, hydration, sleep, birthday, sunscreen, frequency, isotretinoina, orcamento_faixa, dor_principal';

export type PropostaRotina = {
  v: 1;
  userId: string;
  criadaEm: string;
  skinScanId: string;
  data: ProtocolResult;
  entram: string[];
  saem: string[];
};

// Estado fora do React (como o aviso de versão nova): a Home escuta.
let atual: PropostaRotina | null = null;
const ouvintes = new Set<() => void>();
const avisar = (p: PropostaRotina | null) => { atual = p; ouvintes.forEach((f) => f()); };
export const propostaAtual = () => atual;
export function ouvirProposta(f: () => void): () => void { ouvintes.add(f); return () => { ouvintes.delete(f); }; }

/** Reaplica a trava na conta da sessão (migration 20261231320000). Falha não bloqueia: o perfil já
 *  está gravado e a trava age na próxima gravação de cada linha. */
export async function reaplicarTrava(): Promise<void> {
  const { data, error } = await supabase.rpc('reaplicar_trava_da_conta');
  if (error) {
    console.warn('[propostaRotina] reaplicar a trava falhou (segue):', error.message);
    trackFora('trava_reaplicada', { ok: false, erro: String(error.message).slice(0, 120) });
    return;
  }
  trackFora('trava_reaplicada', { ok: true, minha_rotina_mudou: !!(data as { minha_rotina_mudou?: boolean })?.minha_rotina_mudou });
}

/** Gera a rotina nova com o perfil de agora, sem gravar. Nunca lança. */
export async function prepararPropostaDeRotina(uid: string): Promise<void> {
  try {
    const criadaEm = new Date().toISOString();
    const [{ data: scan }, { data: urow }, { data: passos }] = await Promise.all([
      supabase.from('skin_scans').select('id, full_result').eq('user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('users').select(COLUNAS_PERFIL).eq('id', uid).maybeSingle(),
      supabase.from('minha_rotina_passos').select('periodo, nome').eq('user_id', uid),
    ]);
    if (!scan?.id || !scan.full_result) { trackFora('proposta_rotina_preparada', { resultado: 'sem_scan' }); return; }
    const scanResult = scan.full_result as ScanResult;
    const data = await fetchProtocol(scanResult, buildOnboardingDataFromUserRow(urow, scanResult));
    if (!data) { trackFora('proposta_rotina_preparada', { resultado: 'falhou' }); return; }

    // A rotina de hoje: a Minha rotina; sem ela, a ideal do aparelho.
    const hoje = (passos ?? []).length
      ? (passos ?? []).map((p) => String(p.nome ?? ''))
      : [...(useAppStore.getState().protocolResult?.morning ?? []), ...(useAppStore.getState().protocolResult?.night ?? [])].map((p) => p.name);
    const { entram, saem } = diferencaDePassos(hoje, [...data.morning, ...data.night].map((p) => p.name));
    if (!entram.length && !saem.length) { trackFora('proposta_rotina_preparada', { resultado: 'igual' }); return; }

    const proposta: PropostaRotina = { v: 1, userId: uid, criadaEm, skinScanId: scan.id, data, entram, saem };
    await AsyncStorage.setItem(CHAVE, JSON.stringify(proposta));
    trackFora('proposta_rotina_preparada', { resultado: 'pronta', entram: entram.length, saem: saem.length });
    avisar(proposta);
  } catch (e) {
    console.warn('[propostaRotina] preparar falhou:', e);
    trackFora('proposta_rotina_preparada', { resultado: 'falhou' });
  }
}

/** Ao abrir a Home: a proposta guardada desta conta, se ainda vale. */
export async function carregarProposta(uid: string): Promise<void> {
  try {
    const bruto = await AsyncStorage.getItem(CHAVE);
    const p = bruto ? (JSON.parse(bruto) as PropostaRotina) : null;
    if (!p || p.v !== 1) return;
    const descartar = async (motivo: string) => { await AsyncStorage.removeItem(CHAVE); trackFora('proposta_rotina_descartada', { motivo }); avisar(null); };
    if (p.userId !== uid) return descartar('outra_conta');
    if (Date.now() - Date.parse(p.criadaEm) > VALIDADE_MS) return descartar('vencida');
    // Rotina gravada depois da proposta (scan no app, chat): a proposta ficou velha.
    const { data: ult } = await supabase.from('protocolos').select('updated_at').eq('user_id', uid)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (ult?.updated_at && Date.parse(ult.updated_at) > Date.parse(p.criadaEm)) return descartar('rotina_mais_nova');
    avisar(p);
  } catch (e) {
    console.warn('[propostaRotina] carregar falhou:', e);
  }
}

/** "Usar a nova rotina". Lança se não gravou (a Home mostra o erro e a proposta fica). */
export async function usarProposta(p: PropostaRotina): Promise<void> {
  await comTravaDaRotina(() => saveProtocol({ data: p.data, userId: p.userId, skinScanId: p.skinScanId, regenerate: true }));
  // A linha nova tem que existir (o insert do saveProtocol não lança em erro de rede/RLS).
  const { data: ult } = await supabase.from('protocolos').select('updated_at').eq('user_id', p.userId)
    .order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (!ult?.updated_at || Date.parse(ult.updated_at) < Date.parse(p.criadaEm)) throw new Error('rotina nova não gravou');
  useAppStore.getState().setProtocolResult(p.data);
  invalidateCache(`protocolo:${p.userId}`);
  await AsyncStorage.removeItem(CHAVE);
  trackFora('proposta_rotina_usada', { entram: p.entram.length, saem: p.saem.length });
  avisar(null);
}

/** "Manter a atual". */
export async function manterRotinaAtual(p: PropostaRotina): Promise<void> {
  await AsyncStorage.removeItem(CHAVE);
  trackFora('proposta_rotina_mantida', { entram: p.entram.length, saem: p.saem.length });
  avisar(null);
}
