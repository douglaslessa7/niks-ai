// ─────────────────────────────────────────────────────────────────────────────
// Progresso do pós-compra v2 no aparelho + lembrete de 10 min (01/dez/2026). A regra de "para
// onde voltar" é pura e testada: lib/retomadaPosCompra.ts. A ORDEM do fluxo não muda (decisão
// do produto): o cadastro continua no fim; aqui só não se perde o caminho.
//
//   • Cada tela do pós-compra grava `{ tela, estado do pós-compra v2 }` (gancho
//     `usePosCompraProgresso`, montado na raiz). A foto de partida, o pacto e os ids dos produtos
//     já ficam no registro da compra (lib/compraPendente.ts → `boasVindas`); este arquivo guarda
//     o resto (a tela e o que só estava na memória: produtos aceitos, "sem produtos").
//   • A reabertura (app/index.tsx) chama `retomarProgresso`, que devolve tudo à memória e diz a
//     rota. Pontos: NADA é creditado aqui. O crédito continua só depois da conta
//     (`creditarBoasVindas`), uma vez por conta (memória + `ja_recebeu` no servidor).
//   • Lembrete: sem conta, uma notificação LOCAL 10 min depois do início do pós-compra ("Falta
//     pouco para garantir seu NIKS Premium"). Cancelada quando a conta aparece ou o fluxo
//     termina. Tocar abre o pós-compra na tela em que ela parou. Sem permissão de notificação,
//     não agenda (o pedido é feito no onboarding; aqui nunca se pede).
//   • Apagado no fim: conta criada e compra concluída (lib/concluirCompra.ts) ou saída das
//     boas-vindas da ex-convidada (components/boasVindas/sairDasBoasVindas.ts).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { usePathname, useRouter } from 'expo-router';
import { usePosCompraV2 } from './posCompraV2';
import { useAcesso } from './acesso';
import { getUserId, peekUserId } from './currentUser';
import { medirToqueSemConta } from './pushToque';
import { TIPO_LEMBRETE_2H } from './regraLembrete2h';
import { supabase } from './supabase';
import { trackFora } from './mixpanel/MixpanelProvider';
import { t } from './i18n';
import {
  decidirRetomada, ehTelaPosCompra, lerProgressoSerializado, minutosDesde,
  type ProgressoPosCompra, type TelaPosCompra,
} from './retomadaPosCompra';

const CHAVE = 'niks:pos_compra_progresso_v1';
export const TIPO_LEMBRETE = 'pos_compra_lembrete';
const ID_LEMBRETE = 'pos-compra-lembrete';
const LEMBRETE_SEGUNDOS = 10 * 60;

let atual: ProgressoPosCompra | null = null;
let escrita: Promise<unknown> = Promise.resolve();
const emFila = <T>(f: () => Promise<T>): Promise<T> => {
  const p = escrita.then(f, f);
  escrita = p.catch(() => {});
  return p;
};

function estadoDoPosCompra() {
  const s = usePosCompraV2.getState();
  return { aceitos: s.aceitos, semProdutos: s.semProdutos, qtdProdutos: s.qtdProdutos };
}

/** Lê do aparelho (e guarda em memória). Nunca lança. */
export async function lerProgresso(): Promise<ProgressoPosCompra | null> {
  try {
    atual = lerProgressoSerializado(await AsyncStorage.getItem(CHAVE));
  } catch {
    atual = null;
  }
  return atual;
}

/** Grava a tela atual (só com o pós-compra v2 rodando). Nunca lança. */
export function gravarTela(tela: TelaPosCompra): Promise<void> {
  return emFila(async () => {
    try {
      if (!usePosCompraV2.getState().ativo) return;
      const anterior = atual ?? (await lerProgresso());
      const novo = !anterior;
      const agora = new Date().toISOString();
      atual = {
        v: 1,
        tela,
        em: agora,
        inicioEm: anterior?.inicioEm ?? agora,
        uid: peekUserId(),
        ex: useAcesso.getState().boasVindasEx,
        ...estadoDoPosCompra(),
      };
      await AsyncStorage.setItem(CHAVE, JSON.stringify(atual));
      // Começo do pós-compra sem conta: agenda o lembrete (uma vez por pós-compra).
      if (novo && !atual.uid) void agendarLembrete();
    } catch (e) {
      console.warn('[posCompraProgresso] não gravou a tela:', e);
    }
  });
}

/** Produtos aceitos / "sem produtos" mudaram: regrava mantendo a tela. */
function regravarEstado(): void {
  if (!atual || !usePosCompraV2.getState().ativo) return;
  void emFila(async () => {
    if (!atual) return;
    atual = { ...atual, ...estadoDoPosCompra(), em: new Date().toISOString() };
    await AsyncStorage.setItem(CHAVE, JSON.stringify(atual)).catch(() => {});
  });
}
usePosCompraV2.subscribe((s, antes) => {
  if (s.aceitos !== antes.aceitos || s.semProdutos !== antes.semProdutos || s.qtdProdutos !== antes.qtdProdutos) regravarEstado();
});

/** Fim do pós-compra (conta criada e compra concluída, ou saída da ex-convidada). Nunca lança. */
export function apagarProgresso(): Promise<void> {
  return emFila(async () => {
    atual = null;
    await AsyncStorage.removeItem(CHAVE).catch(() => {});
    await cancelarLembrete();
  });
}

