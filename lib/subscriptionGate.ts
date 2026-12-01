// Verificação de assinatura "fail closed" do caminho paywall → cadastro → app.
//
// REGRA DE NEGÓCIO (out/2026): a tela de cadastro (`(onboarding)/signup.tsx`) só
// aparece para quem tem assinatura CONFIRMADA. Qualquer outra resposta — erro, timeout,
// sem internet, resposta estranha — conta como "sem assinatura" e a usuária volta para o
// paywall. Na dúvida, paywall.
//
// Quem decide é o Superwall e depois o servidor (prova da Apple). O RevenueCat saiu (legado;
// docs/revenuecat-legado.md). Compra ligada a outra conta vai ao paywall.
//
// Uma assinatura que já existe no Apple ID conta como "pagou", mas SÓ quando a usuária toca em
// "Restaurar compra": o Superwall restaura e a prova da Apple liga a compra à conta.
//
// Ver "Guard de assinatura" (seção 15) no README.
import { Alert } from 'react-native';
import { conferirPortao, restaurarPeloSuperwall, type OrigemTransferencia } from './assinaturaServidor';
import { t } from './i18n';

// RevenueCat removido (branch `remover-revenuecat`, 01/dez/2026): o portão é SÓ Superwall →
// servidor (prova da Apple). Mapa e roteiro de teste: docs/revenuecat-legado.md.

/** Resolve com o valor, ou `null` se a promessa falhar ou passar de `ms`. Nunca lança. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(null); },
    );
  });
}

/** Teto genérico para chamadas de rede no caminho do portão: sem resposta, o fluxo segue. */
export function comTeto<T>(promise: Promise<T>, ms = 8000): Promise<T | null> {
  return withTimeout(promise, ms);
}

type Source =
  | 'cache'    // só confere (Superwall → servidor)
  | 'sync'     // logo depois de uma compra: confere (o Superwall já sabe da compra)
  | 'restore'; // SÓ depois de a usuária tocar em "Restaurar compra": restaura pelo Superwall e confere

/** Uma tentativa do portão, para os eventos `compra_confirmada` / `compra_sem_confirmacao`. */
export type TentativaPortao = {
  superwall: 'ACTIVE' | 'INACTIVE' | null;
  servidor: boolean | null;
  outra_conta: boolean;
  transferencia_falhou: boolean;
  ms: number;
};

export type ResultadoPortao = {
  ok: boolean;
  /** Quem confirmou: o Superwall/servidor (`conferirPortao`). */
  fonte: 'portao' | null;
  com_sessao: boolean;
  tentativas: TentativaPortao[];
  ms_total: number;
};

/**
 * `true` SÓ com assinatura confirmada: Superwall → servidor (prova da Apple).
 * Nenhuma confirmação → `false`. Nunca lança.
 */
export async function confirmPremium(opcoes: Parameters<typeof confirmarPremiumDetalhado>[0]): Promise<boolean> {
  return (await confirmarPremiumDetalhado(opcoes)).ok;
}

/** O mesmo `confirmPremium`, com o detalhe de cada tentativa (para medir a compra). Nunca lança. */
export async function confirmarPremiumDetalhado({
  source = 'cache',
  attempts = 1,
  label,
  transferir,
  onTransferenciaFalhou,
}: {
  source?: Source;
  attempts?: number;
  label: string;
  /** Só quando ela comprou ou restaurou neste aparelho: traz a compra de outra conta para esta. */
  transferir?: OrigemTransferencia;
  onTransferenciaFalhou?: () => void;
}): Promise<ResultadoPortao> {
  const inicio = Date.now();
  const r: ResultadoPortao = { ok: false, fonte: null, com_sessao: false, tentativas: [], ms_total: 0 };
  const fim = (ok: boolean, fonte: ResultadoPortao['fonte']) => ({ ...r, ok, fonte, ms_total: Date.now() - inicio });
  // Restaurar: o Superwall pede à Apple as compras deste Apple ID antes de conferir (a prova da
  // Apple vai junto com `transferir`, dentro do `conferirPortao`).
  if (source === 'restore') await restaurarPeloSuperwall();
  for (let i = 1; i <= attempts; i++) {
    const t0 = Date.now();
    const c = await conferirPortao(transferir);
    r.com_sessao = !!c.token;
    const tentativa: TentativaPortao = {
      superwall: c.superwall, servidor: c.servidor, outra_conta: c.outraConta, transferencia_falhou: c.transferenciaFalhou, ms: 0,
    };
    r.tentativas.push(tentativa);
    if (c.transferenciaFalhou) onTransferenciaFalhou?.();
    tentativa.ms = Date.now() - t0;
    if (c.outraConta) return fim(false, null);
    if (c.confirmado) return fim(true, 'portao');
    if (i < attempts) await new Promise((res) => setTimeout(res, 1500));
  }
  return fim(false, null);
}

const AVISO_TRANSFERENCIA = {
  titulo: t('Não conseguimos transferir sua assinatura'),
  texto: t('Sua assinatura da Apple está ligada a outra conta do NIKS e não conseguimos trazê-la para esta conta agora. Confira sua internet e toque em "Restaurar compra". Se continuar, escreva para support@niksaiapp.com.'),
  botao: t('Entendi'),
};

/** Resolve quando ela fecha o aviso, para o paywall não abrir por cima dele. */
export function avisarTransferenciaFalhou(): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(AVISO_TRANSFERENCIA.titulo, AVISO_TRANSFERENCIA.texto, [
      { text: AVISO_TRANSFERENCIA.botao, onPress: () => resolve() },
    ], { cancelable: false });
  });
}
