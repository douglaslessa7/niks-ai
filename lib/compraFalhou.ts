// Compra "falhou" que a Apple aprova depois (1.69; regra em lib/regraCompraFalhou.ts).
//
// A ponte do Superwall (lib/mixpanel/superwallBridge.tsx) chama `marcarCompraFalhou` no
// `transactionFail`. Por 10 min, ao voltar para a frente e 20 s / 60 s depois da falha, o app
// confere a compra como na espera "Estamos confirmando" (portão e servidor). Quando a Apple
// aprova, o SuperwallKit fica ativo sozinho (ele ouve `Transaction.updates`) e o portão confirma.
//
// Quem libera é a tela que está aberta, como numa compra normal: o paywall do cadastro
// (`paywall-soft`) e, dentro do app (entrada e cadeado), o `AvisoCadeado` do `(app)/_layout`.
// Cada uma se registra com `aoCompraAprovadaDepois`; vale a última registrada. Se nenhuma estiver
// aberta, a aprovação fica guardada e a próxima que se registrar a recebe.
import { AppState, type AppStateStatus } from 'react-native';
import { conferirPortao, compraRecenteNoServidor } from './assinaturaServidor';
import { trackFora } from './mixpanel/MixpanelProvider';
import { compraAprovada, dentroDaJanela, RECONFERIR_APOS_MS } from './regraCompraFalhou';

export type CompraAprovadaDepois = { fonte: 'portao' | 'servidor'; msDesdeFalha: number; origem: string };
type Ouvinte = (c: CompraAprovadaDepois) => void | Promise<void>;

let falhouEm: number | null = null;
let codigoDaFalha: number | null = null;
let emCurso = false;
let pendente: CompraAprovadaDepois | null = null;
let timers: ReturnType<typeof setTimeout>[] = [];
let assinaturaAppState: { remove: () => void } | null = null;
const ouvintes: Ouvinte[] = [];

function parar() {
  falhouEm = null;
  timers.forEach(clearTimeout);
  timers = [];
  assinaturaAppState?.remove();
  assinaturaAppState = null;
}

function entregar(c: CompraAprovadaDepois) {
  const ouvinte = ouvintes[ouvintes.length - 1];
  if (!ouvinte) { pendente = c; return; }
  pendente = null;
  void Promise.resolve(ouvinte(c)).catch(() => {});
}

async function reconferir(origem: string): Promise<void> {
  if (emCurso || !dentroDaJanela(falhouEm, Date.now())) {
    if (!dentroDaJanela(falhouEm, Date.now())) parar();
    return;
  }
  emCurso = true;
  try {
    const [portao, servidor] = await Promise.all([
      conferirPortao().catch(() => null),
      compraRecenteNoServidor('compra').catch(() => null),
    ]);
    const fonte = compraAprovada(portao, servidor);
    if (!fonte || falhouEm === null) return;
    const msDesdeFalha = Date.now() - falhouEm;
    trackFora('compra_aprovada_depois_da_falha', { origem, fonte, ms_desde_falha: msDesdeFalha, codigo: codigoDaFalha });
    parar();
    entregar({ fonte, msDesdeFalha, origem });
  } finally {
    emCurso = false;
  }
}

/** Chamado no `transactionFail` do Superwall. `codigo`: 0 pendente, 1 falha (TransactionError). */
export function marcarCompraFalhou(codigo: number | null): void {
  parar();
  falhouEm = Date.now();
  codigoDaFalha = codigo;
  timers = RECONFERIR_APOS_MS.map((ms) => setTimeout(() => {
    if (AppState.currentState === 'active') void reconferir(`depois_${ms / 1000}s`);
  }, ms));
  assinaturaAppState = AppState.addEventListener('change', (estado: AppStateStatus) => {
    if (estado === 'active') void reconferir('voltou_ao_app');
  });
}

/** A tela que libera o acesso. Devolve a função que tira o registro. */
export function aoCompraAprovadaDepois(ouvinte: Ouvinte): () => void {
  ouvintes.push(ouvinte);
  if (pendente) entregar(pendente);
  return () => {
    const i = ouvintes.lastIndexOf(ouvinte);
    if (i >= 0) ouvintes.splice(i, 1);
  };
}

/** Só para teste no simulador (__DEV__): simula a reconferência sem esperar o app voltar. */
export function reconferirAgoraDev(): Promise<void> {
  return reconferir('dev');
}
