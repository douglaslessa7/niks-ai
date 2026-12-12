import { avisarSeSemAssinatura, autorizacaoIA } from './respostaIA';
import { fetchComSessao, supabase } from './supabase';
import { idioma } from './i18n';
import { ScanResult, ProtocolResult, OnboardingData, useAppStore } from '../store/onboarding';
import { escolherProblema } from './analiseRapida';
import { fetchComTeto } from './esperaDaRotina';
import { textoDaDica } from './textoDaDica';

const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV0cGxqdndtZXllcXdyZnVsYmZyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwOTc4MTUsImV4cCI6MjA4ODY3MzgxNX0.zFbYbO2LbjK1DZSK4JRkieWiD0JHnDRCMtkPU1kWaxI';

// Só a chamada à IA (com as tentativas), sem gravar nada. Separada de `saveProtocol`
// para o onboarding poder gerar a rotina ANTES da conta existir (lib/onboardingPrefetch.ts)
// e gravá-la só no signup, com o user_id. Devolve null na falha (já logada).


export async function fetchProtocol(
  scanResult: ScanResult,
  onboardingData: OnboardingData,
): Promise<ProtocolResult | null> {
  let data: any = null;
  let lastError: any = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      // Limite de 90 s (18/nov/2026): uma chamada pendurada não segura a tela de espera.
      const response = await fetchComTeto(
        'https://utpljvwmeyeqwrfulbfr.supabase.co/functions/v1/generate-protocol',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': await autorizacaoIA(ANON_KEY),
          },
          // Motor da rotina v2: a dor principal que ela VIU (carta de alerta) vai junto; nas
          // regenerações ela vem da linha `users` (dor_principal).
          body: JSON.stringify({
            idioma,
            scanResult,
            onboardingData: {
              ...onboardingData,
              dor_principal: onboardingData.dor_principal
                ?? escolherProblema(useAppStore.getState().analiseRapida, onboardingData.concerns)?.problema ?? null,
            },
          }),
        },
        90_000,
        fetchComSessao,
      );

      if (!response.ok) {
        avisarSeSemAssinatura(response.status);
        const errorBody = await response.text();
        const is503 = response.status === 503 || errorBody.includes('UNAVAILABLE') || errorBody.includes('high demand');
        if (is503 && attempt < 3) {
          await new Promise(resolve => setTimeout(resolve, 3000));
          continue;
        }
        lastError = new Error(`generate-protocol error: ${response.status} ${errorBody}`);
        break;
      }

      data = JSON.parse(await response.text());
      lastError = null;
      break;
    } catch (fetchErr) {
      lastError = fetchErr;
      break;
    }
  }

  if (lastError || !data) {
    console.error('[generateProtocol] Failed:', lastError);
    return null;
  }
  return data as ProtocolResult;
}

