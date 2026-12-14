// ─────────────────────────────────────────────────────────────────────────────
// Retomada do pós-compra v2 de onde ela parou (01/dez/2026) — regra PURA (sem React Native),
// testada em lib/retomadaPosCompra_test.ts. Quem grava e lê o progresso no aparelho é
// lib/posCompraProgresso.ts.
//
// Antes: fechou o app no meio do pós-compra → a reabertura voltava ao `pc-boas-vindas` e ela
// refazia tudo (dados de 27/11–01/12: 38 de 416 compradoras da 1.66 nunca chegaram ao cadastro,
// e as 2 que voltaram recomeçaram do zero e desistiram de novo). Agora volta à tela em que parou.
//
// Regras:
//   • Só telas do pós-compra contam. A câmera dos produtos (`pc-camera`) retoma na tela de antes
//     ("Vamos ver o que você já tem"): a câmera aberta do nada, sem contexto, confunde. O
//     "gerando" retoma nele mesmo (ele espera a rotina, que a retomada da compra recomeça).
//   • SEM conta: qualquer tela, inclusive o cadastro (`signup`).
//   • COM conta (quem comprou já logada): só se o progresso é
//     desta conta, e nunca no cadastro (ela já tem conta; o fim do fluxo é outro).
//   • Progresso com mais de 7 dias não vale (a mesma validade da fila de produtos de casa).
//   • Ex-convidada que assinou (`ex`): NUNCA retoma (01/dez/2026). Na compra pelo cadeado o
//     progresso dela é gravado no 1º instante, antes de o tutorial dos Grupos tirá-la de lá; a
//     retomada a levaria ao pós-compra completo na próxima abertura — o caminho em que as abas
//     travaram no teste da 1.67 (3). Ela segue pelo caminho de sempre (tutorial dos Grupos / home).
// ─────────────────────────────────────────────────────────────────────────────

/** Telas do pós-compra v2 (pathname do Expo Router, sem os grupos), na ordem do fluxo. */
export const TELAS_POS_COMPRA = [
  '/pc-boas-vindas',
  '/pc-modo-rotina',
  '/pc-criar-rotina',
  '/pc-camera',
  '/pc-gerando',
  '/pc-rotina-pronta',
  '/pc-foto',
  '/pc-projecao',
  '/bv-pacto',
  '/pc-recompensa',
  '/pc-sequencia',
  '/pc-tudo-pronto',
  '/pc-exclusivos',
  '/signup',
] as const;
export type TelaPosCompra = (typeof TELAS_POS_COMPRA)[number];

/** Rota completa de cada tela (para o `router.replace`). */
const ROTA: Record<TelaPosCompra, string> = {
  '/pc-boas-vindas': '/(onboarding)/pc-boas-vindas',
  '/pc-modo-rotina': '/(onboarding)/pc-modo-rotina',
  '/pc-criar-rotina': '/(onboarding)/pc-criar-rotina',
  '/pc-camera': '/(onboarding)/pc-criar-rotina', // câmera → a tela de antes
  '/pc-gerando': '/(onboarding)/pc-gerando',
  '/pc-rotina-pronta': '/(onboarding)/pc-rotina-pronta',
  '/pc-foto': '/(onboarding)/pc-foto',
  '/pc-projecao': '/(onboarding)/pc-projecao',
  '/bv-pacto': '/(onboarding)/bv-pacto',
  '/pc-recompensa': '/(onboarding)/pc-recompensa',
  '/pc-sequencia': '/(onboarding)/pc-sequencia',
  '/pc-tudo-pronto': '/(onboarding)/pc-tudo-pronto',
  '/pc-exclusivos': '/(onboarding)/pc-exclusivos',
  '/signup': '/(onboarding)/signup',
};

export const VALIDADE_PROGRESSO_MS = 7 * 24 * 60 * 60 * 1000;

