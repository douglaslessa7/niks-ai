// Conta paga "vazia" (1.71, caso de suporte de 12/dez/2026): sem scan do rosto e sem rotina
// nenhuma. Acontece quando a compra e o onboarding ficaram em outro aparelho (ou numa
// instalação apagada) e ela entra com o login numa conta nova. Depois do "Completar perfil",
// em vez da Home vazia, ela vai ao scan do rosto, e o primeiro scan in-app gera a rotina
// (`lib/regenerateProtocolInApp.ts`).
// Puro (sem Supabase) para testar no Deno; a leitura fica em `lib/completarPerfil.ts`.

export type LeituraContaVazia = {
  scans: number | null;
  minhaRotinaCriadaEm: string | null | undefined;
  protocolos: number | null;
};

/** true só com as três leituras em mãos e nenhuma delas com nada. Leitura que falhou (null) → false. */
export function contaSemScanNemRotina(l: LeituraContaVazia): boolean {
  if (l.scans == null || l.protocolos == null) return false;
  return l.scans === 0 && l.protocolos === 0 && !l.minhaRotinaCriadaEm;
}
