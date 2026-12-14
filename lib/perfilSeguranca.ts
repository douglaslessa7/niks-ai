// ─────────────────────────────────────────────────────────────────────────────
// Perfil de segurança da conta: FONTE ÚNICA, no app, da regra "perfil incompleto" (14/dez/2026).
//
// Espelha `public.perfil_seguranca(uid)` do banco (migration 20261231140000):
//   incompleto = sem gravidez declarada (null) E sem queixas.
// Para a trava, incompleto conta como gestante (regra 9 do CLAUDE.md).
//
// `faltaGravidez` é a regra do portão "Completar perfil" (decisão do Felipe, 14/dez/2026): sem
// resposta de gravidez, mesmo com queixas. É mais ampla que a da trava de hoje (551 contas têm
// queixas e nenhuma resposta de gravidez, e a trava as trata como não grávidas). A migration
// `20261231310000_trava_sem_gravidez_incompleto` (NÃO aplicada) leva a trava para esta regra;
// aplicada, `perfilIncompleto` passa a ser igual a `faltaGravidez`.
//
// Sem import de app (supabase, store): roda no Deno (`lib/perfilSeguranca_test.ts`).
// ─────────────────────────────────────────────────────────────────────────────

export type LinhaPerfil = {
  pregnancy_status?: string | null;
  concerns?: unknown;
  tipo_pele?: string | null;
  idade?: number | null;
  birthday?: string | null;
  allergy_type?: string | null;
  isotretinoina?: boolean | null;
} | null | undefined;

