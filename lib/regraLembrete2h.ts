// ─────────────────────────────────────────────────────────────────────────────
// Regras do lembrete de 2 h depois da compra (1.72, 18/dez/2026), puras e testadas em
// lib/regraLembrete2h_test.ts. Quem agenda e cancela de verdade é lib/lembrete2h.ts.
//
// O modo da rotina é escolhido DEPOIS da compra, e a conta costuma nascer no fim do pós-compra:
//   • o lembrete é agendado sem modo e troca de texto quando ela escolhe, sem mudar a hora;
//   • "uma vez por conta" e "já fez skincare" são conferidos na compra (se há conta) e de novo
//     quando a conta aparece.
// ─────────────────────────────────────────────────────────────────────────────

// O mesmo de lib/modoRotina.ts, repetido para o teste não carregar o app inteiro.
type ModoRotina = 'casa' | 'misto' | 'zero';

export const ID_LEMBRETE_2H = 'niks-lembrete-2h';
export const TIPO_LEMBRETE_2H = 'lembrete_2h';
export const DUAS_HORAS_MS = 2 * 60 * 60 * 1000;

export type ModoLembrete = ModoRotina | null;
export type MotivoCancelamento =
  | 'skincare_iniciado' | 'ja_fez_skincare' | 'ja_recebeu' | 'outra_conta' | 'saiu_da_conta' | 'conta_apagada';

export type RegistroLembrete = {
  /** Conta dona do lembrete; null enquanto ela não criou (ou não foi conferida). */
  uid: string | null;
  /** Hora do disparo (ms). Não muda quando o modo muda. */
  disparaEm: number;
  modo: ModoLembrete;
  cancelado: boolean;
};

export type EstadoLembrete2h = {
  v: 1;
  registro: RegistroLembrete | null;
  /** Contas que já tiveram o lembrete neste aparelho: nunca mais. */
  contas: string[];
  /** Contas que já começaram um skincare neste aparelho. */
  comecaram: string[];
};

export const estadoVazio = (): EstadoLembrete2h => ({ v: 1, registro: null, contas: [], comecaram: [] });

const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Lê o que está gravado no aparelho. Qualquer coisa estranha vira vazio. */
export function lerEstado(json: string | null): EstadoLembrete2h {
  if (!json) return estadoVazio();
  try {
    const o = JSON.parse(json);
    if (o?.v !== 1) return estadoVazio();
    const r = o.registro;
    const registro: RegistroLembrete | null = r && Number.isFinite(r.disparaEm)
      ? {
        uid: typeof r.uid === 'string' ? r.uid : null,
        disparaEm: r.disparaEm,
        modo: r.modo === 'casa' || r.modo === 'misto' || r.modo === 'zero' ? r.modo : null,
        cancelado: r.cancelado === true,
      }
      : null;
    return { v: 1, registro, contas: textos(o.contas), comecaram: textos(o.comecaram) };
  } catch {
    return estadoVazio();
  }
}

export const somar = (lista: string[], uid: string): string[] => (lista.includes(uid) ? lista : [...lista, uid]);

/** Ainda vai disparar? */
export const pendente = (r: RegistroLembrete | null, agora: number): r is RegistroLembrete =>
  !!r && !r.cancelado && r.disparaEm > agora;

/** Segundos até o disparo (mínimo 1, o que o iOS aceita). */
export const segundosAte = (disparaEm: number, agora: number): number =>
  Math.max(1, Math.round((disparaEm - agora) / 1000));

/** Só o modo "do zero" tem texto e destino próprios; casa, misto e sem modo são iguais. */
export const ehDoZero = (modo: unknown): boolean => modo === 'zero';

/** Tela aberta no toque. Nunca a sessão de skincare. */
export const rotaDoLembrete = (modo: unknown): '/home' | '/protocolo' => (ehDoZero(modo) ? '/protocolo' : '/home');

/** Como o modo vai para o Mixpanel. */
export const modoParaEvento = (modo: ModoLembrete): ModoRotina | 'sem_modo' => modo ?? 'sem_modo';

/**
 * Na compra: agenda? `jaFez` null = não deu para saber (sem rede): agenda e confere de novo
 * quando a sessão aparecer (o registro fica sem conta).
 */
export function deveAgendar(p: {
  permitida: boolean; uid: string | null; jaFez: boolean | null; estado: EstadoLembrete2h;
}): boolean {
  if (!p.permitida) return false;
  if (p.uid) return !p.estado.contas.includes(p.uid) && !p.estado.comecaram.includes(p.uid) && p.jaFez !== true;
  // Sem conta: um lembrete que ainda não é de ninguém é desta mesma pessoa.
  return !(p.estado.registro && p.estado.registro.uid === null);
}

export type AcaoConta = { tipo: 'nada' } | { tipo: 'ligar' } | { tipo: 'cancelar'; motivo: MotivoCancelamento };

/** Precisa consultar o servidor quando esta conta aparece? */
export const precisaConferirConta = (estado: EstadoLembrete2h, uid: string): boolean =>
  !!estado.registro && estado.registro.uid !== uid;

/** A conta apareceu (cadastro, login ou reabertura): o lembrete agendado vale para ela? */
export function aoAparecerConta(estado: EstadoLembrete2h, uid: string, jaFez: boolean | null): AcaoConta {
  const r = estado.registro;
  if (!r || r.uid === uid || r.cancelado) return { tipo: 'nada' };
  if (r.uid !== null) return { tipo: 'cancelar', motivo: 'outra_conta' };
  if (estado.contas.includes(uid)) return { tipo: 'cancelar', motivo: 'ja_recebeu' };
  if (jaFez === true || estado.comecaram.includes(uid)) return { tipo: 'cancelar', motivo: 'ja_fez_skincare' };
  return jaFez === null ? { tipo: 'nada' } : { tipo: 'ligar' };
}
