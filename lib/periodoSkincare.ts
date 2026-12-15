// Período do skincare (1.71, 14/dez/2026): qual período o app mostra agora e o horário
// ideal de cada um. Sem dependências, para o teste em Deno (`periodoSkincare_test.ts`).
// Reexportado por `lib/concluirSkincare.ts`. Nada aqui trava o skincare: desde a 1.71 os
// dois períodos podem ser feitos a qualquer hora.

export type Periodo = 'am' | 'pm';

/**
 * Horário IDEAL do período (não trava mais nada desde a 1.71, 14/dez/2026). A manhã vai do
 * horário dela até o horário da noite; a noite vai do horário dela até as 04:00 (a virada da
 * sessão-do-dia). Horários em minutos do dia. Fora dele, o skincare pode ser feito do mesmo
 * jeito: serve só para o aviso leve da noite antecipada e para o `fora_do_horario` do
 * `skincare_iniciado`.
 */
export function janelaDoSkincare(periodo: Periodo, agora: Date, amTime: number, pmTime: number): boolean {
  const t = agora.getHours() * 60 + agora.getMinutes();
  return periodo === 'am' ? t >= amTime && t < pmTime : t >= pmTime || t < 4 * 60;
}

/** Virada do período mostrado (1.71): das 04:00 às 17:00, manhã; das 17:00 às 04:00, noite. */
const VIRADA_MANHA_MIN = 4 * 60;
const VIRADA_NOITE_MIN = 17 * 60;

/**
 * O período que o app mostra agora (aba Rotina e herói da home), independente dos horários
 * dela: das 04:00 às 17:00, manhã; das 17:00 às 04:00, noite. Os dois seguem disponíveis.
 */
export function periodoDoMomento(agora: Date): Periodo {
  const t = agora.getHours() * 60 + agora.getMinutes();
  return t >= VIRADA_MANHA_MIN && t < VIRADA_NOITE_MIN ? 'am' : 'pm';
}

/** Rotina da noite antes do horário da noite dela (entre 04:00 e o horário): aviso leve. */
export function noiteAntesDoHorario(periodo: Periodo, agora: Date, pmTime: number): boolean {
  const t = agora.getHours() * 60 + agora.getMinutes();
  return periodo === 'pm' && t >= VIRADA_MANHA_MIN && t < pmTime;
}

/**
 * Próximo lembrete (balão 2 do tutorial da Home, `lib/tutorialHomeV2.ts`): o primeiro horário
 * (manhã ou noite) depois de agora cujo período ainda não foi feito hoje; passou dos dois, a manhã de amanhã.
 */
export function proximoLembrete(info: { amTime: number; pmTime: number; feitaAm: boolean; feitaPm: boolean }, agora: Date): { periodo: Periodo; minutos: number } {
  const t = agora.getHours() * 60 + agora.getMinutes();
  const ordem: { periodo: Periodo; minutos: number; feita: boolean }[] = [
    { periodo: 'am' as Periodo, minutos: info.amTime, feita: info.feitaAm },
    { periodo: 'pm' as Periodo, minutos: info.pmTime, feita: info.feitaPm },
  ].sort((a, b) => a.minutos - b.minutos);
  const hoje = ordem.find((o) => o.minutos > t && !o.feita);
  if (hoje) return { periodo: hoje.periodo, minutos: hoje.minutos };
  return { periodo: 'am', minutos: info.amTime };
}
