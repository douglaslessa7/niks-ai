// ─────────────────────────────────────────────────────────────────────────────
// Lembrete de 2 h depois da compra (1.72, 18/dez/2026): notificação LOCAL, uma vez por conta.
// As regras são puras e testadas: lib/regraLembrete2h.ts.
//
//   • Agenda na compra confirmada (não em "Restaurar compra"), só com a notificação já permitida.
//     Aqui nunca se pede permissão.
//   • Cancela quando ela inicia um skincare, sai da conta ou apaga a conta, e quando a conta que
//     aparece depois da compra já recebeu o lembrete ou já fez skincare (`rotinas_concluidas`).
//   • Mudou o modo da rotina: troca o texto e o destino, mantendo a hora (compra + 2 h).
//   • "Uma vez por conta" fica no aparelho: reinstalar ou trocar de aparelho perde a marca.
//   • Toque: components/ToquePush.tsx (Home, ou aba Rotina no modo zero).
//
// Nada aqui lança nem segura a compra: quem chama usa `void`.
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase';
import { getUserId } from './currentUser';
import { ANDROID_CHANNEL_ID } from './notifications';
import { comTempoMaximo } from './comTempoMaximo';
import { getRoutineHistory } from './routineProgress';
import { trackFora } from './mixpanel/MixpanelProvider';
import { t } from './i18n';
import {
  aoAparecerConta, deveAgendar, DUAS_HORAS_MS, ehDoZero, estadoVazio, ID_LEMBRETE_2H, lerEstado, modoParaEvento,
  pendente, precisaConferirConta, segundosAte, somar, TIPO_LEMBRETE_2H,
  type EstadoLembrete2h, type ModoLembrete, type MotivoCancelamento,
} from './regraLembrete2h';

const CHAVE = 'niks:lembrete_2h_v1';
const CONSULTA_MS = 8_000;

// Uma operação de cada vez: compra, escolha do modo e conta nova leem e regravam o mesmo estado.
let fila: Promise<unknown> = Promise.resolve();
function emFila(rotulo: string, f: () => Promise<void>): Promise<void> {
  const p = fila.then(f).catch((e) => console.warn(`[lembrete2h] ${rotulo}:`, e));
  fila = p;
  return p;
}

const ler = async (): Promise<EstadoLembrete2h> => lerEstado(await AsyncStorage.getItem(CHAVE));
const gravar = (e: EstadoLembrete2h) => AsyncStorage.setItem(CHAVE, JSON.stringify(e));

const permitida = async () => (await Notifications.getPermissionsAsync()).status === 'granted';

/** O mesmo `identifier` substitui o que já estava agendado. */
async function agendarNoSistema(modo: ModoLembrete, disparaEm: number): Promise<void> {
  const zero = ehDoZero(modo);
  await Notifications.scheduleNotificationAsync({
    identifier: ID_LEMBRETE_2H,
    content: {
      title: zero ? t('Sua rotina está pronta ✨') : t('Sua pele dos sonhos começa hoje ✨'),
      body: zero
        ? t('Veja por que cada produto foi escolhido pra sua pele.')
        : t('Seu primeiro skincare leva só 3 minutos. Bora?'),
      sound: 'default',
      data: { type: TIPO_LEMBRETE_2H, modo: modoParaEvento(modo) },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: segundosAte(disparaEm, Date.now()),
      channelId: ANDROID_CHANNEL_ID,
    },
  });
}

/**
 * A conta já concluiu algum skincare? Vale o servidor. Sem resposta, o histórico do aparelho
 * só serve para dizer que sim; senão, null (não deu para saber).
 */
async function jaFezSkincare(uid: string): Promise<boolean | null> {
  try {
    const { data, error } = await comTempoMaximo(
      Promise.resolve(supabase.from('rotinas_concluidas').select('dia').eq('user_id', uid).limit(1)),
      CONSULTA_MS, 'rotinas_concluidas',
    );
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  } catch {
    const h = await getRoutineHistory().catch(() => null);
    return h && Object.keys(h).length > 0 ? true : null;
  }
}

/** O modo já gravado na conta (quem assina de novo pode já ter um). */
async function modoDaConta(uid: string): Promise<ModoLembrete> {
  try {
    const { data } = await comTempoMaximo(
      Promise.resolve(supabase.from('users').select('modo_rotina').eq('id', uid).maybeSingle()), CONSULTA_MS, 'modo_rotina',
    );
    const m = (data as { modo_rotina?: unknown } | null)?.modo_rotina;
    return m === 'casa' || m === 'misto' || m === 'zero' ? m : null;
  } catch {
    return null;
  }
}

async function cancelar(e: EstadoLembrete2h, motivo: MotivoCancelamento): Promise<EstadoLembrete2h> {
  const r = e.registro;
  if (!r || !pendente(r, Date.now())) return e;
  await Notifications.cancelScheduledNotificationAsync(ID_LEMBRETE_2H);
  trackFora('lembrete_2h_cancelado', { motivo, modo: modoParaEvento(r.modo) });
  return { ...e, registro: { ...r, cancelado: true } };
}

