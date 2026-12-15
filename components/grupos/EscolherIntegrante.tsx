// iPhone: não desenha nada. A escolha da integrante é a `ActionSheetIOS` de `app/(app)/grupo.tsx`.
// A folha do Android fica em `EscolherIntegrante.android.tsx` (o Metro escolhe pelo sistema).

export type Escolha<T extends { nome: string }> = {
  titulo: string;
  lista: T[];
  fn: (m: T) => void;
};

export default function EscolherIntegrante<T extends { nome: string }>(_props: {
  escolha: Escolha<T> | null;
  onFechar: () => void;
}) {
  return null;
}
