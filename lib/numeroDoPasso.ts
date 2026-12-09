// Numeração dos passos na aba Rotina: só o passo que vale HOJE leva número (1…n), na ordem
// da rotina; o de outro dia fica sem número (null). Assim o último número bate com o
// contador "k/n" e com "N passos" do herói (antes a lista ia até 6 com o contador em "/4").
// Sem imports: roda no Deno (numeroDoPasso_test.ts).
export function numerarDoDia(valeHoje: boolean[]): (number | null)[] {
  let n = 0;
  return valeHoje.map((v) => (v ? ++n : null));
}
