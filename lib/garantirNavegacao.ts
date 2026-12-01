// Navegação que confere se chegou. Puro (sem React Native), para testar no Deno.
//
// Por quê (1.67 (3), teste no simulador de 30/nov/2026): a convidada comprou pelo cadeado, o
// `liberar()` do AvisoCadeado rodou até o `router.replace('/(onboarding)/pc-boas-vindas')`, mas
// ela ficou na aba Grupos — o pós-compra nem entrou na pilha. O mesmo `replace`, feito depois,
// funcionou. Algo logo depois da compra (o paywall do Superwall fechando, a pré-carga das abas
// por `router.prefetch`) engole a navegação. Em vez de depender de acertar o momento, o app
// navega, confere onde está e refaz, algumas vezes, até chegar.

export type ResultadoNavegacao = {
  /** Chegou ao destino (ou a tela que pediu saiu, o que só acontece se a navegação andou). */
  ok: boolean;
  /** Quantas vezes o `navegar()` foi chamado (1 = deu certo de primeira). */
  tentativas: number;
};

export async function garantirNavegacao(p: {
  navegar: () => void;
  /** O caminho atual (ex.: `usePathname()`, sem os grupos: `/pc-boas-vindas`). */
  rotaAtual: () => string | null | undefined;
  /** Último segmento do destino (ex.: `pc-boas-vindas`). */
  destino: string;
  /** A tela que navega ainda está montada? Desmontou = a navegação andou: para aqui. */
  viva: () => boolean;
  /** Esperas antes de cada conferência; uma nova tentativa entre elas (padrão: 3 tentativas). */
  esperasMs?: number[];
  dormir?: (ms: number) => Promise<void>;
}): Promise<ResultadoNavegacao> {
  const esperas = p.esperasMs ?? [700, 1500, 3000];
  const dormir = p.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const chegou = () => {
    const rota = p.rotaAtual() ?? '';
    return rota === `/${p.destino}` || rota.endsWith(`/${p.destino}`);
  };

  let tentativas = 0;
  for (const espera of esperas) {
    if (tentativas > 0 && (!p.viva() || chegou())) return { ok: true, tentativas };
    tentativas++;
    p.navegar();
    await dormir(espera);
    if (!p.viva() || chegou()) return { ok: true, tentativas };
  }
  return { ok: false, tentativas };
}
