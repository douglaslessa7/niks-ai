import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { useAppStore } from '../../store/onboarding';

// "Completar perfil" (14/dez/2026, `lib/completarPerfil.ts`): grupo próprio, fora do `(onboarding)`
// — o layout do onboarding manda assinante logada de volta para a Home, e daqui ela só sai
// com o perfil gravado. Sem gesto de voltar (como o onboarding): só a setinha volta uma tela.
export default function CompletarLayout() {
  // Aberto pelo portão do app (abertura a frio): a splash não pode cobrir a primeira tela.
  useEffect(() => { useAppStore.getState().markSplashDestinationReady(); }, []);
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: false }} />;
}
