// deno test --no-lock --no-config --unstable-sloppy-imports lib/periodoSkincare_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { janelaDoSkincare, noiteAntesDoHorario, periodoDoMomento, proximoLembrete } from './periodoSkincare.ts';

const as = (h: number, m = 0) => new Date(2026, 11, 14, h, m);
const AM = 7 * 60;
const PM = 21 * 60;

Deno.test('período mostrado: 04:00–16:59 manhã, 17:00–03:59 noite', () => {
  assertEquals(periodoDoMomento(as(3, 59)), 'pm');
  assertEquals(periodoDoMomento(as(4, 0)), 'am');
  assertEquals(periodoDoMomento(as(12, 0)), 'am');
  assertEquals(periodoDoMomento(as(16, 59)), 'am');
  assertEquals(periodoDoMomento(as(17, 0)), 'pm');
  assertEquals(periodoDoMomento(as(23, 30)), 'pm');
  assertEquals(periodoDoMomento(as(0, 15)), 'pm');
});

Deno.test('aviso leve: só a noite antes do horário dela, entre 04:00 e o horário', () => {
  assertEquals(noiteAntesDoHorario('pm', as(15, 0), PM), true); // comprou à tarde
  assertEquals(noiteAntesDoHorario('pm', as(20, 59), PM), true);
  assertEquals(noiteAntesDoHorario('pm', as(21, 0), PM), false);
  assertEquals(noiteAntesDoHorario('pm', as(1, 0), PM), false); // madrugada ainda é a noite
  assertEquals(noiteAntesDoHorario('pm', as(4, 0), PM), true);
  assertEquals(noiteAntesDoHorario('am', as(15, 0), PM), false);
});

Deno.test('horário ideal (fora_do_horario do evento) segue a regra antiga da janela', () => {
  assertEquals(janelaDoSkincare('pm', as(15, 0), AM, PM), false);
  assertEquals(janelaDoSkincare('pm', as(22, 0), AM, PM), true);
  assertEquals(janelaDoSkincare('pm', as(2, 0), AM, PM), true);
  assertEquals(janelaDoSkincare('am', as(6, 0), AM, PM), false);
  assertEquals(janelaDoSkincare('am', as(15, 0), AM, PM), true);
});

Deno.test('próximo lembrete: o 1º horário depois de agora ainda não feito; senão a manhã de amanhã', () => {
  const nada = { amTime: AM, pmTime: PM, feitaAm: false, feitaPm: false };
  // Fez a manhã às 8h: a noite.
  assertEquals(proximoLembrete({ ...nada, feitaAm: true }, as(8, 0)), { periodo: 'pm', minutos: PM });
  // "Fazer depois" às 10h, nada feito: a noite (a manhã já passou).
  assertEquals(proximoLembrete(nada, as(10, 0)), { periodo: 'pm', minutos: PM });
  // Às 6h, antes do horário da manhã: a manhã de hoje.
  assertEquals(proximoLembrete(nada, as(6, 0)), { periodo: 'am', minutos: AM });
  // Fez a noite às 22h: a manhã de amanhã.
  assertEquals(proximoLembrete({ ...nada, feitaPm: true }, as(22, 0)), { periodo: 'am', minutos: AM });
  // Às 20h com a noite já feita (fez cedo): a manhã de amanhã.
  assertEquals(proximoLembrete({ ...nada, feitaPm: true }, as(20, 0)), { periodo: 'am', minutos: AM });
});
