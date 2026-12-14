// "Falar com o suporte" das telas de erro (A2/A4, 14/dez/2026): abre o e-mail do suporte com o
// assunto e, no corpo, a versão do app, o id da conta e a tela onde deu o erro, para a equipe
// achar o caso em `erros_app` sem perguntar. É o mesmo endereço do "Fale conosco" do Perfil.
// Só usa o que já está no aparelho: o boundary da raiz roda fora dos providers.
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import { Linking } from 'react-native';
import { supabase } from './supabase';
import { t } from './i18n';

export const EMAIL_SUPORTE = 'support@niksaiapp.com';

/** Versão como a usuária vê ("1.69 (1)"). */
function versaoDoApp(): string {
  const versao = Constants.expoConfig?.version ?? Application.nativeApplicationVersion ?? '?';
  const build = Application.nativeBuildVersion;
  return build ? `${versao} (${build})` : versao;
}

/** Corpo do e-mail. Puro, para teste. */
export function corpoDoEmail(p: { versao: string; conta: string | null; tela: string }): string {
  return [
    `${t('Versão do app')}: ${p.versao}`,
    `${t('ID da conta')}: ${p.conta ?? '-'}`,
    `${t('Tela')}: ${p.tela}`,
    '',
    '',
  ].join('\n');
}

export async function abrirSuporteComErro(tela: string): Promise<void> {
  let conta: string | null = null;
  try {
    // Leitura local (AsyncStorage); sem sessão, o e-mail sai sem o id.
    const { data } = await supabase.auth.getSession();
    conta = data.session?.user?.id ?? null;
  } catch { /* segue sem o id */ }
  const assunto = encodeURIComponent(t('Erro no app NIKS'));
  const corpo = encodeURIComponent(corpoDoEmail({ versao: versaoDoApp(), conta, tela }));
  try {
    await Linking.openURL(`mailto:${EMAIL_SUPORTE}?subject=${assunto}&body=${corpo}`);
  } catch (e) {
    console.warn('[suporte] não abriu o e-mail', e);
  }
}
