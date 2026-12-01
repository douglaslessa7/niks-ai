// Uma geração/gravação de rotina por vez no aparelho (01/dez/2026).
// A conclusão da compra, a regeneração do 1º scan e a geração sob demanda da aba Rotina podiam
// rodar ao mesmo tempo e gravar uma por cima da outra (caso de suporte de 30/nov/2026). Quem grava
// rotina passa por aqui: a próxima só começa quando a anterior terminou (com ou sem erro).
// No servidor, o gatilho `protocolos_trava` garante o resto: uma geração mais antiga nunca vira
// a atual (coluna `gerado_em`).

let fila: Promise<unknown> = Promise.resolve();

export function comTravaDaRotina<T>(fn: () => Promise<T>): Promise<T> {
  const vez = fila.then(fn, fn);
  fila = vez.catch(() => undefined);
  return vez;
}