/** Compra confirmada agora. */
export function agendarLembrete2h(): Promise<void> {
  const disparaEm = Date.now() + DUAS_HORAS_MS; // conta da compra, não do fim das consultas
  return emFila('não agendou', async () => {
    if (!(await permitida())) return;
    const uid = await getUserId();
    const estado = await ler();
    // Primeiro o que o aparelho já sabe; o servidor só é consultado se ainda puder agendar.
    if (!deveAgendar({ permitida: true, uid, jaFez: null, estado })) return;
    const jaFez = uid ? await jaFezSkincare(uid) : null;
    if (!deveAgendar({ permitida: true, uid, jaFez, estado })) return;
    const modo = uid ? await modoDaConta(uid) : null;
    await agendarNoSistema(modo, disparaEm);
    const dona = jaFez === null ? null : uid; // não conferiu: confere quando a sessão aparecer
    await gravar({
      ...estado,
      registro: { uid: dona, disparaEm, modo, cancelado: false },
      contas: dona ? somar(estado.contas, dona) : estado.contas,
    });
    trackFora('lembrete_2h_agendado', { modo: modoParaEvento(modo), minutos: DUAS_HORAS_MS / 60_000, com_conta: !!uid });
  });
}

/** Ela escolheu (ou mudou) o modo da rotina: mesmo horário, texto e destino do modo novo. */
export function mudarModoDoLembrete2h(modo: ModoLembrete): Promise<void> {
  return emFila('não trocou o modo', async () => {
    const e = await ler();
    const r = e.registro;
    if (!r || !pendente(r, Date.now()) || r.modo === modo) return;
    await agendarNoSistema(modo, r.disparaEm);
    await gravar({ ...e, registro: { ...r, modo } });
  });
}

/** Começou um skincare: cancela o lembrete e a conta nunca mais recebe. */
export function skincareComecou2h(): Promise<void> {
  return emFila('não cancelou no skincare', async () => {
    const uid = await getUserId();
    let e = await cancelar(await ler(), 'skincare_iniciado');
    if (uid) e = { ...e, comecaram: somar(e.comecaram, uid) };
    await gravar(e);
  });
}

/**
 * Saiu da conta ou apagou: o lembrete era dela. A marca "já teve" da conta fica. Com uma consulta
 * lenta na fila, o logout não espera: segue em 1,5 s e o cancelamento termina sozinho depois.
 */
export function largarLembrete2h(motivo: 'saiu_da_conta' | 'conta_apagada'): Promise<void> {
  const feito = emFila('não cancelou na saída', async () => {
    const e = await cancelar(await ler(), motivo);
    await gravar({ ...e, registro: null });
  });
  return comTempoMaximo(feito, 1_500, 'largarLembrete2h').catch(() => {});
}

function conferirConta(uid: string): Promise<void> {
  return emFila('não conferiu a conta', async () => {
    const e = await ler();
    if (!precisaConferirConta(e, uid)) return;
    const acao = aoAparecerConta(e, uid, await jaFezSkincare(uid));
    if (acao.tipo === 'cancelar') await gravar(await cancelar(e, acao.motivo));
    else if (acao.tipo === 'ligar' && e.registro) {
      await gravar({ ...e, registro: { ...e.registro, uid }, contas: somar(e.contas, uid) });
    }
  });
}

// `setTimeout`: consultar o Supabase de dentro do callback trava a biblioteca de login.
supabase.auth.onAuthStateChange((_, session) => {
  const uid = session?.user?.id;
  if (uid) setTimeout(() => { void conferirConta(uid); }, 0);
});

// ── Só em desenvolvimento ───────────────────────────────────────────────────

/** Agenda para daqui a 1 minuto, ignorando "uma vez por conta". Devolve o que dizer na tela. */
export async function agendarLembrete2hDev(modo: ModoLembrete): Promise<string> {
  if (!__DEV__) return 'só em desenvolvimento';
  let msg = 'Não agendou. Veja o log do Metro.';
  await emFila('teste', async () => {
    if (!(await permitida())) {
      msg = 'Notificação não permitida neste aparelho: o lembrete não é agendado (é a regra). Permita nos Ajustes e tente de novo.';
      return;
    }
    const disparaEm = Date.now() + 60_000;
    const e = await ler().catch(estadoVazio);
    await agendarNoSistema(modo, disparaEm);
    await gravar({ ...e, registro: { uid: await getUserId(), disparaEm, modo, cancelado: false } });
    trackFora('lembrete_2h_agendado', { modo: modoParaEvento(modo), minutos: 1, com_conta: true, teste: true });
    msg = 'Agendado para daqui a 1 minuto. Bloqueie a tela ou saia do app.';
  });
  return msg;
}
