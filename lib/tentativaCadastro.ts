// Tentativas de criar conta na tela "Criar Conta" (1.72): mede toque, cancelamento, erro e
// demora de cada opção, e destrava o botão quando uma etapa passa do limite.
//
// Regras:
// • Uma tentativa por vez. Enquanto ela carrega, `iniciar` devolve null.
// • O limite é por ETAPA, não do toque ao fim: na `janela` quem demora é a pessoa (senha, Face ID,
//   escolher a conta), e um limite curto cortaria quem está digitando.
// • Passou do limite: registra `signup_timed_out`, destrava e avisa (`aoPassarDoLimite`). Na etapa `login` o pedido também é
//   cancelado (`sinal`), para ele não terminar depois por cima de outra conta.
// • A resposta que chega atrasada ainda vale, se ela não começou outra tentativa (`vale`).
//
// Puro (sem React Native nem Supabase) para testar no Deno.
// Nunca manda a mensagem do erro: ela pode trazer e-mail. Só o código (`tipoDoErro`).

export type MetodoCadastro = 'apple' | 'google' | 'email';
/** `janela`: Apple/Google na tela · `login`: pedido ao Supabase · `gravacao`: conta já criada, gravando compra e perfil. */
export type EtapaCadastro = 'janela' | 'login' | 'gravacao';

export const LIMITE_ETAPA_MS: Record<EtapaCadastro, number> = {
  janela: 120_000,
  login: 30_000,
  gravacao: 60_000,
};

type Track = (evento: string, props: Record<string, unknown>) => void;

/** A pessoa fechou a janela do Google. A "Criar Conta" não mostra alerta; a tela de Login ainda mostra a mensagem. */
export class LoginCancelado extends Error {
  get code() { return 'LOGIN_CANCELADO'; }
}
/** Ela já começou outra tentativa: esta não pode seguir para o Supabase. */
export class TentativaDescartada extends Error {
  get code() { return 'TENTATIVA_DESCARTADA'; }
}

export const foiCancelado = (e: unknown): boolean => (e as any)?.code === 'LOGIN_CANCELADO';

const CODIGO = /^[A-Za-z0-9_.-]{1,60}$/;

/** Código do erro, sem texto livre. Sem código conhecido: o status HTTP, o nome da classe ou `desconhecido`. */
export function tipoDoErro(e: unknown): string {
  const erro = e as { code?: unknown; status?: unknown; name?: unknown } | null | undefined;
  // supabase-js: pedido que não chegou ao servidor (sem internet, conexão caiu).
  if (erro?.name === 'AuthRetryableFetchError' && !erro.status) return 'sem_conexao';
  const code = typeof erro?.code === 'number' ? String(erro.code) : erro?.code;
  if (typeof code === 'string' && CODIGO.test(code)) return code;
  if (typeof erro?.status === 'number' && erro.status > 0) return `http_${erro.status}`;
  if (typeof erro?.name === 'string' && erro.name !== 'Error' && CODIGO.test(erro.name)) return erro.name;
  return 'desconhecido';
}

export type Tentativa = {
  metodo: MetodoCadastro;
  /** Cancela o pedido de login quando a etapa `login` passa do limite ou a tentativa é abandonada. */
  sinal: AbortSignal;
  /** Entra na etapa e recomeça o limite. Se já tinha passado do limite e ainda vale, trava de novo. */
  etapa(e: EtapaCadastro): void;
  /** false quando outra tentativa começou ou esta foi abandonada: o resultado dela é ignorado. */
  vale(): boolean;
  /** Registra o erro. Devolve true se a tela deve mostrar o alerta (a tentativa ainda vale e não foi cancelada pelo limite). */
  erro(e: unknown): boolean;
  /** Fechou a janela da Apple ou do Google. */
  cancelou(): void;
  /** Terminou sem navegar: destrava. */
  soltar(): void;
  /** Terminou navegando: para o limite e deixa travado até a tela sair. */
  concluir(): void;
};