// Grava a rotina em `protocolos` e encadeia `recomendar-produtos` (que lê o protocolo
// no banco). Exige conta: é o que o onboarding adia até o signup.
export async function saveProtocol({
  data,
  userId,
  skinScanId,
  regenerate,
  aoGravar,
  geradoEm,
}: {
  data: ProtocolResult;
  userId: string;
  skinScanId: string | null;
  regenerate?: boolean;
  /** Logo depois do insert em `protocolos`, ANTES da recomendação (que demora): quem chama
   *  registra que a rotina já está na conta (a retomada da compra não grava de novo). */
  aoGravar?: () => unknown;
  /** Quando a geração COMEÇOU (01/dez/2026). O banco não deixa uma rotina gerada antes da mais
   *  recente da conta virar a atual (gatilho protocolos_trava). */
  geradoEm?: string | null;
}) {
  // `dicas` é `text[]`: a IA às vezes devolve o cronograma como objeto ({ semana_1_2: '…' }) ou
  // lista. Sem converter, o insert falhava, a tabela ficava vazia e a Rotina caía no fallback do
  // store com o objeto → `parseCronograma` quebrava (erro_tela "undefined is not a function",
  // stack em `erros_app`, 01/dez/2026).
  const dicas = [
    textoDaDica(data.introduction_warnings),
    textoDaDica(data.expected_timeline?.two_weeks),
    textoDaDica(data.expected_timeline?.one_month),
    textoDaDica(data.expected_timeline?.three_months),
    textoDaDica(data.introduction_schedule),
  ];

  const { error: erroRotina } = await supabase.from('protocolos').insert({
    user_id: userId,
    skin_scan_id: skinScanId ?? null,
    rotina_am: data.morning,
    rotina_pm: data.night,
    dicas,
    updated_at: new Date().toISOString(), // linha nova é inequivocamente a mais recente
    ...(geradoEm ? { gerado_em: geradoEm } : {}),
  });
  if (erroRotina) throw erroRotina;
  try { await aoGravar?.(); } catch (e) { console.warn('[generateProtocol] aoGravar falhou:', e); }
  // Pós-compra v2 (lib/filaProdutosCasa.ts): com a rotina base gravada, os produtos de casa que
  // esperavam por ela (ex-convidada que assinou) vão para o lote agora. Sem fila, não faz nada.
  void import('./filaProdutosCasa').then((m) => m.tentarEnviarFila(userId)).catch(() => {});

  // Encadeia a recomendação de produtos reais. A função é auto-guardada
  // (gera só no primeiro scan), então é seguro chamar sempre. Roda aqui —
  // depois do insert do protocolo — porque `recomendar-produtos` lê o
  // protocolo no banco. Falha aqui não pode quebrar o fluxo do protocolo.
  try {
    // A função exige a sessão e usa a conta do token (08/nov/2026). Sem sessão (não deveria
    // acontecer aqui, logo após o cadastro), a recomendação fica para a aba Produtos.
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      console.error('[generateProtocol] recomendar-produtos: sem sessão, não chamada');
      return;
    }
    const recRes = await fetchComTeto(
      'https://utpljvwmeyeqwrfulbfr.supabase.co/functions/v1/recomendar-produtos',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': ANON_KEY,
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ user_id: userId, scan_id: skinScanId ?? null, regenerate: regenerate ?? false, idioma }),
      },
      90_000,
      fetchComSessao,
    );
    // Continua NÃO bloqueante (regra mantida) — só deixa de ser invisível. O `catch`
    // abaixo só pega erro de rede: um 409 ("protocolo ainda não disponível") ou um 500
    // são respostas bem-sucedidas para o fetch e passavam reto, sem log nem retry.
    // 409 aqui significa que o insert em `protocolos` não landou antes desta chamada.
    if (!recRes.ok) {
      const body = await recRes.text().catch(() => '');
      console.error('[generateProtocol] recomendar-produtos HTTP', recRes.status, body.slice(0, 300));
    }
  } catch (recErr) {
    console.error('[generateProtocol] recomendar-produtos falhou (rede, não bloqueante):', recErr);
  }
}

export async function generateAndSaveProtocol({
  scanResult,
  onboardingData,
  skinScanId,
  userId,
  regenerate,
  onSuccess,
  onFinally,
  aoGravar,
  geradoEm,
}: {
  scanResult: ScanResult;
  onboardingData: OnboardingData;
  skinScanId: string | null;
  userId: string;
  regenerate?: boolean;
  onSuccess: (result: ProtocolResult) => void;
  onFinally: () => void;
  aoGravar?: () => unknown;
  /** Quando a geração começou; sem ele, agora (antes de chamar a IA). */
  geradoEm?: string | null;
}): Promise<boolean> {
  try {
    const comecou = geradoEm ?? new Date().toISOString();
    const data = await fetchProtocol(scanResult, onboardingData);
    if (!data) return false;
    onSuccess(data);
    await saveProtocol({ data, userId, skinScanId, regenerate, aoGravar, geradoEm: comecou });
    return true;
  } catch (err) {
    console.error('[generateProtocol] Unexpected error:', err);
    return false;
  } finally {
    onFinally();
  }
}
