// ─────────────────────────────────────────────────────────────────────────────
// Crédito das boas-vindas pós-compra (30/nov/2026) — o NÚCLEO, sem React nem rede: recebe as
// dependências (`DepsCredito`) e é testado em lib/creditoBoasVindas_test.ts. Quem usa no app é
// `creditarBoasVindas` (lib/boasVindas.ts), que liga as dependências de verdade.
//
// UM caminho para os dois jeitos de sair das boas-vindas:
//   • 'cadastro'      — conta criada agora (ou já logada pelo "Entrar"): tela de espera
//                       (lib/concluirCompra.ts);
//   • 'ex_convidada'  — quem era convidada e acabou de assinar: sai das boas-vindas direto para a
//                       home, sem cadastro nem tela de espera (components/boasVindas/sairDasBoasVindas.ts).
//                       Antes ela perdia os +100 do pacto, os +20 por produto e a foto de partida.
// O que faz (só se ela selou o pacto): foto de partida → Foto do dia 1 + foto de perfil (se ainda
// não houver); servidor credita pacto + produtos (`cartas` → `boas_vindas`, com `produtos_ids`).
// Sem rede: guarda o pendente; o próximo `estadoCartas()` tenta de novo.
// Nunca credita duas vezes: trava na memória por conta (esta abertura do app) e, no servidor,
// `boas_vindas` é uma vez por conta (`ja_recebeu`).
// ─────────────────────────────────────────────────────────────────────────────

export type OrigemCredito = 'cadastro' | 'ex_convidada';

/** O que fica guardado das boas-vindas (memória + registro da compra pendente). */
export type DadosBoasVindas = {
  fotoUri: string | null;
  pactoEm: string | null;
  /** Builds até a 1.67: só o número de produtos (fotos). */
  produtos?: number;
  /** Desde 30/nov/2026: ids dos produtos de casa aceitos (`identificar-produto-casa`). */
  produtosIds?: string[];
};

export type PedidoBoasVindas = { acao: 'boas_vindas'; produtos_ids: string[] } | { acao: 'boas_vindas'; produtos: number };
export type RespostaBoasVindas = { ok?: boolean; motivo?: string; pontos?: number } | null | undefined;

export type DepsCredito = {
  chamarCartas: (pedido: PedidoBoasVindas) => Promise<RespostaBoasVindas>;
  /** Foto de partida → Foto do dia + perfil. Nunca lança. */
  subirFotoPartida: (uid: string, fotoUri: string) => Promise<void>;
  guardarPendente: (p: { uid: string; pedido: PedidoBoasVindas }) => Promise<void>;
  limparPendente: () => Promise<void>;
  invalidar: () => Promise<void>;
  registrarResposta: (r: RespostaBoasVindas, produtos: number, origem: OrigemCredito) => void;
};

export const PRODUTOS_MAX_CREDITO = 7;

/** O pedido ao servidor: ids (app novo) ou o número (registro de uma build antiga). */
export function pedidoDasBoasVindas(bv: DadosBoasVindas): PedidoBoasVindas {
  if (Array.isArray(bv.produtosIds)) {
    const ids = [...new Set(bv.produtosIds.filter((x) => typeof x === 'string' && x))].slice(0, PRODUTOS_MAX_CREDITO);
    return { acao: 'boas_vindas', produtos_ids: ids };
  }
  return { acao: 'boas_vindas', produtos: Math.max(0, Math.min(PRODUTOS_MAX_CREDITO, Math.trunc(bv.produtos ?? 0) || 0)) };
}

const qtd = (p: PedidoBoasVindas) => ('produtos_ids' in p ? p.produtos_ids.length : p.produtos);

export type ResultadoCredito = 'sem_pacto' | 'ja_feito' | 'creditado' | 'recusado' | 'pendente';

/** Contas já creditadas nesta abertura do app (a 2ª chamada — tela de espera de novo, ex-convidada
 *  que depois cai na tela de espera — não faz nada). */
const feitas = new Set<string>();
export function _zerarCreditoParaTestes() { feitas.clear(); }

export async function creditarBoasVindasCom(
  deps: DepsCredito, uid: string, bv: DadosBoasVindas | null | undefined, origem: OrigemCredito,
): Promise<ResultadoCredito> {
  if (!bv?.pactoEm) return 'sem_pacto';
  if (feitas.has(uid)) return 'ja_feito';
  feitas.add(uid); // já na entrada: duas chamadas ao mesmo tempo não creditam as duas

  if (bv.fotoUri) await deps.subirFotoPartida(uid, bv.fotoUri);

  const pedido = pedidoDasBoasVindas(bv);
  for (let i = 0; i < 2; i++) {
    try {
      const r = await deps.chamarCartas(pedido);
      deps.registrarResposta(r, qtd(pedido), origem);
      await deps.limparPendente();
      await deps.invalidar();
      return r && r.ok === false ? 'recusado' : 'creditado';
    } catch (e) {
      console.warn(`[boasVindas] pontos não creditados (tentativa ${i + 1}):`, e);
    }
  }
  // Sem rede agora: o próximo estado das cartas tenta de novo (`cartasServidor.estadoCartas`).
  await deps.guardarPendente({ uid, pedido });
  return 'pendente';
}
