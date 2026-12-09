// deno test --no-lock --no-config lib/porqueRotina_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { motivosDaRotina, type EntradaPorque } from './porqueRotina.ts';

const base: EntradaPorque = {
  tipoPele: 'Mista', concerns: ['Manchas'], pregnancy_status: 'none', isotretinoina: false,
  allergy_type: 'none', barreira: 'integra', temAlternado: false,
};
const tipos = (e: Partial<EntradaPorque>) => motivosDaRotina({ ...base, ...e }).map((m) => m.tipo);

Deno.test('perfil comum: pele e queixa', () => {
  assertEquals(motivosDaRotina(base), [{ tipo: 'pele', valor: 'Mista' }, { tipo: 'queixa', valor: 'Manchas' }]);
});

Deno.test('segurança vem primeiro', () => {
  assertEquals(tipos({ pregnancy_status: 'trying', allergy_type: 'reaction', barreira: 'comprometida' }),
    ['gestacao', 'reacao', 'barreira', 'pele', 'queixa']);
});

Deno.test('perfil incompleto conta como gestante, com fase própria', () => {
  const m = motivosDaRotina({ ...base, pregnancy_status: null, concerns: [] });
  assertEquals(m[0], { tipo: 'gestacao', fase: 'incompleto' });
  // Sem gestação mas com queixa: não é incompleto.
  assertEquals(tipos({ pregnancy_status: null }), ['pele', 'queixa']);
});

Deno.test('no máximo 2 queixas, sem "Outro", e no máximo 5 motivos', () => {
  assertEquals(tipos({ concerns: ['Outro', 'Acne/espinhas', 'Manchas', 'Rugas'] }), ['pele', 'queixa', 'queixa']);
  assertEquals(tipos({ pregnancy_status: 'pregnant', isotretinoina: true, allergy_type: 'sensitive', barreira: 'comprometida', temAlternado: true }).length, 5);
});

Deno.test('valores desconhecidos não viram motivo', () => {
  assertEquals(tipos({ tipoPele: 'xyz', concerns: null, pregnancy_status: 'none' }), []);
});
