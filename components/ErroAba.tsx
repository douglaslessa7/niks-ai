// ─────────────────────────────────────────────────────────────────────────────
// ErrorBoundary de cada ABA (1.64). Desde a 1.63 as abas são pré-carregadas por trás
// (`(abas)/_layout.tsx`); com só o boundary da raiz, um erro numa aba que ela nem abriu
// trocava o app inteiro por "Algo deu errado" (caso real: assinante presa, nov/2026).
// Agora o erro fica preso na aba: as outras seguem funcionando, a navbar continua lá e
// o erro é registrado em `erros_app` (lib/erroApp).
//
// Uso, no arquivo da aba: `export const ErrorBoundary = erroDaAba('protocolo');`
//
// Aba pré-carregada que falhou por trás: quando ela é ABERTA de verdade, tenta de novo
// sozinha uma vez (o foco traz dado fresco do servidor; o que quebrou pode ter sido o
// cache). Se falhar de novo, fica a mensagem com "Tentar de novo" e "Ir para o início".
//
// 01/dez/2026: o "uma vez" morava num `useRef` — mas cada `retry()` desmonta este
// componente e monta outro, com o ref zerado. Com a aba em foco, ele tentava de novo na
// hora, quebrava de novo… em loop (19 mil `erro_tela`, uma usuária com 5 mil). Agora a
// marca é do MÓDULO (por aba, por sessão do app) e o evento sai uma vez por sessão.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { erroTelaUmaVez, registrarErroApp } from '../lib/erroApp';
import { trackFora } from '../lib/mixpanel/MixpanelProvider';
import { haptics } from '../lib/haptics';
import { t } from '../lib/i18n';
import { abrirSuporteComErro } from '../lib/suporte';

type Props = { error: Error; retry: () => Promise<void> };

// Abas que já tentaram de novo sozinhas nesta sessão do app (sobrevive à remontagem).
const tentouSozinha = new Set<string>();

export function erroDaAba(tela: string) {
  function ErroDaAba({ error, retry }: Props) {
    const focada = useIsFocused();
    const router = useRouter();

    useEffect(() => {
      console.error(`[ErrorBoundary:${tela}] erro de tela:`, error);
      erroTelaUmaVez(tela, error, trackFora); // o mesmo evento do boundary da raiz, com a tela
      registrarErroApp(tela, error);
    }, [error]);

    useEffect(() => {
      if (!focada || tentouSozinha.has(tela)) return;
      tentouSozinha.add(tela);
      void retry();
    }, [focada, retry]);

    return (
      <View style={estilos.tela}>
        <Text style={estilos.titulo} accessibilityRole="header">{t('Não deu para abrir esta tela')}</Text>
        <Text style={estilos.texto}>{t('As outras partes do app continuam funcionando.')}</Text>
        <Pressable
          onPress={() => { haptics.tap(); void retry(); }}
          style={estilos.botao}
          accessibilityRole="button"
          accessibilityLabel={t('Tentar de novo')}
        >
          <Text style={estilos.botaoTexto}>{t('Tentar de novo')}</Text>
        </Pressable>
        {tela !== 'home' && (
          <Pressable
            onPress={() => { haptics.tap(); router.navigate('/(app)/(abas)/home'); }}
            style={estilos.botaoSecundario}
            accessibilityRole="button"
            accessibilityLabel={t('Ir para o início')}
          >
            <Text style={estilos.botaoSecundarioTexto}>{t('Ir para o início')}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => { haptics.tap(); void abrirSuporteComErro(`aba ${tela}`); }}
          style={estilos.botaoSecundario}
          accessibilityRole="button"
          accessibilityLabel={t('Falar com o suporte')}
        >
          <Text style={estilos.botaoSecundarioTexto}>{t('Falar com o suporte')}</Text>
        </Pressable>
      </View>
    );
  }
  ErroDaAba.displayName = `ErroDaAba(${tela})`;
  return ErroDaAba;
}

// Mesmo visual do boundary da raiz (`app/_layout.tsx`); o respiro de baixo deixa a navbar livre.
const estilos = StyleSheet.create({
  tela: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, paddingBottom: 120, backgroundColor: '#F9F2F5' },
  titulo: { fontSize: 22, fontWeight: '700', letterSpacing: -0.5, color: '#121212', textAlign: 'center' },
  texto: { fontSize: 15, color: '#818181', textAlign: 'center' },
  botao: { height: 52, paddingHorizontal: 32, borderRadius: 100, backgroundColor: '#FF5EA8', justifyContent: 'center', marginTop: 8 },
  botaoTexto: { fontSize: 17, fontWeight: '600', letterSpacing: -0.4, color: '#FFFFFF' },
  botaoSecundario: { height: 44, paddingHorizontal: 24, justifyContent: 'center' },
  botaoSecundarioTexto: { fontSize: 16, fontWeight: '600', letterSpacing: -0.3, color: '#FF5EA8' },
});
