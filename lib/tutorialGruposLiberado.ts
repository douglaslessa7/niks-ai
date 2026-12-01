// Quando o tutorial dos Grupos pode começar (e levar a usuária à tela de cada trecho).
// Puro, para testar no Deno; usado por `app/(app)/_layout.tsx`.
//
// 1.67 (3) — causa do bug "comprou pelo cadeado e não abriu o pós-compra" (simulador, 30/nov e
// 01/dez/2026, registro de navegação): o tutorial só não roda para a convidada. No instante em
// que ela vira assinante, ele fica liberado e o efeito que leva à tela do trecho chama
// `irPara('/grupos')` → `router.dismissTo('/grupos')` 169 ms depois do `replace` para o
// pc-boas-vindas, e ela volta para Grupos (com o tutorial "1 de 10") sem passar pelo pós-compra.
// Agora o tutorial espera as boas-vindas da ex-convidada terminarem (`boasVindasEx`, ligado no
// `liberar()` do AvisoCadeado e desligado em `sairDasBoasVindas`) E só começa com ela na área do
// app (`(app)`): no fim das boas-vindas o app abre o scan do rosto (`(scan)`, de onde sai a rotina
// nova dela), e o tutorial não pode tirá-la de lá — ele espera ela voltar ao app.

export function tutorialGruposLiberado(p: {
  splashDone: boolean;
  ready: boolean;
  needsName: boolean;
  pendingShare: boolean;
  showCoachMarks: boolean;
  guiaAtiva: boolean;
  convidada: boolean;
  boasVindasEx: boolean;
  /** O 1º segmento da rota atual é `(app)` (não está no scan, no onboarding, na carta…). */
  naAreaDoApp: boolean;
}): boolean {
  return p.splashDone && p.ready && !p.needsName && !p.pendingShare && !p.showCoachMarks
    && !p.guiaAtiva && !p.convidada && !p.boasVindasEx && p.naAreaDoApp;
}
