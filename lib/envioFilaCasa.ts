// ─────────────────────────────────────────────────────────────────────────────
// Envio do lote da fila dos produtos de casa (pós-compra), sem reenviar um lote que o servidor
// JÁ criou (1.69, achado de 10/dez/2026 em docs/em-aberto.md). A `montar-rotina-com-produtos`
// grava o lote e responde na hora; se a resposta se perde (rede caiu), antes o app tratava como
// falha, apagava as fotos do bucket e reenviava. O reenvio batia no teto de 1 lote por dia e
// virava `lote_erro` `teto_do_dia`, embora o primeiro lote tivesse dado certo.
//
// Regras:
//   1. Os caminhos das fotos enviadas ficam na fila ANTES de iniciar o lote (`gravarCaminhos`).
//   2. Antes de reenviar, procura um lote desta conta com esses caminhos. Achou: é o dela
//      (enviada, `retomado: 'caminhos'`). Não achou: usa as MESMAS fotos (já estão no bucket).
//   3. Teto do dia com um lote de hoje criado depois da fila: é o dela (`retomado: 'teto'`).
//   4. Fotos do bucket só saem quando o SERVIDOR respondeu com erro. Falha de rede: ficam.
// Sem dependência do app: quem chama passa as operações (lib/filaProdutosCasa.ts). Testado em
// envioFilaCasa_test.ts.
// ─────────────────────────────────────────────────────────────────────────────

export type FilaParaEnvio = {
  /** Quando ela fotografou (a fila foi criada). */
  criadaEm: string;
  /** Lote já criado e confirmado (o app fechou antes de apagar a fila). */
  loteId: string | null;
  /** Caminhos no bucket das fotos já enviadas (regra 1). */
  caminhos?: string[] | null;
};

export type OperacoesEnvio = {
  /** Lote desta conta com estes caminhos (null = nenhum). Lança se não conseguiu consultar. */
  procurarLotePorCaminhos: (caminhos: string[]) => Promise<string | null>;
  /** Lote de hoje (o que conta para o teto) criado a partir de `desde` (null = nenhum). */
  loteDeHojeDepoisDe: (desde: string) => Promise<string | null>;
  /** Envia as fotos ao bucket e devolve os caminhos. */
  enviarFotos: () => Promise<string[]>;
  gravarCaminhos: (caminhos: string[]) => Promise<void>;
  esquecerCaminhos: () => Promise<void>;
  /** Cria o lote no servidor e devolve o código dele. */
  iniciarLote: (caminhos: string[]) => Promise<string>;
  removerFotos: (caminhos: string[]) => Promise<void>;
  /** O erro é o teto de 1 lote por dia (429)? */
  ehTeto: (e: unknown) => boolean;
};

export type FimDoEnvio =
  | { fim: 'enviada'; loteId: string; retomado: false | 'fila' | 'caminhos' | 'teto' }
  | { fim: 'teto_do_dia' };

/** O servidor respondeu (4xx/5xx, ou 2xx sem o que devia)? Sem resposta (rede) = false. */
export function ehErroDoServidor(e: unknown): boolean {
  const err = e as any;
  if (err?.servidor === true) return true;
  const status = Number(err?.context?.status ?? err?.status);
  return Number.isFinite(status) && status >= 400;
}

/**
 * Envia (ou reconhece) o lote da fila. Devolve `enviada` (com o código) ou `teto_do_dia`.
 * Qualquer outra falha LANÇA (quem chama conta a tentativa e tenta de novo depois).
 */
export async function enviarLoteDaFila(f: FilaParaEnvio, op: OperacoesEnvio): Promise<FimDoEnvio> {
  if (f.loteId) return { fim: 'enviada', loteId: f.loteId, retomado: 'fila' };

  const jaEnviadas = f.caminhos?.length ? f.caminhos : null;
  if (jaEnviadas) {
    const achado = await op.procurarLotePorCaminhos(jaEnviadas);
    if (achado) return { fim: 'enviada', loteId: achado, retomado: 'caminhos' };
  }

  const caminhos = jaEnviadas ?? await op.enviarFotos();
  if (!jaEnviadas) await op.gravarCaminhos(caminhos);

  try {
    const loteId = await op.iniciarLote(caminhos);
    return { fim: 'enviada', loteId, retomado: false };
  } catch (e) {
    if (op.ehTeto(e)) {
      const deHoje = await op.loteDeHojeDepoisDe(f.criadaEm);
      if (deHoje) {
        // O lote dela já existe. Estas fotos só sobram se foram enviadas agora (as reaproveitadas
        // podem ser as do próprio lote achado).
        if (!jaEnviadas) await op.removerFotos(caminhos).catch(() => {});
        return { fim: 'enviada', loteId: deHoje, retomado: 'teto' };
      }
      await op.removerFotos(caminhos).catch(() => {});
      await op.esquecerCaminhos();
      return { fim: 'teto_do_dia' };
    }
    if (ehErroDoServidor(e)) {
      // O servidor recusou: o lote não existe, então as fotos não servem para nada.
      await op.removerFotos(caminhos).catch(() => {});
      await op.esquecerCaminhos();
    }
    // Rede (sem resposta): o lote pode ter sido criado. Fotos e caminhos ficam para a próxima.
    throw e;
  }
}
