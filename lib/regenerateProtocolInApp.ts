import { supabase } from './supabase';
import { useAppStore, ScanResult, ProtocolResult } from '../store/onboarding';
import { generateAndSaveProtocol } from './generateProtocol';
import { buildOnboardingDataFromUserRow } from './buildOnboardingDataFromUserRow';
import { invalidateCache } from './cache';
import { perfilIncompleto } from './regraRotinaCompra';
import { comTravaDaRotina } from './travaRotina';
import { trackFora } from './mixpanel/MixpanelProvider';

const COLUNAS_PERFIL = 'inapp_protocol_regenerated_at, goal_desire, makeup, genero, pregnancy_status, skincare_routine_type, skincare_routine_description, allergy_type, allergy_description, tipo_pele, concerns, sun_exposure, hydration, sleep, birthday, sunscreen, frequency, isotretinoina, orcamento_faixa, dor_principal';

// Regeneração do protocolo no PRIMEIRO scan in-app. Função de MÓDULO (não hook) → roda
// no event loop, independente do ciclo de vida da tela: sobrevive à navegação do
// loading-dentro-app para a skin-result. Marca no SUCESSO (nunca no início) → app morto
// no meio apenas tenta de novo no próximo scan. Ordem de escrita: TABELA → STORE → CACHE.
export function regenerateProtocolInApp(
  userId: string,
  scanResult: ScanResult,
  skinScanId: string | null,
): Promise<void> {
  if (useAppStore.getState().regenInFlight) return Promise.resolve(); // já rodando nesta sessão
  // Uma gravação de rotina por vez (a conclusão da compra pode estar rodando).
  return comTravaDaRotina(() => regenerar(userId, scanResult, skinScanId));
}

async function regenerar(userId: string, scanResult: ScanResult, skinScanId: string | null): Promise<void> {
  if (useAppStore.getState().regenInFlight) return;
  let { data: urow } = await supabase.from('users').select(COLUNAS_PERFIL).eq('id', userId).maybeSingle();
  if (urow?.inapp_protocol_regenerated_at) return; // já regenerou (entre sessões)

  // 01/dez/2026 (caso de suporte de 30/nov/2026): com a conclusão da compra adiada, a linha `users` ainda não tem
  // as respostas do onboarding (gravidez, queixas, alergia) e a rotina saía com perfil vazio
  // (retinol para quem estava tentando engravidar). Se as respostas estão no aparelho, grava antes;
  // se continuar incompleto, NÃO gera (o marcador não é gravado: o próximo scan tenta de novo).
  if (perfilIncompleto(urow)) {
    const o = useAppStore.getState().onboarding;
    if (o?.pregnancy_status || (Array.isArray(o?.concerns) && o.concerns.length > 0)) {
      try {
        await useAppStore.getState().saveToSupabase(userId, { scan: false });
        ({ data: urow } = await supabase.from('users').select(COLUNAS_PERFIL).eq('id', userId).maybeSingle());
      } catch (e) {
        console.warn('[regenerateProtocolInApp] não gravou o perfil antes de gerar:', e);
      }
    }
    if (perfilIncompleto(urow)) {
      trackFora('rotina_nao_gerada_perfil_incompleto', { origem: 'primeiro_scan_app' });
      console.warn('[regenerateProtocolInApp] perfil incompleto — rotina NÃO gerada (tenta no próximo scan)');
      return;
    }
  }

  useAppStore.getState().setRegenInFlight(true);
  useAppStore.getState().setRoutineUpdatingNotice(true); // promessa → modal na skin-result
  try {
    // Linha mais recente ANTES da geração. A usuária já tem uma (a do signup), então
    // "existe uma linha" não prova nada — precisamos ver uma linha NOVA aparecer.
    // `protocolos` NÃO tem `created_at` — só `updated_at`, que o insert de
    // generateAndSaveProtocol grava explicitamente. Ordenar pela coluna errada
    // devolvia 400 do PostgREST e deixava `before`/`after` sempre null.
    const { data: before, error: beforeErr } = await supabase
      .from('protocolos').select('id').eq('user_id', userId)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (beforeErr) {
      // Sem a leitura ANTES não há como confirmar a regeneração depois. Aborta antes
      // de gerar: gerar sem poder marcar duplicaria o protocolo no próximo scan.
      console.error('[regenerateProtocolInApp] read-back ANTES falhou — nada gerado, retry no próximo scan:', beforeErr);
      return;
    }

    const onboardingData = buildOnboardingDataFromUserRow(urow, scanResult);

    let produced: ProtocolResult | null = null;
    await new Promise<void>((resolve) => {
      generateAndSaveProtocol({
        scanResult,
        onboardingData,
        skinScanId,
        userId,
        regenerate: true,
        onSuccess: (result) => { produced = result; }, // só CAPTURA — não seta o store
        onFinally: () => resolve(),
      });
    });
    if (!produced) return; // geração falhou → marcador NÃO gravado → retry no próximo scan

    // Read-back: a linha mais recente tem que ser DIFERENTE da de antes. O insert em
    // generateAndSaveProtocol é fire-and-forget e engole erro (RLS/rede) — sem esta
    // comparação, gravaríamos o marcador sobre uma regeneração que não aconteceu e a
    // usuária nunca mais teria retry.
    const { data: after, error: afterErr } = await supabase
      .from('protocolos').select('id').eq('user_id', userId)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (afterErr) {
      console.error('[regenerateProtocolInApp] read-back DEPOIS falhou — marcador NÃO gravado, retry no próximo scan:', afterErr);
      return;
    }
    if (!after?.id || after.id === before?.id) {
      console.warn('[regenerateProtocolInApp] insert não confirmado (linha inalterada) — marcador NÃO gravado, retry no próximo scan');
      return;
    }

    // (3) store DEPOIS da tabela → (4) cache → (5) marcador
    useAppStore.getState().setProtocolResult(produced);
    invalidateCache(`protocolo:${userId}`);
    const { error: markErr } = await supabase.from('users')
      .update({ inapp_protocol_regenerated_at: new Date().toISOString() })
      .eq('id', userId);
    if (markErr) {
      // Protocolo regenerado mas marcador não gravado → o próximo scan regenera de novo.
      // É exatamente o modo de falha que criou os casos de 2+ protocolos: tem que ser ruidoso.
      console.error('[regenerateProtocolInApp] MARCADOR NÃO GRAVADO — o próximo scan vai regenerar de novo:', markErr);
    }
  } catch (e) {
    console.warn('[regenerateProtocolInApp] falhou (retry no próximo scan):', e);
  } finally {
    useAppStore.getState().setRegenInFlight(false);
  }
}
