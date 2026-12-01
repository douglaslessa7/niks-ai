// deno test --no-lock --no-config lib/tutorialGruposLiberado_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { tutorialGruposLiberado } from './tutorialGruposLiberado.ts';

const base = {
  splashDone: true, ready: true, needsName: false, pendingShare: false,
  showCoachMarks: false, guiaAtiva: false, convidada: false, boasVindasEx: false,
  naAreaDoApp: true,
};

Deno.test('assinante no app, nada por cima: tutorial liberado', () => {
  assertEquals(tutorialGruposLiberado(base), true);
});

Deno.test('convidada: tutorial não roda', () => {
  assertEquals(tutorialGruposLiberado({ ...base, convidada: true }), false);
});

Deno.test('1.67 (3): convidada que acabou de comprar pelo cadeado (boas-vindas em curso) — o tutorial NÃO a leva de volta a Grupos', () => {
  // Antes da correção: convidada=false + boasVindasEx ignorado → liberado → irPara('/grupos').
  assertEquals(tutorialGruposLiberado({ ...base, convidada: false, boasVindasEx: true }), false);
});

Deno.test('terminou as boas-vindas (boasVindasEx desligado): o tutorial volta a valer', () => {
  assertEquals(tutorialGruposLiberado({ ...base, boasVindasEx: false }), true);
});

Deno.test('cada bloqueio antigo continua bloqueando', () => {
  for (const k of ['needsName', 'pendingShare', 'showCoachMarks', 'guiaAtiva'] as const) {
    assertEquals(tutorialGruposLiberado({ ...base, [k]: true }), false, k);
  }
  for (const k of ['splashDone', 'ready'] as const) {
    assertEquals(tutorialGruposLiberado({ ...base, [k]: false }), false, k);
  }
});

Deno.test('1.67 (3): fim das boas-vindas da ex-convidada — no scan do rosto ((scan)) o tutorial espera; de volta ao app, segue', () => {
  assertEquals(tutorialGruposLiberado({ ...base, boasVindasEx: false, naAreaDoApp: false }), false);
  assertEquals(tutorialGruposLiberado({ ...base, boasVindasEx: false, naAreaDoApp: true }), true);
});
