// deno test --no-lock --no-config lib/agendaDaTela_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { criarAgendaDaTela } from './agendaDaTela.ts';

// Relógio falso: guarda os timers e dispara na mão.
function relogioFalso() {
  let prox = 1;
  const pendentes = new Map<number, () => void>();
  return {
    pendentes,
    setTimeout: (fn: () => void, _ms: number) => { const id = prox++; pendentes.set(id, fn); return id; },
    clearTimeout: (id: unknown) => { pendentes.delete(id as number); },
    dispararTudo() { const fns = [...pendentes.values()]; pendentes.clear(); fns.forEach((f) => f()); },
  };
}

Deno.test('tela viva: os timers disparam', () => {
  const r = relogioFalso();
  const a = criarAgendaDaTela(r);
  const feitos: string[] = [];
  a.depois(100, () => feitos.push('som'));
  a.depois(200, () => feitos.push('vibra'));
  r.dispararTudo();
  assertEquals(feitos, ['som', 'vibra']);
  assertEquals(a.viva(), true);
});

Deno.test('encerrar cancela o que já estava agendado', () => {
  const r = relogioFalso();
  const a = criarAgendaDaTela(r);
  const feitos: string[] = [];
  a.depois(100, () => feitos.push('som'));
  a.encerrar();
  assertEquals(r.pendentes.size, 0);
  r.dispararTudo();
  assertEquals(feitos, []);
});

Deno.test('1.67 (3): promessa que resolve DEPOIS de a tela sair não agenda nem toca nada', async () => {
  const r = relogioFalso();
  const a = criarAgendaDaTela(r);
  const feitos: string[] = [];
  let resolver!: (reduzir: boolean) => void;
  const reduzMovimento = new Promise<boolean>((res) => { resolver = res; });

  // Como na pc-recompensa: tudo começa dentro do .then.
  const fim = reduzMovimento.then(() => {
    if (!a.viva()) return;
    feitos.push('som imediato');
    a.depois(1350, () => feitos.push('som do pouso'));
  });

  a.encerrar(); // a tela desmonta antes de a promessa resolver
  resolver(false);
  await fim;
  r.dispararTudo();

  assertEquals(feitos, [], 'nada toca em tela morta');
  assertEquals(r.pendentes.size, 0, 'nenhum timer agendado depois da limpeza');
  assertEquals(a.viva(), false);
});

Deno.test('depois() chamado após encerrar é ignorado mesmo sem conferir viva()', () => {
  const r = relogioFalso();
  const a = criarAgendaDaTela(r);
  a.encerrar();
  a.depois(10, () => { throw new Error('não devia rodar'); });
  assertEquals(r.pendentes.size, 0);
});
