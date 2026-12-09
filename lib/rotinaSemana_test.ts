import { assertEquals } from 'jsr:@std/assert@1';
import { contagemDoDia, ehDiario, linhasDaSemana, numerarDoDia, valeNoDia } from './rotinaSemana.ts';

Deno.test('diário: sem dias, vazio ou os 7', () => {
  assertEquals(ehDiario({ dias: null }), true);
  assertEquals(ehDiario({ dias: [] }), true);
  assertEquals(ehDiario({ dias: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] }), true);
  assertEquals(ehDiario({ dias: ['Seg', 'Qua'] }), false);
});

Deno.test('vale no dia', () => {
  assertEquals(valeNoDia({ dias: ['Seg', 'Qua'] }, 'Qua'), true);
  assertEquals(valeNoDia({ dias: ['Seg', 'Qua'] }, 'Ter'), false);
  assertEquals(valeNoDia({ dias: null }, 'Dom'), true);
});

Deno.test('numeração pula o passo que não vale hoje', () => {
  assertEquals(numerarDoDia([true, false, true, true]), [1, null, 2, 3]);
  assertEquals(numerarDoDia([false, false]), [null, null]);
  assertEquals(numerarDoDia([]), []);
});

Deno.test('contador conta só os de hoje; feita = todos', () => {
  const passos = [{ key: 'a', hoje: true }, { key: 'b', hoje: false }, { key: 'c', hoje: true }];
  assertEquals(contagemDoDia(passos, ['a', 'b'], false), { feitos: 1, total: 2 });
  assertEquals(contagemDoDia(passos, [], true), { feitos: 2, total: 2 });
  // Chave de passo apagado não conta.
  assertEquals(contagemDoDia(passos, ['zz'], false), { feitos: 0, total: 2 });
});

Deno.test('calendário: só os não diários, manhã antes da noite', () => {
  const rotina = {
    am: [{ id: '1', n: 'Limpeza', dias: null }, { id: '2', n: 'Vitamina C', dias: ['Seg', 'Qua', 'Sex'] }],
    pm: [{ id: '3', n: 'Retinol', dias: ['Ter', 'Sáb'] }, { id: '4', n: 'Hidratante', dias: [] }],
  };
  const l = linhasDaSemana(rotina, (p) => p.n);
  assertEquals(l.map((x) => [x.nome, x.periodo]), [['Vitamina C', 'am'], ['Retinol', 'pm']]);
  assertEquals(l[0].dias, [true, false, true, false, true, false, false]);
  assertEquals(l[1].dias, [false, true, false, false, false, true, false]);
  assertEquals(linhasDaSemana({ am: [rotina.am[0]], pm: [] }, (p) => p.n), []);
});
