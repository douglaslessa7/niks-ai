// ─────────────────────────────────────────────────────────────────────────────
// "Completar perfil" (14/dez/2026, decisão do Felipe): assinante sem resposta de gravidez não chega
// à Home sem responder o essencial. Regra em `lib/perfilSeguranca.ts`.
//
// Portão: `(app)/_layout`, depois de a assinatura ser confirmada (ou já confirmada nesta sessão),
// ANTES de liberar a Home. Cobre os 4 caminhos que entram direto (login, app já logado, compra
// retomada, "Restaurar compra"/"Usar nesta conta"): todos terminam montando o `(app)/_layout`.
//   1. grava na conta as respostas que ficaram no aparelho, se forem desta conta (item 5a);
//   2. lê o perfil; sem gravidez → abre `/(completar)/completar-perfil` com as perguntas que faltam.
// Leitura que falha → segue para a Home (nunca prende quem está sem internet; a trava do banco
// continua tratando o perfil incompleto como gestante). Na próxima abertura, confere de novo.
//
// Gravação: só as colunas perguntadas, por `update` no `id` (`gravarCamposDoPerfil`; o `upsert` da
// 1.70 esbarrava no NOT NULL do e-mail e nunca gravou) — nunca o `saveToSupabase`, que leva o
// resto do onboarding junto. Depois relê: se a conta continuar sem gravidez, é erro (sem isso, a
// Home mandaria de volta para cá sem fim).
// ─────────────────────────────────────────────────────────────────────────────

import { supabase } from './supabase';
import { useAppStore } from '../store/onboarding';
import { gravarRespostasDoAparelho } from './respostasDoAparelho';
import { type PerguntaCompletar, camposDasRespostas, perguntasQueFaltam, precisaCompletarPerfil } from './perfilSeguranca';
import { contaSemScanNemRotina } from './regraContaVazia';
import { gravarCamposDoPerfil } from './gravarPerfil';

const COLUNAS = 'pregnancy_status, concerns, tipo_pele, idade, birthday, allergy_type, isotretinoina';

/** Perguntas que faltam (portão fecha), ou null (segue para a Home). */
export async function conferirPerfilDaAssinante(
  user: { id: string; created_at?: string },
): Promise<PerguntaCompletar[] | null> {
  try {
    await gravarRespostasDoAparelho(user);
    const { data, error } = await supabase.from('users').select(COLUNAS).eq('id', user.id).maybeSingle();
    if (error) throw error;
    if (!precisaCompletarPerfil(data)) return null;
    return perguntasQueFaltam(data);
  } catch (e) {
    console.warn('[completarPerfil] leitura do perfil falhou; segue para a Home:', e);
    return null;
  }
}

/** Grava as respostas do "Completar perfil" e confere. Lança se não gravou. */
export async function salvarPerfilCompletado(uid: string, perguntas: PerguntaCompletar[]): Promise<void> {
  const campos = camposDasRespostas(useAppStore.getState().onboarding, perguntas);
  if (!campos.pregnancy_status) throw new Error('sem resposta de gravidez');
  await gravarCamposDoPerfil(supabase as any, uid, campos);
  const { data, error: erroLeitura } = await supabase.from('users').select(COLUNAS).eq('id', uid).maybeSingle();
  if (erroLeitura) throw erroLeitura;
  if (precisaCompletarPerfil(data)) throw new Error('perfil continua sem gravidez depois de gravar');
  // Respostas na conta: o aparelho esquece (como no cadastro).
  useAppStore.setState({ respostasPendentesEm: null });
}

/** Começo do fluxo: limpa do aparelho as respostas das perguntas que vão ser feitas (nada vem
 *  marcado de outra pessoa ou de outro onboarding — a gravidez errada é risco). */
export function limparRespostasPerguntadas(perguntas: PerguntaCompletar[]): void {
  const set = useAppStore.getState().setOnboardingField;
  for (const p of perguntas) {
    if (p === 'gravidez') set('pregnancy_status', null);
    if (p === 'tipoPele') set('skin_type', null);
    if (p === 'queixas') set('concerns', []);
    if (p === 'alergia') { set('allergy_type', null); set('allergy_description', null); }
    if (p === 'isotretinoina') set('isotretinoina', null);
  }
}

/** Depois de completar (1.71): a conta não tem scan do rosto nem rotina nenhuma? Falha de
 *  leitura → false (segue para a Home, como antes). Regra em `lib/regraContaVazia.ts`. */
export async function contaPagaVazia(uid: string): Promise<boolean> {
  try {
    const [scans, urow, protos] = await Promise.all([
      supabase.from('skin_scans').select('id', { count: 'exact', head: true }).eq('user_id', uid),
      supabase.from('users').select('minha_rotina_criada_em').eq('id', uid).maybeSingle(),
      supabase.from('protocolos').select('id', { count: 'exact', head: true }).eq('user_id', uid),
    ]);
    if (scans.error || urow.error || protos.error) return false;
    return contaSemScanNemRotina({
      scans: scans.count ?? null,
      protocolos: protos.count ?? null,
      minhaRotinaCriadaEm: urow.data?.minha_rotina_criada_em ?? null,
    });
  } catch (e) {
    console.warn('[completarPerfil] leitura da conta vazia falhou; segue para a Home:', e);
    return false;
  }
}
