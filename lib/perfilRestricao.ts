// ─────────────────────────────────────────────────────────────────────────────
// Mudança do perfil no "Editar perfil": ficou mais restritiva, menos restritiva ou neutra?
// (decisão do Felipe, 09/dez/2026)
//   · MAIS restritiva (gestação, tentante, amamentando, isotretinoína, pele sensível ou reação
//     nova) → a rotina é refeita SEM perguntar, e o app mostra o que saiu e por quê.
//   · MENOS restritiva ou outra resposta mudou → o app só pergunta se ela quer refazer.
// Se houver as duas coisas ao mesmo tempo, vale a mais restritiva (segurança primeiro).
// Perfil incompleto (sem gestação e sem queixas) conta como gestante (regra do banco,
// `perfil_seguranca`): sair dele para "Nenhuma das opções" é ficar MENOS restritiva.
// Sem imports: roda no Deno (perfilRestricao_test.ts).
// ─────────────────────────────────────────────────────────────────────────────

export type PerfilSeguranca = {
  pregnancy_status: string | null;
  concerns: readonly string[] | null;
  isotretinoina: boolean | null;
  allergy_type: string | null;        // 'none' | 'sensitive' | 'reaction' | null
  allergy_description: string | null; // texto livre: qual ativo ou produto causou
};

export type MotivoRestricao = 'gestacao' | 'tentante' | 'amamentando' | 'isotretinoina' | 'sensivel' | 'reacao';
export type Mudanca =
  | { tipo: 'mais_restritiva'; motivos: MotivoRestricao[] }
  | { tipo: 'menos_restritiva' }
  | { tipo: 'neutra' };

const FASE: Record<string, MotivoRestricao> = { pregnant: 'gestacao', trying: 'tentante', breastfeeding: 'amamentando' };

const incompleto = (p: PerfilSeguranca) =>
  (p.pregnancy_status == null || p.pregnancy_status === '') && !(Array.isArray(p.concerns) && p.concerns.length > 0);

/** A fase de gestação que vale para a segurança (incompleto = gestante, como no banco). */
function fase(p: PerfilSeguranca): MotivoRestricao | null {
  if (p.pregnancy_status && FASE[p.pregnancy_status]) return FASE[p.pregnancy_status];
  return incompleto(p) ? 'gestacao' : null;
}

const normTexto = (s: string | null) =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Ingredientes/produtos citados no texto da reação (separados por vírgula, "e", "/", ";"). */
function itensDaReacao(s: string | null): Set<string> {
  return new Set(normTexto(s).split(/\s*(?:,|;|\/|\be\b|\+)\s*/).map((x) => x.trim()).filter((x) => x.length >= 2));
}

const nivelAlergia = (v: string | null) => (v === 'reaction' ? 2 : v === 'sensitive' ? 1 : 0);

export function classificarMudanca(antes: PerfilSeguranca, depois: PerfilSeguranca): Mudanca {
  const motivos: MotivoRestricao[] = [];
  let menos = false;

  // Gestação: entrar numa fase (ou trocar de fase) é mais restritivo; sair de todas, menos.
  const fa = fase(antes), fd = fase(depois);
  if (fd && fd !== fa) motivos.push(fd);
  else if (fa && !fd) menos = true;

  // Isotretinoína.
  if (depois.isotretinoina === true && antes.isotretinoina !== true) motivos.push('isotretinoina');
  else if (antes.isotretinoina === true && depois.isotretinoina !== true) menos = true;

  // Pele sensível / reação. Reação nova = passou a ter reação, ou citou um ingrediente novo.
  const na = nivelAlergia(antes.allergy_type), nd = nivelAlergia(depois.allergy_type);
  if (nd === 2) {
    const velhos = na === 2 ? itensDaReacao(antes.allergy_description) : new Set<string>();
    const novos = [...itensDaReacao(depois.allergy_description)].filter((x) => !velhos.has(x));
    if (na < 2 || novos.length > 0) motivos.push('reacao');
    else if (velhos.size > itensDaReacao(depois.allergy_description).size) menos = true; // tirou um item
  } else if (nd === 1 && na < 1) {
    motivos.push('sensivel');
  } else if (nd < na) {
    menos = true;
  }

  if (motivos.length) return { tipo: 'mais_restritiva', motivos };
  return menos ? { tipo: 'menos_restritiva' } : { tipo: 'neutra' };
}
