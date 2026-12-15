// ─────────────────────────────────────────────────────────────────────────────
// Respostas do onboarding que ficaram no aparelho e ainda não estão na conta (14/dez/2026, item 5a).
//
// Caso real (103 assinantes sem onboarding): ela responde, paga e entra por "Entrar", "Usar nesta
// conta" ou "Restaurar compra"; o app ia direto para a Home e as respostas nunca chegavam à conta.
// Agora, antes de decidir a Home (portão do `(app)/_layout`, login), o app grava as respostas do
// aparelho na conta — só quando:
//   • a conta está sem resposta de gravidez (nunca mistura com o que ela já respondeu);
//   • o aparelho tem a gravidez respondida (sem ela não adianta: o portão pergunta);
//   • a conta foi criada DEPOIS da primeira resposta (a conta nasceu deste onboarding). Conta mais
//     antiga pode ser de outra pessoa no mesmo aparelho: a gravidez errada é risco (regra 9), então
//     ali o portão pergunta de novo;
//   • as respostas têm até 30 dias.
// Exceção: a compra pendente já ligada a esta conta (`userId` do registro, gravado no cadastro)
// prova que as respostas dela são desta conta — gravadas direto (compra retomada em segundo plano).
// A decisão é pura (`decidirUsoDasRespostas` em `perfilSeguranca.ts`, testada no Deno); a gravação usa o `saveToSupabase`
// (que, desde o item 5b, nunca grava vazio por cima).
// ─────────────────────────────────────────────────────────────────────────────

import { supabase } from './supabase';
import { useAppStore } from '../store/onboarding';
import { trackFora } from './mixpanel/MixpanelProvider';
import { ORDEM_COMPLETAR, camposDasRespostas, decidirUsoDasRespostas, respostaVazia, semRespostasVazias, type MotivoRespostas } from './perfilSeguranca';
import { lerCompraPendente } from './compraPendente';
import { gravarCamposDoPerfil } from './gravarPerfil';

/**
 * Grava as respostas do aparelho na conta, se a regra deixar. Nunca lança: falha vira 'erro'
 * (o portão segue e, sem a gravidez na conta, pergunta).
 */
export async function gravarRespostasDoAparelho(
  user: { id: string; created_at?: string },
): Promise<MotivoRespostas | 'erro'> {
  try {
    const st = useAppStore.getState();
    const reg = await lerCompraPendente();
    const daCompra = !!reg && reg.userId === user.id && !respostaVazia(reg.onboarding?.pregnancy_status);
    if (!st.respostasPendentesEm && !daCompra) return 'sem_respostas';
    const { data, error } = await supabase.from('users').select('pregnancy_status').eq('id', user.id).maybeSingle();
    if (error) throw error;
    // Compra pendente JÁ ligada a esta conta (o cadastro grava o `userId` no registro): as respostas
    // são dela. Caso da compra retomada em segundo plano — a Home abre antes de a conclusão gravar
    // o perfil, e sem isto o portão perguntaria de novo o que ela já respondeu.
    if (daCompra && respostaVazia(data?.pregnancy_status)) {
      // `update`, não `upsert`: o upsert sem e-mail esbarra no NOT NULL (ver lib/gravarPerfil.ts).
      await gravarCamposDoPerfil(supabase as any, user.id, semRespostasVazias(camposDasRespostas(reg!.onboarding, ORDEM_COMPLETAR)));
      trackFora('respostas_aparelho_conta', { resultado: 'gravar_compra' });
      return 'gravar';
    }
    if (!st.respostasPendentesEm) return 'sem_respostas';
    const motivo = decidirUsoDasRespostas({
      respostasDesde: st.respostasPendentesEm,
      gravidezNoAparelho: st.onboarding?.pregnancy_status,
      gravidezNaConta: data?.pregnancy_status,
      contaCriadaEm: user.created_at,
    });
    if (motivo === 'gravar') await st.saveToSupabase(user.id, { perfil: true, scan: false });
    if (motivo !== 'sem_respostas') trackFora('respostas_aparelho_conta', { resultado: motivo });
    return motivo;
  } catch (e) {
    console.warn('[respostasDoAparelho] não gravou (o portão pergunta):', e);
    return 'erro';
  }
}
