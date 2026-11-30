// Timers de uma tela que morrem com ela. Puro (sem React), para testar no Deno.
//
// Por quê: a animação da `pc-recompensa` só agenda os timers dentro do `.then` de
// `AccessibilityInfo.isReduceMotionEnabled()`. Se a tela desmontar antes da promessa
// resolver, a limpeza do efeito já rodou e os timers agendados depois dela disparavam
// em tela morta (som, vibração, setState). Com a agenda encerrada, `viva()` é falso e
// `depois()` não agenda mais nada.

type Relogio = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

const relogioPadrao: Relogio = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export type AgendaDaTela = {
  /** Agenda `fn` daqui a `ms`; não faz nada se a tela já saiu. */
  depois: (ms: number, fn: () => void) => void;
  /** A tela ainda está montada? Conferir no começo de todo callback assíncrono. */
  viva: () => boolean;
  /** Na limpeza do efeito: cancela o que estava agendado e bloqueia agendamentos novos. */
  encerrar: () => void;
};

export function criarAgendaDaTela(relogio: Relogio = relogioPadrao): AgendaDaTela {
  let viva = true;
  const ids: unknown[] = [];
  return {
    depois(ms, fn) {
      if (!viva) return;
      ids.push(relogio.setTimeout(() => { if (viva) fn(); }, ms));
    },
    viva: () => viva,
    encerrar() {
      viva = false;
      for (const id of ids) relogio.clearTimeout(id);
      ids.length = 0;
    },
  };
}
