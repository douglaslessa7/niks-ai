// Apagar a conta sem assinatura (Android, 15/dez/2026). Exigência do Google Play: quem criou conta
// tem de conseguir apagá-la de dentro do app. Quem assina apaga no Perfil; quem tem conta e não
// assina fica no paywall ou na tela "sem grupo", sem chegar ao Perfil (ver docs/em-aberto.md).
// Entradas (todas só no Android): link no login, botão na tela "sem grupo" e a ação `apagarConta`
// dos paywalls do Android no Superwall (`paywall-soft`).
// Com sessão: confirma e apaga (a mesma `deleteAccount` do Perfil, função `delete-account`).
// Sem sessão: pede para entrar na conta que ela quer apagar (Google ou e-mail) e depois confirma.
// No iPhone nada leva a esta tela; se chegar, volta para o início.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { OB, ObScreen, ObTitle, ObSubtitle, ObPillButton } from '../../components/onboarding/kit';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';

export default function ApagarConta() {
  if (Platform.OS !== 'android') return <Redirect href="/" />;
  return <ApagarContaAndroid />;
}

function ApagarContaAndroid() {
  const router = useRouter();
  const { signInWithGoogle, signInWithEmail, deleteAccount } = useAuth();
  const [temSessao, setTemSessao] = useState<boolean | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [comEmail, setComEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => setTemSessao(!!session));
  }, []);

  const voltar = () => {
    haptics.tap();
    if (router.canGoBack()) router.back();
    else router.replace('/' as any);
  };

  const entrar = async (como: 'google' | 'email') => {
    if (ocupada) return;
    haptics.action();
    setOcupada(true);
    try {
      if (como === 'google') await signInWithGoogle();
      else await signInWithEmail(email.trim(), senha);
      setTemSessao(true);
    } catch (error: any) {
      // Cancelar a escolha da conta Google não é erro para ela.
      if (como === 'google' && /cancel/i.test(String(error?.code ?? error?.message ?? ''))) return;
      Alert.alert(t('Erro'), error?.message ?? t('Tente novamente.'));
    } finally {
      setOcupada(false);
    }
  };

  const apagar = () => {
    haptics.warning();
    Alert.alert(
      t('Apagar minha conta'),
      t('Você tem certeza que deseja apagar a sua conta? Essa ação é irreversível.\n\nApagar a conta não cancela a sua assinatura do Google Play. Para parar a cobrança, cancele no app Google Play › seu perfil › Pagamentos e assinaturas › Assinaturas › NIKS.'),
      [
        { text: t('Cancelar'), style: 'cancel' },
        {
          text: t('Apagar conta'),
          style: 'destructive',
          onPress: async () => {
            setOcupada(true);
            try {
              await deleteAccount();
              router.replace('/' as any);
            } catch (e) {
              console.warn('[apagar-conta] Falha ao apagar conta:', e);
              Alert.alert(t('Não foi possível apagar'), t('Sua conta NÃO foi apagada. Verifique sua conexão e tente novamente.'));
            } finally {
              setOcupada(false);
            }
          },
        },
      ],
    );
  };

  const campo = { height: 52, borderRadius: 12, backgroundColor: OB.option, paddingHorizontal: 16, fontSize: 17, color: OB.ink } as const;

  return (
    <ObScreen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 40 }} keyboardShouldPersistTaps="handled">
          <ObTitle>{t('Apagar minha conta')}</ObTitle>
          {temSessao == null ? (
            <ActivityIndicator color={OB.pink} style={{ marginTop: 32 }} />
          ) : temSessao ? (
            <>
              <ObSubtitle style={{ marginTop: 12 }}>
                {t('Sua conta, suas fotos e sua rotina serão apagadas do NIKS. Essa ação é irreversível.')}
              </ObSubtitle>
              {ocupada
                ? <ActivityIndicator color={OB.pink} style={{ marginTop: 32 }} />
                : <ObPillButton label={t('Apagar conta')} onPress={apagar} style={{ marginTop: 32 }} width={260} />}
            </>
          ) : (
            <>
              <ObSubtitle style={{ marginTop: 12 }}>
                {t('Para apagar, entre na conta que você quer apagar.')}
              </ObSubtitle>
              {ocupada ? (
                <ActivityIndicator color={OB.pink} style={{ marginTop: 32 }} />
              ) : comEmail ? (
                <View style={{ marginTop: 28, marginHorizontal: 17, gap: 12 }}>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder={t('seuemail@exemplo.com')}
                    placeholderTextColor="rgba(18,18,18,0.35)"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    selectionColor={OB.pink}
                    style={campo}
                  />
                  <TextInput
                    value={senha}
                    onChangeText={setSenha}
                    placeholder={t('Digite sua senha')}
                    placeholderTextColor="rgba(18,18,18,0.35)"
                    secureTextEntry
                    selectionColor={OB.pink}
                    style={campo}
                  />
                  <ObPillButton
                    label={t('Entrar')}
                    onPress={() => { void entrar('email'); }}
                    disabled={!email.trim() || !senha}
                    style={{ marginTop: 8 }}
                    width={260}
                  />
                </View>
              ) : (
                <>
                  <ObPillButton label={t('Continuar com o Google')} onPress={() => { void entrar('google'); }} style={{ marginTop: 32 }} width={260} />
                  <TouchableOpacity activeOpacity={0.7} onPress={() => { haptics.tap(); setComEmail(true); }} style={{ alignSelf: 'center', marginTop: 12, height: 44, justifyContent: 'center' }}>
                    <Text style={{ fontSize: 17, fontWeight: '600', color: OB.pink }}>{t('Continuar com e-mail')}</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
          <TouchableOpacity activeOpacity={0.6} onPress={voltar} style={{ alignSelf: 'center', marginTop: 16, height: 44, justifyContent: 'center' }}>
            <Text style={{ fontSize: 16, color: OB.sub }}>{t('Voltar')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </ObScreen>
  );
}
