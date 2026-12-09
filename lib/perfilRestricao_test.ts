// Testes da classificação da mudança de perfil (Deno):
//   deno test --no-lock --no-config lib/perfilRestricao_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { classificarMudanca, type PerfilSeguranca } from './perfilRestricao.ts';

const base: PerfilSeguranca = {
  pregnancy_status: 'none', concerns: ['Manchas'], isotretinoina: false, allergy_type: 'none', allergy_description: null,
};
const com = (x: Partial<PerfilSeguranca>): PerfilSeguranca => ({ ...base, ...x });

Deno.test('nada de segurança mudou → neutra', () => {
  assertEquals(classificarMudanca(base, com({ concerns: ['Rugas'] })), { tipo: 'neutra' });
});

Deno.test('passou a gestante / tentante / amamentando → mais restritiva', () => {
  assertEquals(classificarMudanca(base, com({ pregnancy_status: 'pregnant' })), { tipo: 'mais_restritiva', motivos: ['gestacao'] });
  assertEquals(classificarMudanca(base, com({ pregnancy_status: 'trying' })), { tipo: 'mais_restritiva', motivos: ['tentante'] });
  assertEquals(classificarMudanca(base, com({ pregnancy_status: 'breastfeeding' })), { tipo: 'mais_restritiva', motivos: ['amamentando'] });
});

Deno.test('tentante → grávida também refaz (fase diferente)', () => {
  assertEquals(classificarMudanca(com({ pregnancy_status: 'trying' }), com({ pregnancy_status: 'pregnant' })).tipo, 'mais_restritiva');
});

Deno.test('saiu da gestação → menos restritiva', () => {
  assertEquals(classificarMudanca(com({ pregnancy_status: 'pregnant' }), base), { tipo: 'menos_restritiva' });
});

Deno.test('perfil incompleto conta como gestante', () => {
  const incompleto = com({ pregnancy_status: null, concerns: [] });
  assertEquals(classificarMudanca(incompleto, base), { tipo: 'menos_restritiva' });
  assertEquals(classificarMudanca(incompleto, com({ pregnancy_status: 'pregnant' })), { tipo: 'neutra' });
  assertEquals(classificarMudanca(base, incompleto), { tipo: 'mais_restritiva', motivos: ['gestacao'] });
});

Deno.test('isotretinoína', () => {
  assertEquals(classificarMudanca(base, com({ isotretinoina: true })), { tipo: 'mais_restritiva', motivos: ['isotretinoina'] });
  assertEquals(classificarMudanca(com({ isotretinoina: true }), base), { tipo: 'menos_restritiva' });
});

Deno.test('reação nova, ingrediente novo, pele sensível', () => {
  assertEquals(classificarMudanca(base, com({ allergy_type: 'reaction', allergy_description: 'retinol' })), { tipo: 'mais_restritiva', motivos: ['reacao'] });
  const r = com({ allergy_type: 'reaction', allergy_description: 'retinol' });
  assertEquals(classificarMudanca(r, com({ allergy_type: 'reaction', allergy_description: 'Retinol, ácido glicólico' })), { tipo: 'mais_restritiva', motivos: ['reacao'] });
  assertEquals(classificarMudanca(r, com({ allergy_type: 'reaction', allergy_description: ' RETINOL ' })), { tipo: 'neutra' });
  assertEquals(classificarMudanca(com({ allergy_type: 'reaction', allergy_description: 'retinol e glicólico' }), r), { tipo: 'menos_restritiva' });
  assertEquals(classificarMudanca(base, com({ allergy_type: 'sensitive' })), { tipo: 'mais_restritiva', motivos: ['sensivel'] });
  assertEquals(classificarMudanca(r, base), { tipo: 'menos_restritiva' });
});

Deno.test('mais e menos ao mesmo tempo → vale a mais restritiva', () => {
  const antes = com({ pregnancy_status: 'pregnant' });
  assertEquals(classificarMudanca(antes, com({ isotretinoina: true })), { tipo: 'mais_restritiva', motivos: ['isotretinoina'] });
});