export function criarTentativas(deps: {
  track: Track;
  /** Opção carregando agora, ou null (botões livres). */
  aoMudar: (metodo: MetodoCadastro | null) => void;
  /** O botão destravou porque a etapa passou do limite: a tela mostra o aviso. */
  aoPassarDoLimite?: (metodo: MetodoCadastro) => void;
  limites?: Record<EtapaCadastro, number>;
}) {
  const limites = deps.limites ?? LIMITE_ETAPA_MS;
  type Interna = { t: Tentativa; etapa: EtapaCadastro; travada: boolean; parar: () => void; abortar: () => void };
  let atual: Interna | null = null;

  const iniciar = (metodo: MetodoCadastro, primeira: EtapaCadastro): Tentativa | null => {
    if (atual?.travada) return null;
    atual?.abortar();

    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pedidoCancelado = false;
    const vale = () => atual === eu;
    const parar = () => clearTimeout(timer);
    const soltar = () => {
      parar();
      if (!vale()) return;
      eu.travada = false;
      deps.aoMudar(null);
    };

    const t: Tentativa = {
      metodo,
      sinal: ctrl.signal,
      vale,
      soltar,
      concluir: parar,
      etapa(e) {
        parar();
        if (!vale()) return;
        eu.etapa = e;
        pedidoCancelado = false;
        if (!eu.travada) { eu.travada = true; deps.aoMudar(metodo); }
        timer = setTimeout(() => {
          if (!vale()) return;
          deps.track('signup_timed_out', { method: metodo, etapa: e, limite_s: Math.round(limites[e] / 1000) });
          soltar();
          if (e === 'login') { pedidoCancelado = true; ctrl.abort(); }
          deps.aoPassarDoLimite?.(metodo);
        }, limites[e]);
      },
      erro(err) {
        // O limite do login cancelou o pedido: o erro é esse cancelamento, já registrado.
        if (!vale() || pedidoCancelado) return false;
        deps.track('signup_failed', { method: metodo, etapa: eu.etapa, erro_tipo: tipoDoErro(err) });
        return true;
      },
      cancelou() {
        if (!vale()) return;
        deps.track('signup_cancelled', { method: metodo, etapa: eu.etapa, motivo: 'fechou_janela' });
      },
    };
    const eu: Interna = { t, etapa: primeira, travada: false, parar, abortar: () => { parar(); ctrl.abort(); } };
    atual = eu;
    t.etapa(primeira);
    return t;
  };

  /** Saiu do formulário de e-mail. Com a conta já criada (`gravacao`) a tentativa segue até o fim. */
  const voltouDoEmail = (parado: 'formulario' | 'confirmacao' = 'formulario') => {
    const emCurso = atual?.travada && atual.t.metodo === 'email' ? atual : null;
    deps.track('signup_cancelled', { method: 'email', etapa: emCurso?.etapa ?? parado, motivo: 'voltou' });
    if (emCurso && emCurso.etapa !== 'gravacao') {
      emCurso.abortar();
      atual = null;
      deps.aoMudar(null);
    }
  };

  /** A tela saiu: nenhum limite dispara depois. */
  const encerrar = () => atual?.parar();

  return { iniciar, voltouDoEmail, encerrar };
}

// ── Cancelamento do pedido de login ─────────────────────────────────────────
// O supabase-js não aceita `signal` no login. O `fetch` do cliente (lib/supabase.ts) lê este sinal
// e o coloca só nos pedidos que criam a sessão; os demais pedidos não mudam.
let sinalDoLogin: AbortSignal | null = null;

/** Chamar logo antes do pedido de login. Vale para UM pedido: o próximo login (outra tela) não herda. */
export function usarSinalNoLogin(sinal: AbortSignal | null): void {
  sinalDoLogin = sinal;
}

const CRIA_SESSAO = /\/auth\/v1\/(token\?grant_type=id_token|signup)(?:[&?]|$)/;

export function comSinalDoLogin(input: unknown, init?: RequestInit): RequestInit | undefined {
  if (!sinalDoLogin || typeof input !== 'string' || !CRIA_SESSAO.test(input)) return init;
  const signal = sinalDoLogin;
  sinalDoLogin = null;
  return { ...init, signal };
}
