// Desfoque que também funciona no Android.
//
// No iPhone o `BlurView` desfoca o que estiver atrás dele. No Android (expo-blur 55) ele só
// desfoca o conteúdo de um `BlurTargetView` indicado em `blurTarget`; sem isso vira um véu
// semitransparente. Então, no Android:
//   • `AlvoDesfoque` envolve o que fica ATRÁS (fundo + rolagem) num `BlurTargetView`;
//   • `Desfoque` (fora do alvo, nunca dentro dele) aponta para esse alvo e usa o desfoque
//     nativo a partir do Android 12 (antes disso, o véu, por desempenho).
// No iPhone `AlvoDesfoque` devolve os filhos como estão (sem View a mais) e `Desfoque` é o
// mesmo `BlurView` de antes: a árvore e o visual do iPhone não mudam.
import { useRef, type ReactNode, type RefObject } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurTargetView, BlurView, type BlurViewProps } from 'expo-blur';

const ANDROID = Platform.OS === 'android';

export type AlvoRef = RefObject<View | null>;

export function useAlvoDesfoque(): AlvoRef {
  return useRef<View | null>(null);
}

export function AlvoDesfoque({ alvo, style, children }: { alvo: AlvoRef; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  if (!ANDROID) return <>{children}</>;
  return <BlurTargetView ref={alvo} style={style}>{children}</BlurTargetView>;
}

// `todasVersoes`: desfoque nativo também antes do Android 12 (mais pesado). Para o que
// precisa ficar ilegível (texto escondido), onde o véu deixaria ler.
export function Desfoque({ alvo, todasVersoes, ...props }: BlurViewProps & { alvo?: AlvoRef; todasVersoes?: boolean }) {
  if (!ANDROID || !alvo) return <BlurView {...props} />;
  return <BlurView {...props} blurTarget={alvo} blurMethod={todasVersoes ? 'dimezisBlurView' : 'dimezisBlurViewSdk31Plus'} />;
}

// Conteúdo pequeno escondido por desfoque (número, bolha, nome): no iPhone é o conteúdo +
// `BlurView` por cima, como antes; no Android o conteúdo vira o alvo do desfoque.
export function Borrado({ children, intensity, style }: { children: ReactNode; intensity: number; style?: BlurViewProps['style'] }) {
  const alvo = useAlvoDesfoque();
  return (
    <>
      <AlvoDesfoque alvo={alvo}>{children}</AlvoDesfoque>
      <Desfoque alvo={alvo} todasVersoes intensity={intensity} tint="light" style={style} />
    </>
  );
}
