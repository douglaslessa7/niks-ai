// ─────────────────────────────────────────────────────────────────────────────
// Como a NIKS monta a rotina dela (14/dez/2026), escolhido no pós-compra (`pc-modo-rotina`):
//   · 'casa'  — "Com o que eu já tenho": o produto dela é o do passo; a NIKS só sugere onde falta.
//   · 'misto' — "Meus produtos + melhorias": o dela fica, a não ser que a nota seja baixa (< 40).
//   · 'zero'  — "Do zero": a rotina sai só das recomendações, sem a estante.
// Vai para `users.modo_rotina` (o servidor lê ao montar e ao refazer a rotina; sem valor = como
// antes). Sem conta ainda, fica com as respostas no aparelho e o `saveToSupabase` grava no cadastro.
// A gravação é à parte e nunca quebra o fluxo (coluna ausente = aviso no log).
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from './supabase';
import { peekUserId } from './currentUser';
import { mudarModoDoLembrete2h } from './lembrete2h';
import { useAppStore } from '../store/onboarding';
import { peopleSet, trackFora } from './mixpanel/MixpanelProvider';

export type ModoRotina = 'casa' | 'misto' | 'zero';
export const MODOS_ROTINA: readonly ModoRotina[] = ['casa', 'misto', 'zero'];
export const ehModoRotina = (v: unknown): v is ModoRotina => typeof v === 'string' && (MODOS_ROTINA as readonly string[]).includes(v);

/** Grava o modo na conta. Nunca lança. */
export async function gravarModoRotina(userId: string, modo: ModoRotina): Promise<void> {
  try {
    const { error } = await supabase.from('users').update({ modo_rotina: modo }).eq('id', userId);
    if (error) console.warn('[modoRotina] não gravou na conta:', error.message);
  } catch (e) {
    console.warn('[modoRotina] não gravou na conta:', e);
  }
}

/**
 * Guarda a escolha (aparelho + conta, se houver) e manda para o Mixpanel.
 * `origem`: 'escolha' (a tela do modo) ou 'sem_produtos' ("Não tenho produtos agora" depois de 1 ou 2).
 */
export function escolherModoRotina(modo: ModoRotina, origem: 'escolha' | 'sem_produtos') {
  const st = useAppStore.getState();
  const antes = st.onboarding.modo_rotina ?? null;
  const uid = peekUserId();
  // Sem conta: junto das respostas do aparelho (vão no cadastro). Com conta: só na memória, sem
  // marcar respostas pendentes (`respostasPendentesEm`), e direto na conta.
  if (uid) useAppStore.setState({ onboarding: { ...st.onboarding, modo_rotina: modo } });
  else st.setOnboardingField('modo_rotina', modo);
  if (origem === 'escolha') trackFora('pos_compra_modo_rotina', { modo, com_conta: !!uid });
  else trackFora('pos_compra_modo_mudou', { de: antes, para: modo, motivo: 'sem_produtos' });
  peopleSet({ modo_rotina: modo });
  if (uid) void gravarModoRotina(uid, modo);
  void mudarModoDoLembrete2h(modo); // o lembrete de 2 h foi agendado na compra, antes desta escolha
}