export type OrigemRetomada = 'abertura' | 'notificacao';

/**
 * Reabertura: decide e, se for retomar, devolve à memória o estado do pós-compra v2 (o resto —
 * foto, pacto, produtos do crédito, análise e rotina — já volta pelo `retomarCompraPendente`).
 * `null` = não retoma (vai pelo caminho de sempre). Nunca lança.
 */
export async function retomarProgresso(uidSessao: string | null, origem: OrigemRetomada): Promise<string | null> {
  try {
    const p = await lerProgresso();
    const d = decidirRetomada(p, uidSessao);
    if (!d.retomar || !p) return null;
    usePosCompraV2.setState({ ativo: true, aceitos: p.aceitos, semProdutos: p.semProdutos, qtdProdutos: p.qtdProdutos });
    // Ex-convidada: as boas-vindas ficam no onboarding mesmo com conta. O crédito pendente dela
    // (se já selou o pacto) segue como sempre: uma vez por conta, garantido no servidor.
    if (p.ex) useAcesso.setState({ boasVindasEx: true });
    trackFora('pos_compra_retomado', {
      tela: d.tela, com_conta: !!uidSessao, origem, minutos_desde_inicio: minutosDesde(p.inicioEm),
      produtos: p.aceitos.length, sem_produtos: p.semProdutos,
    });
    return d.rota;
  } catch (e) {
    console.warn('[posCompraProgresso] retomada falhou:', e);
    return null;
  }
}

/** Há uma retomada do pós-compra desta conta? (o layout do onboarding não a manda para a home) */
export async function retomandoPosCompra(uidSessao: string): Promise<boolean> {
  const p = atual ?? (await lerProgresso());
  return decidirRetomada(p, uidSessao).retomar;
}

// ── Lembrete ────────────────────────────────────────────────────────────────

async function agendarLembrete(): Promise<void> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted') {
      trackFora('pos_compra_lembrete_nao_agendado', { motivo: 'sem_permissao' });
      return;
    }
    await Notifications.cancelScheduledNotificationAsync(ID_LEMBRETE).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: ID_LEMBRETE,
      content: {
        title: t('Falta pouco para garantir seu NIKS Premium'),
        body: t('Toque para continuar de onde parou.'),
        sound: 'default',
        data: { type: TIPO_LEMBRETE },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: LEMBRETE_SEGUNDOS },
    });
    trackFora('pos_compra_lembrete_agendado', { minutos: LEMBRETE_SEGUNDOS / 60 });
  } catch (e) {
    console.warn('[posCompraProgresso] lembrete não agendado:', e);
  }
}

export async function cancelarLembrete(): Promise<void> {
  try { await Notifications.cancelScheduledNotificationAsync(ID_LEMBRETE); } catch { /* nada agendado */ }
}

// A conta apareceu (cadastro ou login): o lembrete não vale mais.
supabase.auth.onAuthStateChange((_, session) => {
  if (session?.user) void cancelarLembrete();
});

/** A abertura veio do toque no lembrete? (app/index.tsx, para o `origem` da retomada) */
export async function aberturaPeloLembrete(): Promise<boolean> {
  try {
    const r = await Notifications.getLastNotificationResponseAsync();
    return (r?.notification.request.content.data as { type?: string } | undefined)?.type === TIPO_LEMBRETE;
  } catch {
    return false;
  }
}

// ── Gancho da raiz ──────────────────────────────────────────────────────────

const tratados = new Set<string>();
let pathnameAtual: string | null = null;

/**
 * Montado no `AppShell` (app/_layout.tsx): grava cada tela do pós-compra e trata o toque no
 * lembrete com o app já aberto (com o app fechado, quem decide é o app/index.tsx).
 */
export function usePosCompraProgresso() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    pathnameAtual = pathname;
    if (ehTelaPosCompra(pathname)) void gravarTela(pathname);
  }, [pathname]);

  useEffect(() => {
    const tratar = async (r: Notifications.NotificationResponse | null, comAppAberto: boolean) => {
      if (!r || r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const tipo = (r.notification.request.content.data as { type?: string } | undefined)?.type;
      // Lembrete de 2 h (lib/lembrete2h.ts) tocado ainda sem conta: só mede; o app/index.tsx (ou a
      // tela em que ela está) segue o pós-compra. Com conta, quem trata é o ToquePush.
      if (tipo === TIPO_LEMBRETE_2H) {
        if (!(await getUserId())) medirToqueSemConta(r);
        return;
      }
      if (tipo !== TIPO_LEMBRETE) return;
      const chave = `${r.notification.request.identifier}|${r.notification.date}`;
      if (tratados.has(chave)) return;
      tratados.add(chave);
      const p = atual ?? (await lerProgresso());
      const uid = peekUserId();
      trackFora('pos_compra_lembrete_aberto', { tela: p?.tela ?? null, com_conta: !!uid });
      // Já no pós-compra (ou ainda na abertura, que decide sozinha): nada a navegar.
      if (!comAppAberto || ehTelaPosCompra(pathnameAtual) || pathnameAtual === '/') return;
      const rota = await retomarProgresso(uid, 'notificacao');
      if (rota) router.replace(rota as never);
    };
    void Notifications.getLastNotificationResponseAsync().then((r) => tratar(r, false)).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((r) => { void tratar(r, true); });
    return () => sub.remove();
  }, [router]);

}
