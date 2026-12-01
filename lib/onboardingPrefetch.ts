import { useAppStore, ScanResult, ProtocolResult, OnboardingData } from '../store/onboarding';
import { fetchProtocol, saveProtocol, generateAndSaveProtocol } from './generateProtocol';
import { idioma } from './i18n';
import { chamarAnaliseRapida, escolherPontoForte, escolherProblema, ultimoErroAnaliseRapida, type AnaliseRapida } from './analiseRapida';
import { atualizarCompraPendente } from './compraPendente';
import { fetchComTeto } from './esperaDaRotina';

// Chamadas de IA do ONBOARDING (06/nov/2026 — a análise completa só depois da compra):
//   • ANTES da compra, só a ANÁLISE RÁPIDA (`analise-rapida`, `lib/analiseRapida.ts`) →
//     assim que a foto chega: a intensidade de cada problema que ela marcou em "O que mais
//     te incomoda" e a idade da pele — o que a carta usa. Barata (~US$ 0,002);
//   • DEPOIS da compra confirmada (`iniciarAnaliseCompleta`, chamada pelo paywall ou pela
//     retomada em `app/index.tsx`):
//       – relatório (`analyze-skin`) com a foto + a ÂNCORA da carta (o problema escolhido,
//         a intensidade, a região e a idade), para o relatório não contradizer a carta;
//       – rotina (`generate-protocol`) → assim que o relatório chega.
//     Os dois vão para o registro da compra pendente (`lib/compraPendente.ts`) e são
//     gravados na conta pela tela de espera (`(onboarding)/loading-rotina`).
//   • O antes/depois (`generate-skin-preview`) NÃO roda mais no onboarding (06/nov/2026,
//     aprovado pelo produto): nenhuma tela do fluxo mostrava a imagem, e era a chamada mais
//     cara (~US$ 0,05 e ~34 s). A função continua no ar para versões antigas.
// Motivo: ~93% de quem faz o scan não compra (1–6/nov/2026: 484 análises × 23 contas).
//
// Função de MÓDULO (padrão do `regenerateProtocolInApp`): as chamadas sobrevivem à troca
// de tela. Cada job tem uma CHAVE:
//   • mesma chave → devolve o job existente (guarda contra chamada dupla);
//   • chave mudou → descarta o job e dispara de novo. Resultado de job descartado
//     nunca é escrito (`job === atual`).
// A chave da análise rápida é a foto + os problemas marcados; a do relatório, só a foto
// (foto nova = retake → análise nova). A rotina é o relatório + o onboarding (menos os
// horários, que a função não lê).

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

type Job<T> = {
  key: string;
  status: 'running' | 'ok' | 'failed';
  result: T | null;
  promise: Promise<T | null>;
};

let rapidaJob: Job<AnaliseRapida> | null = null;
let reportJob: Job<ScanResult> | null = null;
let protocolJob: Job<ProtocolResult> | null = null;

// A análise completa e a rotina só rodam depois que a compra é confirmada.
let completaLiberada = false;

// ── Chaves ───────────────────────────────────────────────────────────────────

// Id estável por OBJETO de relatório: a chave da rotina diz "gerada a partir DESTE
// relatório" — o mesmo objeto que está em `scanResult` e que a tela de espera grava.
const scanIds = new WeakMap<object, number>();
let scanSeq = 0;
function scanId(r: ScanResult) {
  let id = scanIds.get(r);
  if (id == null) { id = ++scanSeq; scanIds.set(r, id); }
  return id;
}

