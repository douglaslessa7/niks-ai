// Versão nova no Google Play (só Android). No iPhone o aviso consulta a App Store direto
// (`components/AvisoAtualizacao.tsx`). Sem o módulo ou sem resposta da loja: `null`.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

const mod = Platform.OS === 'android'
  ? requireOptionalNativeModule<{ versaoNaLoja(): Promise<{ disponivel: boolean; versionCode: number } | null> }>('NiksAtualizacao')
  : null;

export async function versaoNoGooglePlay(): Promise<{ disponivel: boolean; versionCode: number } | null> {
  if (!mod) return null;
  try { return (await mod.versaoNaLoja()) ?? null; } catch { return null; }
}
