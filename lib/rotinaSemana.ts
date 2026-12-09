// ─────────────────────────────────────────────────────────────────────────────
// Rotina mais clara (item 9 da 1.68): numeração, contagem do dia e calendário.
// Funções puras (sem banco), testadas em lib/rotinaSemana_test.ts.
//
// · Numeração: só os passos que valem HOJE ganham número (1, 2, 3…), na ordem da
//   rotina. O passo de outro dia aparece sem número, apagado. Assim o número do
//   último passo bate com o contador "k/n" e com "N passos" do herói.
// · Calendário seg–dom: uma linha por passo NÃO diário (ativo alternado), com os
//   dias em que ele vale. Passos diários não entram (seriam 7 bolinhas iguais).
// ─────────────────────────────────────────────────────────────────────────────

/** Formato da coluna `dias` (lib/minhaRotina DIAS_SEMANA), repetido para o teste não puxar o banco. */
export const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;

type ComDias = { dias: string[] | null };

/** O passo é diário? (`dias` vazio/null ou com os 7 dias.) */
export function ehDiario(p: ComDias): boolean {
  if (!p.dias?.length) return true;
  return SEMANA.every((d) => p.dias!.includes(d));
}

/** Vale neste dia? */
export function valeNoDia(p: ComDias, dia: string): boolean {
  return ehDiario(p) || p.dias!.includes(dia);
}

/**
 * Número de cada passo na ordem do dia: posição entre os que valem hoje (1…n), null
 * para o que não vale hoje. Mesmo tamanho e ordem da lista recebida.
 */
export function numerarDoDia(valeHoje: boolean[]): (number | null)[] {
  let n = 0;
  return valeHoje.map((v) => (v ? ++n : null));
}

/** Contador do dia: feitos entre os que valem hoje / total que vale hoje. */
export function contagemDoDia<K>(passos: { key: K; hoje: boolean }[], feitos: K[], rotinaFeita: boolean): { feitos: number; total: number } {
  const hoje = passos.filter((p) => p.hoje);
  const total = hoje.length;
  return { feitos: rotinaFeita ? total : hoje.filter((p) => feitos.includes(p.key)).length, total };
}

export type LinhaSemana = {
  id: string;
  nome: string;
  periodo: 'am' | 'pm';
  /** Um por dia, na ordem SEMANA. */
  dias: boolean[];
};

/**
 * Linhas do calendário: os passos não diários das duas rotinas, manhã antes da noite,
 * na ordem da rotina. Vazio quando todos os passos são diários (o calendário some).
 */
export function linhasDaSemana<P extends ComDias & { id: string }>(
  rotina: { am: P[]; pm: P[] },
  nome: (p: P) => string,
): LinhaSemana[] {
  const linhas: LinhaSemana[] = [];
  for (const periodo of ['am', 'pm'] as const) {
    for (const p of rotina[periodo]) {
      if (ehDiario(p)) continue;
      linhas.push({ id: p.id, nome: nome(p), periodo, dias: SEMANA.map((d) => p.dias!.includes(d)) });
    }
  }
  return linhas;
}