function idadeFrom(birthdayVal: string | null): number | null {
  if (!birthdayVal) return null;
  const asNum = Number(birthdayVal);
  if (!isNaN(asNum) && asNum > 0 && asNum < 120) return asNum;
  const d = new Date(birthdayVal);
  if (!isNaN(d.getTime())) return Math.floor((Date.now() - d.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  return null;
}

// O `skinProfile` exato que vai à `analyze-skin`.
function skinProfileOf(o: OnboardingData) {
  return {
    skin_type: o.skin_type,
    concerns: o.concerns,
    genero: o.genero,
    idade: idadeFrom(o.birthday),
    sun_exposure: o.sun_exposure,
    hydration: o.hydration,
    sleep: o.sleep,
    // 10/nov/2026: gestação, alergia e protetor solar. A `analyze-skin` usa nas regras de
    // segurança das recomendações; a versão antiga da função ignora os campos.
    pregnancy_status: o.pregnancy_status ?? null,
    allergy_type: o.allergy_type ?? null,
    allergy_description: o.allergy_description ?? null,
    sunscreen: o.sunscreen ?? null,
  };
}

function photoOf() {
  const { skinImageBase64, skinImageUri } = useAppStore.getState();
  return skinImageBase64 && skinImageUri ? { base64: skinImageBase64, uri: skinImageUri } : null;
}

const rapidaKeyOf = (photoUri: string, concerns: readonly string[]) => `${photoUri}|${concerns.join(',')}`;
const reportKeyOf = (photoUri: string) => photoUri;

// Os horários vêm DEPOIS e a `generate-protocol` não os lê: fora da chave, senão escolher o
// horário jogaria fora a rotina já pronta.
function protocolKeyOf(scanResult: ScanResult, o: OnboardingData) {
  const { rotina_manha_horario, rotina_noite_horario, rotina_fuso, ...rest } = o;
  return `${scanId(scanResult)}|${JSON.stringify(rest)}`;
}

/** A âncora das cartas para a `analyze-skin`: o problema que a carta de alerta mostrou (com a
 *  intensidade e a região que a foto mostrou), a idade da pele e — desde 06/nov/2026 — o
 *  ponto forte da Carta 1 (`ponto_forte`, que o relatório não pode virar problema principal;
 *  a `analyze-skin` anterior ignora o campo). Sem análise rápida → null. */
function ancoraDaCarta() {
  const { analiseRapida, onboarding } = useAppStore.getState();
  if (!analiseRapida?.foto_valida) return null;
  const p = escolherProblema(analiseRapida, onboarding.concerns);
  if (!p) return null;
  const forte = escolherPontoForte(analiseRapida, onboarding.concerns, p.problema);
  return {
    idade_pele: analiseRapida.idade_pele, problema: p.problema, intensidade: p.intensidade, regiao: p.regiao,
    ...(forte ? { ponto_forte: forte.problema } : {}),
  };
}

// ── Chamadas ─────────────────────────────────────────────────────────────────

// Relatório: 1 chamada + 2 retentativas, 2 s entre elas (era o `runAnalysis` do loading).
// `lados` (10/nov/2026): as fotos de lado do giro (0 a 2). Com elas, vão também em
// `imagesBase64` + `scanLayout: 'turns_v1'`; a frente segue em `imageBase64`, então uma
// `analyze-skin` antiga (sem suporte a lados) analisa só a frente, como antes.
async function callAnalyzeSkin(base64: string, lados: string[], o: OnboardingData, ancora: ReturnType<typeof ancoraDaCarta>, retry = 0): Promise<ScanResult | null> {
  try {
    // Limite de 120 s (18/nov/2026; o pior caso medido foi 115 s, em 16/out): uma chamada
    // pendurada vira erro, e o retry abaixo (ou a tela de espera) tenta de novo.
    const response = await fetchComTeto(`${SUPABASE_URL}/functions/v1/analyze-skin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'apikey': SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        idioma,
        imageBase64: base64,
        ...(lados.length ? { imagesBase64: [base64, ...lados.slice(0, 2)], scanLayout: 'turns_v1' } : {}),
        skinProfile: skinProfileOf(o),
        ...(ancora ? { analiseRapida: ancora } : {}),
      }),
    }, 120_000);
    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(JSON.stringify(errBody));
    }
    return (await response.json()) as ScanResult;
  } catch (err) {
    if (retry < 2) {
      await new Promise((r) => setTimeout(r, 2000));
      return callAnalyzeSkin(base64, lados, o, ancora, retry + 1);
    }
    console.warn('[onboardingPrefetch] analyze-skin falhou:', err);
    lastReportError = (err as any)?.message ?? 'unknown';
    return null;
  }
}
let lastReportError = 'unknown';

function startRapida(key: string, photo: { uri: string; base64: string }, concerns: readonly string[]) {
  const job: Job<AnaliseRapida> = { key, status: 'running', result: null, promise: null as any };
  job.promise = (chamarAnaliseRapida(photo, concerns)
  ).then((r) => {
    job.status = r ? 'ok' : 'failed';
    job.result = r;
    if (r && rapidaJob === job) useAppStore.getState().setAnaliseRapida(r);
    return r;
  });
  rapidaJob = job;
  return job;
}

function startReport(key: string, base64: string, o: OnboardingData) {
  const job: Job<ScanResult> = { key, status: 'running', result: null, promise: null as any };
  // Só aqui (análise completa, depois da compra) as fotos de lado saem do aparelho.
  job.promise = callAnalyzeSkin(base64, useAppStore.getState().skinLadosBase64, o, ancoraDaCarta()).then((r) => {
    job.status = r ? 'ok' : 'failed';
    job.result = r;
    if (r && reportJob === job) {
      // Scan novo dentro do app: o relatório fica no registro da compra, sem trocar o de lá.
      if (useAppStore.getState().scanSource === 'onboarding') useAppStore.getState().setScanResult(r, key);
      void atualizarCompraPendente({ relatorio: r });
      sync(); // relatório pronto → a rotina já pode sair
    }
    return r;
  });
  reportJob = job;
  return job;
}

function startProtocol(key: string, scanResult: ScanResult, o: OnboardingData) {
  const job: Job<ProtocolResult> = { key, status: 'running', result: null, promise: null as any };
  job.promise = fetchProtocol(scanResult, o)
    .catch((e) => { console.warn('[onboardingPrefetch] generate-protocol falhou:', e); return null; })
    .then((p) => {
      job.status = p ? 'ok' : 'failed';
      job.result = p;
      if (p && protocolJob === job) {
        useAppStore.getState().setPrefetchedProtocol({ key, result: p });
        void atualizarCompraPendente({ rotina: p });
      }
      return p;
    });
  protocolJob = job;
  return job;
}

// Confere as chaves contra o estado atual: descarta o que ficou velho e dispara o que já
// pode rodar. Idempotente — chamar à toa não gera chamada nova.
export function syncOnboardingPrefetch() {
  sync();
}

// Fechado quando a conta foi salva (a rotina passou a ser da conta). Reabre quando a foto
// some do store — o `reset()` do logout —, ou seja, num onboarding novo.
let closed = false;

function sync() {
  const s = useAppStore.getState();
  if (closed) return;
  if (s.scanSource !== 'onboarding') return; // scan de dentro do app: nunca
  const photo = photoOf();

  // Análise rápida — assim que há foto. Os problemas marcados vêm antes do scan.
  const rapidaKey = photo ? rapidaKeyOf(photo.uri, s.onboarding.concerns) : null;
  if (rapidaJob && rapidaJob.key !== rapidaKey) rapidaJob = null;
  if (photo && rapidaKey && !rapidaJob) startRapida(rapidaKey, photo, s.onboarding.concerns);

  // Daqui para baixo, só depois da compra confirmada.
  if (!completaLiberada) return;

  // Relatório — com a foto (e a âncora da carta, se a análise rápida já chegou).
  const reportKey = photo ? reportKeyOf(photo.uri) : null;
  if (reportJob && reportJob.key !== reportKey) reportJob = null;
  if (photo && reportKey && !reportJob && !(s.scanResult && s.scanImageUri === reportKey)) startReport(reportKey, photo.base64, s.onboarding);

  // Rotina — relatório pronto (do job ou já no store, ex.: retomada).
  const report = (reportJob?.status === 'ok' ? reportJob.result : null) ?? s.scanResult;
  const protocolKey = report ? protocolKeyOf(report, s.onboarding) : null;
  if (protocolJob && protocolJob.key !== protocolKey) {
    protocolJob = null;
    if (s.prefetchedProtocol && s.prefetchedProtocol.key !== protocolKey) s.setPrefetchedProtocol(null);
  }
  if (report && protocolKey && !protocolJob && s.prefetchedProtocol?.key !== protocolKey) startProtocol(protocolKey, report, s.onboarding);
}

// Ela voltou e mudou uma resposta (ou a foto): reconfere as chaves. Espera 600 ms para
// toques seguidos numa tela de escolha e a digitação da alergia não dispararem várias
// chamadas. Um único ponto de escuta — tela nova de pergunta não precisa lembrar disto.
let syncTimer: ReturnType<typeof setTimeout> | null = null;
useAppStore.subscribe((s, prev) => {
  if (s.onboarding === prev.onboarding && s.skinImageUri === prev.skinImageUri && s.scanSource === prev.scanSource) return;
  if (!s.skinImageUri) { closed = false; completaLiberada = false; }
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncTimer = null; sync(); }, 600);
});

// ── Consumidores ─────────────────────────────────────────────────────────────

/** Loading da foto (`analisando-foto`): aguarda a análise rápida já em andamento. Sem job
 *  para a foto atual, ou o de fundo falhou, dispara de novo. `error` = motivo da última falha
 *  (Mixpanel `scan_failed`). */
export async function aguardarAnaliseRapida(): Promise<{ result: AnaliseRapida | null; error: string }> {
  const photo = photoOf();
  if (!photo) return { result: null, error: 'sem foto' };
  const { onboarding } = useAppStore.getState();
  const key = rapidaKeyOf(photo.uri, onboarding.concerns);
  let job = rapidaJob && rapidaJob.key === key && rapidaJob.status !== 'failed' ? rapidaJob : null;
  const herdado = !!job;
  if (!job) job = startRapida(key, photo, onboarding.concerns);
  let result = await job.promise;
  if (!result && herdado && rapidaJob === job) result = await startRapida(key, photo, onboarding.concerns).promise;
  return { result, error: ultimoErroAnaliseRapida() };
}

/** Compra confirmada (paywall) ou retomada (`app/index.tsx`): libera e dispara a análise
 *  completa e, em seguida, a rotina. Idempotente. */
export function iniciarAnaliseCompleta() {
  completaLiberada = true;
  closed = false;
  sync();
}

/** Retomada (`app/index.tsx`): a análise rápida do registro vale para a foto restaurada —
 *  não chama a `analise-rapida` de novo. Chamar DEPOIS de restaurar o store. */
export function usarAnaliseRapidaRestaurada(r: AnaliseRapida) {
  const photo = photoOf();
  if (!photo) return;
  const key = rapidaKeyOf(photo.uri, useAppStore.getState().onboarding.concerns);
  rapidaJob = { key, status: 'ok', result: r, promise: Promise.resolve(r) };
}

/** Retomada (`app/index.tsx`): a rotina que já tinha sido gerada antes de o app fechar (no
 *  registro da compra pendente) vale para o relatório restaurado — não gera de novo. */
export function usarRotinaRestaurada(rotina: ProtocolResult) {
  const { scanResult, onboarding, setPrefetchedProtocol } = useAppStore.getState();
  if (scanResult) setPrefetchedProtocol({ key: protocolKeyOf(scanResult, onboarding), result: rotina });
}

/** Tela de espera: aguarda o relatório completo (dispara de novo se falhou). null = falhou
 *  nas tentativas. */
export async function aguardarAnaliseCompleta(): Promise<ScanResult | null> {
  iniciarAnaliseCompleta();
  const { scanResult, scanImageUri } = useAppStore.getState();
  const photo = photoOf();
  if (scanResult && (!photo || scanImageUri === photo.uri)) return scanResult;
  if (!photo) return null;
  const key = reportKeyOf(photo.uri);
  let job = reportJob && reportJob.key === key && reportJob.status !== 'failed' ? reportJob : null;
  const herdado = !!job;
  if (!job) job = startReport(key, photo.base64, useAppStore.getState().onboarding);
  let result = await job.promise;
  if (!result && herdado && reportJob === job) result = await startReport(key, photo.base64, useAppStore.getState().onboarding).promise;
  return result;
}

/** Compatibilidade (tela antiga `(scan)/loading.tsx`, fora do fluxo): o relatório completo. */
export async function awaitSkinReport(): Promise<{ result: ScanResult | null; error: string }> {
  const result = await aguardarAnaliseCompleta();
  return { result, error: lastReportError };
}

/** O antes/depois saiu do onboarding (06/nov/2026). Mantida para a tela antiga
 *  `(scan)/loading.tsx` (fora do fluxo) compilar; não chama nada. */
export function ensureSkinPreview() {}

/** A rotina para o relatório e as respostas de AGORA. Sem relatório (antes da compra) →
 *  null. Sem job (ou o de fundo falhou) → dispara. */
export async function awaitRoutine(): Promise<ProtocolResult | null> {
  const { scanResult, onboarding, prefetchedProtocol } = useAppStore.getState();
  if (!scanResult) return null;
  const key = protocolKeyOf(scanResult, onboarding);
  if (prefetchedProtocol?.key === key) return prefetchedProtocol.result;
  let job = protocolJob && protocolJob.key === key && protocolJob.status !== 'failed' ? protocolJob : null;
  if (!job) job = startProtocol(key, scanResult, onboarding);
  return job.promise;
}

// Tela de espera: grava a rotina e encadeia `recomendar-produtos`, agora com o user_id.
// Rotina pré-gerada com a MESMA chave (relatório + respostas de agora) → só grava.
// Ainda em andamento → aguarda. Faltando, velha ou falha → gera como sempre
// (`generateAndSaveProtocol`, mesmas tentativas). Termina quando a rotina foi gravada
// (ou falhou de vez).
export async function saveOnboardingProtocol({
  scanResult,
  onboardingData,
  userId,
  skinScanId,
  onSuccess,
  onFinally,
  aoGravar,
  geradoEm,
}: {
  scanResult: ScanResult;
  onboardingData: OnboardingData;
  userId: string;
  skinScanId: string | null;
  onSuccess: (result: ProtocolResult) => void;
  onFinally: () => void;
  /** Rotina gravada em `protocolos` (antes da recomendação). */
  aoGravar?: () => unknown;
  /** Quando a rotina foi gerada (a pré-gerada é da hora da compra). Ver saveProtocol. */
  geradoEm?: string | null;
}) {
  const key = protocolKeyOf(scanResult, onboardingData);
  let ready: ProtocolResult | null = null;
  try {
    const stored = useAppStore.getState().prefetchedProtocol;
    if (stored?.key === key) ready = stored.result;
    else if (protocolJob?.key === key && protocolJob.status === 'running') ready = await protocolJob.promise;
  } catch {
    ready = null;
  }
  clearOnboardingPrefetch(); // a partir daqui a rotina é da conta
  closed = true;

  // Não salvou: quem chamou precisa saber, para tentar de novo. A rotina já gerada fica
  // guardada, e a próxima tentativa só grava, sem pagar a IA outra vez.
  const guardar = (result: ProtocolResult | null) => {
    if (result) useAppStore.getState().setPrefetchedProtocol({ key, result });
  };

  // 1.64 (3): `regenerate: true` — a rotina do onboarding é a nova ideal da conta, então as
  // recomendações são refeitas para ELA. Antes, quem refazia o onboarding e entrava numa conta
  // antiga ficava com a rotina nova e os produtos da rotina anterior (a função devolvia a
  // recomendação já salva). Conta nova: não muda nada (não há recomendação salva).
  if (!ready) {
    let gerada = null as ProtocolResult | null;
    const salvou = await generateAndSaveProtocol({
      scanResult, onboardingData, skinScanId, userId, onFinally, aoGravar, regenerate: true, geradoEm,
      onSuccess: (r) => { gerada = r; onSuccess(r); },
    });
    if (!salvou) {
      guardar(gerada);
      throw new Error('rotina não foi salva');
    }
    return;
  }
  try {
    onSuccess(ready);
    await saveProtocol({ data: ready, userId, skinScanId, aoGravar, regenerate: true, geradoEm });
  } catch (err) {
    console.error('[onboardingPrefetch] falha ao gravar a rotina pré-gerada:', err);
    guardar(ready);
    throw err;
  } finally {
    onFinally();
  }
}

// Descarta os jobs (resultados atrasados deixam de ser escritos).
export function clearOnboardingPrefetch() {
  rapidaJob = null;
  reportJob = null;
  protocolJob = null;
  completaLiberada = false;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  useAppStore.getState().setPrefetchedProtocol(null);
}