/** Valor sem resposta: null, undefined, texto vazio ou lista vazia. `false` e `0` SÃO resposta. */
export function respostaVazia(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

const temQueixas = (u: LinhaPerfil) => Array.isArray(u?.concerns) && (u!.concerns as unknown[]).length > 0;

/** Sem resposta de gravidez. */
export function faltaGravidez(u: LinhaPerfil): boolean {
  return respostaVazia(u?.pregnancy_status);
}

/** Mesma regra da trava de hoje: sem gravidez E sem queixas. */
export function perfilIncompleto(u: LinhaPerfil): boolean {
  return faltaGravidez(u) && !temQueixas(u);
}

/** O portão "Completar perfil" abre para esta conta? (assinante; quem chama confere a assinatura) */
export function precisaCompletarPerfil(u: LinhaPerfil): boolean {
  return faltaGravidez(u);
}

// Perguntas do "Completar perfil", na ordem. A gravidez entra sempre que o portão abre; as outras
// só se a conta ainda não tem a resposta. ("Qual ativo causou?" é a continuação da alergia.)
export type PerguntaCompletar = 'gravidez' | 'tipoPele' | 'queixas' | 'idade' | 'alergia' | 'isotretinoina';
export const ORDEM_COMPLETAR: PerguntaCompletar[] = ['gravidez', 'tipoPele', 'queixas', 'idade', 'alergia', 'isotretinoina'];

/** Perguntas que faltam para esta conta, na ordem do fluxo. */
export function perguntasQueFaltam(u: LinhaPerfil): PerguntaCompletar[] {
  const falta: Record<PerguntaCompletar, boolean> = {
    gravidez: true,
    tipoPele: respostaVazia(u?.tipo_pele),
    queixas: !temQueixas(u),
    idade: respostaVazia(u?.idade) && respostaVazia(u?.birthday),
    alergia: respostaVazia(u?.allergy_type),
    isotretinoina: u?.isotretinoina == null,
  };
  return ORDEM_COMPLETAR.filter((p) => falta[p]);
}

/**
 * Item 5b (14/dez/2026): o que vai para o upsert de `users` sem as respostas vazias. Uma
 * gravação com o store vazio (app reaberto, outra sessão) não pode apagar resposta que a conta
 * já tem: coluna fora do upsert fica como está; numa conta nova, fica null do mesmo jeito.
 * Valor preenchido continua gravando por cima (a resposta nova vale).
 */
export function semRespostasVazias<T extends Record<string, unknown>>(campos: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(campos)) {
    if (!respostaVazia(v)) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

// ── Respostas do aparelho → conta (item 5a; uso em `lib/respostasDoAparelho.ts`) ─────────────
export const VALIDADE_RESPOSTAS_MS = 30 * 24 * 60 * 60_000;
/** Folga entre o relógio do aparelho e o do servidor. */
const FOLGA_MS = 5 * 60_000;

export type MotivoRespostas =
  | 'gravar' | 'sem_respostas' | 'vencidas' | 'conta_ja_tem' | 'sem_gravidez_no_aparelho' | 'conta_mais_antiga';

export function decidirUsoDasRespostas(p: {
  respostasDesde: string | null;
  gravidezNoAparelho: string | null | undefined;
  gravidezNaConta: string | null | undefined;
  contaCriadaEm: string | null | undefined;
  agora?: number;
}): MotivoRespostas {
  const agora = p.agora ?? Date.now();
  const desde = p.respostasDesde ? Date.parse(p.respostasDesde) : NaN;
  if (!Number.isFinite(desde)) return 'sem_respostas';
  if (agora - desde > VALIDADE_RESPOSTAS_MS) return 'vencidas';
  if (!respostaVazia(p.gravidezNaConta)) return 'conta_ja_tem';
  if (respostaVazia(p.gravidezNoAparelho)) return 'sem_gravidez_no_aparelho';
  const criada = p.contaCriadaEm ? Date.parse(p.contaCriadaEm) : NaN;
  if (!Number.isFinite(criada) || criada < desde - FOLGA_MS) return 'conta_mais_antiga';
  return 'gravar';
}


// ── Navegação do "Completar perfil" (`app/(completar)/completar-pergunta.tsx`) ─────────────────────────
// "Qual ativo causou?" é a continuação da alergia, só para quem já teve reação.
export type PassoCompletar = PerguntaCompletar | 'alergiaQual';

export function proximoPasso(faltam: PerguntaCompletar[], atual: PassoCompletar, resposta?: string): PassoCompletar | 'fim' {
  if (atual === 'alergia' && resposta === 'reaction') return 'alergiaQual';
  const base: PerguntaCompletar = atual === 'alergiaQual' ? 'alergia' : atual;
  const i = faltam.indexOf(base);
  return i < 0 ? 'fim' : faltam[i + 1] ?? 'fim';
}

/** Lista da rota (`?faltam=gravidez,queixas`) → perguntas válidas, na ordem do fluxo. A gravidez
 *  entra sempre (é o motivo do portão). */
export function lerFaltam(param: string | string[] | undefined): PerguntaCompletar[] {
  const bruto = (Array.isArray(param) ? param.join(',') : param ?? '').split(',');
  const pedidas = new Set<string>(['gravidez', ...bruto]);
  return ORDEM_COMPLETAR.filter((p) => pedidas.has(p));
}

// ── Respostas (formato do store do onboarding) → colunas de `users` ───────────────────────────
/** O pedaço de `OnboardingData` (store/onboarding.ts) que estas regras leem. */
export type RespostasOnboarding = {
  pregnancy_status?: string | null; skin_type?: string | null; concerns?: string[] | null;
  birthday?: string | null; allergy_type?: string | null; allergy_description?: string | null;
  isotretinoina?: string | null;
};

/** Colunas de `users` a partir das respostas, só das perguntas feitas. */
export function camposDasRespostas(o: RespostasOnboarding, perguntas: PerguntaCompletar[]): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  for (const p of perguntas) {
    if (p === 'gravidez') c.pregnancy_status = o.pregnancy_status ?? null;
    if (p === 'tipoPele') c.tipo_pele = o.skin_type ?? null;
    if (p === 'queixas') c.concerns = o.concerns ?? [];
    if (p === 'idade') {
      const n = Number(o.birthday);
      if (Number.isFinite(n) && n > 0 && n < 120) { c.idade = n; c.birthday = String(n); }
    }
    if (p === 'alergia') {
      c.allergy_type = o.allergy_type ?? null;
      c.allergy_description = o.allergy_type === 'reaction' ? (o.allergy_description ?? null) : null;
    }
    if (p === 'isotretinoina') c.isotretinoina = o.isotretinoina === 'sim' ? true : o.isotretinoina === 'nao' ? false : null;
  }
  return c;
}


// ── Proposta da rotina nova (`lib/propostaRotina.ts`) ──────────────────────────────────────────
const normalizarPasso = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** O que entra e o que sai, pelo nome do passo (sem acento, maiúscula ou espaço extra), sem repetir. */
export function diferencaDePassos(hoje: string[], nova: string[]): { entram: string[]; saem: string[] } {
  const limpar = (l: string[]) => {
    const vistos = new Set<string>(); const out: { n: string; nome: string }[] = [];
    for (const nome of l) {
      const n = normalizarPasso(nome ?? '');
      if (n && !vistos.has(n)) { vistos.add(n); out.push({ n, nome: nome.trim() }); }
    }
    return out;
  };
  const a = limpar(hoje), b = limpar(nova);
  const emA = new Set(a.map((x) => x.n)), emB = new Set(b.map((x) => x.n));
  return { entram: b.filter((x) => !emA.has(x.n)).map((x) => x.nome), saem: a.filter((x) => !emB.has(x.n)).map((x) => x.nome) };
}