/** O que fica gravado no aparelho. Só dados do fluxo — nada de foto nem texto dela. */
export type ProgressoPosCompra = {
  v: 1;
  tela: TelaPosCompra;
  /** Quando a tela foi gravada (ISO). */
  em: string;
  /** Quando o pós-compra começou (ISO) — mede o tempo até a retomada. */
  inicioEm: string;
  /** Conta logada quando a tela foi gravada (null = ainda sem conta). */
  uid: string | null;
  /** Ex-convidada que assinou (as boas-vindas ficam no onboarding mesmo com conta). */
  ex: boolean;
  /** Estado do pós-compra v2 (lib/posCompraV2.ts): os produtos aceitos (ids do servidor) etc. */
  aceitos: { fotoId: string; id: string; marca: string; nome: string }[];
  semProdutos: boolean;
  qtdProdutos: number;
};

export function ehTelaPosCompra(pathname: string | null | undefined): pathname is TelaPosCompra {
  return !!pathname && (TELAS_POS_COMPRA as readonly string[]).includes(pathname);
}

/** Lê o que veio do aparelho; qualquer coisa fora do formato = sem progresso. */
export function lerProgressoSerializado(bruto: string | null): ProgressoPosCompra | null {
  if (!bruto) return null;
  try {
    const p = JSON.parse(bruto);
    if (!p || p.v !== 1 || !ehTelaPosCompra(p.tela) || typeof p.em !== 'string' || typeof p.inicioEm !== 'string') return null;
    return {
      v: 1,
      tela: p.tela,
      em: p.em,
      inicioEm: p.inicioEm,
      uid: typeof p.uid === 'string' ? p.uid : null,
      ex: p.ex === true,
      aceitos: Array.isArray(p.aceitos)
        ? p.aceitos.filter((a: any) => a && typeof a.id === 'string' && typeof a.fotoId === 'string')
          .map((a: any) => ({ fotoId: a.fotoId, id: a.id, marca: String(a.marca ?? ''), nome: String(a.nome ?? '') }))
        : [],
      semProdutos: p.semProdutos === true,
      qtdProdutos: Number.isFinite(p.qtdProdutos) ? Number(p.qtdProdutos) : 0,
    };
  } catch {
    return null;
  }
}

export type DecisaoRetomada =
  | { retomar: true; rota: string; tela: TelaPosCompra }
  | { retomar: false; motivo: 'sem_progresso' | 'vencido' | 'ex_convidada' | 'outra_conta' | 'cadastro_com_conta' };

/**
 * Para onde a abertura leva. `uidSessao` = conta logada agora (null = sem conta).
 * Sem conta, quem chama já confirmou que a compra vale (`compraConfirmadaNaRetomada`).
 */
export function decidirRetomada(p: ProgressoPosCompra | null, uidSessao: string | null, agora = Date.now()): DecisaoRetomada {
  if (!p) return { retomar: false, motivo: 'sem_progresso' };
  const em = Date.parse(p.em);
  if (!Number.isFinite(em) || agora - em > VALIDADE_PROGRESSO_MS) return { retomar: false, motivo: 'vencido' };
  // Ex-convidada: nunca retoma, com ou sem sessão (ver o cabeçalho).
  if (p.ex) return { retomar: false, motivo: 'ex_convidada' };
  if (uidSessao) {
    // Com conta: o progresso tem de ser desta conta (gravado com ela logada).
    // Progresso anônimo + sessão = ela criou a conta: o fim do fluxo cuida (tela de espera).
    if (p.uid !== uidSessao) return { retomar: false, motivo: 'outra_conta' };
    if (p.tela === '/signup') return { retomar: false, motivo: 'cadastro_com_conta' };
  }
  return { retomar: true, rota: ROTA[p.tela], tela: p.tela };
}

/** Minutos entre o começo do pós-compra e agora (para o evento), arredondado. */
export function minutosDesde(iso: string, agora = Date.now()): number | null {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.round((agora - t) / 60000)) : null;
}
