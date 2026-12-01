// deno test --no-lock --no-config lib/textoDaDica_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { textoDaDica } from './textoDaDica.ts';

Deno.test('texto passa igual', () => {
  assertEquals(textoDaDica('Semana 1: só limpeza. Semana 2: sérum.'), 'Semana 1: só limpeza. Semana 2: sérum.');
});

Deno.test('vazio, null, número e booleano viram null (a seção some)', () => {
  for (const v of ['', '   ', null, undefined, 3, true]) assertEquals(textoDaDica(v), null);
});

Deno.test('1.66 (3): lista de frases (o que derrubava a tela Rotina) vira uma frase só', () => {
  assertEquals(
    textoDaDica(['Semana 1: só limpeza e protetor.', 'Semanas 2–3: sérum à noite.']),
    'Semana 1: só limpeza e protetor. Semanas 2–3: sérum à noite.',
  );
});

Deno.test('objeto por semana junta os textos dos valores', () => {
  assertEquals(textoDaDica({ semana_1: 'Semana 1: limpeza.', semana_2: 'Semana 2: sérum.' }), 'Semana 1: limpeza. Semana 2: sérum.');
});

Deno.test('itens que não são texto saem; nada sobrando → null', () => {
  assertEquals(textoDaDica(['Semana 1: limpeza.', null, 4, '']), 'Semana 1: limpeza.');
  assertEquals(textoDaDica([null, {}]), null);
});

Deno.test('o resultado sempre aceita matchAll (o que quebrava)', () => {
  for (const v of ['x', ['a', 'b'], { a: 'c' }]) {
    const s = textoDaDica(v);
    assertEquals(typeof s?.matchAll, 'function');
  }
});
