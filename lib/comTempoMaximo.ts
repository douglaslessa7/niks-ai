// Promessa com tempo máximo (1.71). Usado na câmera do pós-compra (`pc-foto`): o
// `takePictureAsync` às vezes não responde, e a tela ficava sem saída.
// Esgotado o tempo, rejeita com um erro de nome `TempoEsgotado` (a promessa original segue
// rodando; o resultado dela é ignorado).

export class TempoEsgotado extends Error {
  constructor(rotulo: string, ms: number) {
    super(`${rotulo}: sem resposta em ${ms} ms`);
    this.name = 'TempoEsgotado';
  }
}

export function comTempoMaximo<T>(p: Promise<T>, ms: number, rotulo: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new TempoEsgotado(rotulo, ms)), ms);
  });
  return Promise.race([p, limite]).finally(() => clearTimeout(timer));
}
