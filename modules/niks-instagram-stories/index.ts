import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

// Ponte para `ios/NiksInstagramStoriesModule.swift` e `android/…/NiksInstagramStoriesModule.kt`.
// O módulo só existe a partir da build que o inclui (1.72 no iPhone): num app sem ele (dev client
// antigo) tudo responde "indisponível".

type Nativo = {
  disponivel(): Promise<boolean>;
  compartilhar(arquivo: string, appId: string, modo: 'fundo' | 'adesivo', topo: string, base: string): Promise<boolean>;
};

const nativo = Platform.OS === 'ios' || Platform.OS === 'android' ? requireOptionalNativeModule<Nativo>('NiksInstagramStories') : null;

/** Tem o módulo nativo e o Instagram instalado. */
export async function instagramStoriesDisponivel(): Promise<boolean> {
  if (!nativo) return false;
  try { return await nativo.disponivel(); } catch { return false; }
}

/** Abre o Stories com a imagem. `true` = o Instagram abriu. */
export async function compartilharNoStories(p: {
  arquivo: string; appId: string; modo: 'fundo' | 'adesivo'; topo: string; base: string;
}): Promise<boolean> {
  if (!nativo) return false;
  return nativo.compartilhar(p.arquivo, p.appId, p.modo, p.topo, p.base);
}
