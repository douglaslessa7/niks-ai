// ─────────────────────────────────────────────────────────────────────────────
// "Montamos isso para você porque…" (item 10 da 1.68). Decisão do Felipe (09/dez/2026):
// montado NO APP a partir do perfil e do último scan, sem IA. Esta função só escolhe
// QUAIS motivos aparecem e em que ordem; os textos ficam no componente
// (components/rotina/PorqueRotina.tsx).
//
// Ordem: segurança primeiro (gestação, isotretinoína, reação/sensível, barreira),
// depois tipo de pele, até 2 queixas e os dias alternados. No máximo 5 motivos.
// Perfil incompleto (sem gestação e sem queixas) conta como gestante (regra do banco),
// mas o texto não diz "você está grávida": diz que o perfil não informa.
// Sem imports: roda no Deno (porqueRotina_test.ts).
// ─────────────────────────────────────────────────────────────────────────────

export type EntradaPorque = {
  tipoPele: string | null;              // users.tipo_pele ('Oleosa' | 'Seca' | 'Mista' | 'Normal')
  concerns: readonly string[] | null;   // users.concerns (rótulos do onboarding)
  pregnancy_status: string | null;      // 'pregnant' | 'trying' | 'breastfeeding' | 'none' | null
  isotretinoina: boolean | null;
  allergy_type: string | null;          // 'none' | 'sensitive' | 'reaction' | null
  barreira: string | null;              // skin_scans.full_result.barrier_status
  temAlternado: boolean;                // algum passo da Minha rotina não é todo dia
};

export type MotivoPorque =
  | { tipo: 'gestacao'; fase: 'gestacao' | 'tentante' | 'amamentando' | 'incompleto' }
  | { tipo: 'isotretinoina' }
  | { tipo: 'reacao' }
  | { tipo: 'sensivel' }
  | { tipo: 'barreira' }
  | { tipo: 'pele'; valor: string }
  | { tipo: 'queixa'; valor: string }
  | { tipo: 'alternado' };

const FASE: Record<string, 'gestacao' | 'tentante' | 'amamentando'> = {
  pregnant: 'gestacao', trying: 'tentante', breastfeeding: 'amamentando',
};
const TIPOS_PELE = ['Oleosa', 'Seca', 'Mista', 'Normal'];
const BARREIRA_FRACA = ['levemente_comprometida', 'comprometida', 'severamente_comprometida'];

export function motivosDaRotina(e: EntradaPorque): MotivoPorque[] {
  const m: MotivoPorque[] = [];
  const queixas = (Array.isArray(e.concerns) ? e.concerns : []).filter((c) => typeof c === 'string' && c.trim());

  if (e.pregnancy_status && FASE[e.pregnancy_status]) m.push({ tipo: 'gestacao', fase: FASE[e.pregnancy_status] });
  else if (!e.pregnancy_status && !queixas.length) m.push({ tipo: 'gestacao', fase: 'incompleto' });

  if (e.isotretinoina === true) m.push({ tipo: 'isotretinoina' });
  if (e.allergy_type === 'reaction') m.push({ tipo: 'reacao' });
  else if (e.allergy_type === 'sensitive') m.push({ tipo: 'sensivel' });
  if (e.barreira && BARREIRA_FRACA.includes(e.barreira)) m.push({ tipo: 'barreira' });

  if (e.tipoPele && TIPOS_PELE.includes(e.tipoPele)) m.push({ tipo: 'pele', valor: e.tipoPele });
  for (const q of queixas.filter((q) => q !== 'Outro').slice(0, 2)) m.push({ tipo: 'queixa', valor: q });
  if (e.temAlternado) m.push({ tipo: 'alternado' });

  return m.slice(0, 5);
}
