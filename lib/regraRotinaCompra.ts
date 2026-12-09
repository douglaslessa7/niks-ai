// ─────────────────────────────────────────────────────────────────────────────
// Conclusão ATRASADA da compra x o que ela já fez dentro do app (01/dez/2026).
//
// Caso real (caso de suporte de 30/nov/2026): a conclusão da compra ficou para depois; ela entrou
// no app, fez um scan (02:31) e ganhou uma rotina nova. Às 03:00 a conclusão atrasada gravou o
// scan da compra como o "último scan" e a rotina pré-gerada na compra por cima — outros ativos,
// outros produtos, sem nenhuma explicação.
//
// Regra: o que foi feito DEPOIS da compra vale mais. A conclusão atrasada
//   • grava o scan da compra com a data REAL dele (a da compra), se já existe um scan mais novo;
//   • não grava a rotina pré-gerada (nem pede novos recomendados) se já existe uma rotina mais nova.
// Puro (sem banco): testado em regraRotinaCompra_test.ts.
// ─────────────────────────────────────────────────────────────────────────────

export type DecisaoDaCompra = {
  /** Data a usar no scan da compra (null = agora, como sempre). */
  scanCriadoEm: string | null;
  /** Gravar a rotina da compra em `protocolos` (e pedir os recomendados)? */
  gravarRotina: boolean;
  /** Para o log/Mixpanel. */
  motivo: 'normal' | 'scan_mais_novo' | 'rotina_mais_nova' | 'scan_e_rotina_mais_novos';
};

const t = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

export function decidirGravacaoDaCompra(p: {
  /** Quando a compra começou (registro `onboarding_compra_pendente.criadaEm`). */
  compraEm: string | null | undefined;
  /** `updated_at` da rotina mais recente da conta (null = nenhuma). */
  rotinaMaisNovaEm: string | null | undefined;
  /** `created_at` do scan mais recente da conta (null = nenhum). */
  scanMaisNovoEm: string | null | undefined;
}): DecisaoDaCompra {
  const compra = t(p.compraEm);
  if (Number.isNaN(compra)) return { scanCriadoEm: null, gravarRotina: true, motivo: 'normal' };
  const scanNovo = t(p.scanMaisNovoEm) > compra;
  const rotinaNova = t(p.rotinaMaisNovaEm) > compra;
  return {
    scanCriadoEm: scanNovo ? new Date(compra).toISOString() : null,
    gravarRotina: !rotinaNova,
    motivo: scanNovo && rotinaNova ? 'scan_e_rotina_mais_novos' : rotinaNova ? 'rotina_mais_nova' : scanNovo ? 'scan_mais_novo' : 'normal',
  };
}

/** Perfil sem as respostas que a rotina precisa: sem gravidez E sem queixas (mesma regra do motor). */
export function perfilIncompleto(u: { pregnancy_status?: string | null; concerns?: unknown } | null | undefined): boolean {
  const semGravidez = u?.pregnancy_status == null || u.pregnancy_status === '';
  const semQueixas = !Array.isArray(u?.concerns) || (u!.concerns as unknown[]).length === 0;
  return semGravidez && semQueixas;
}

/**
 * O scan da compra se perdeu entre a compra e o cadastro? (09/dez/2026, "Carregando…" sem fim)
 * Sem foto e sem relatório no aparelho, sem scan já gravado por esta compra e sem nenhum scan
 * na conta: não há de onde tirar a rotina. Antes, a compra terminava como "ok" e ela caía no app
 * sem scan e sem rotina. Agora ela é levada ao scan de novo. Quem já tem scan na conta
 * (ex.: fez um dentro do app) segue como antes.
 */
export function scanDaCompraPerdido(p: { temScanNoAparelho: boolean; scanSalvoDaCompra: string | null | undefined; scanNaConta: boolean }): boolean {
  return !p.temScanNoAparelho && !p.scanSalvoDaCompra && !p.scanNaConta;
}
