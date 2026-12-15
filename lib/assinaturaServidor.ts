// ─────────────────────────────────────────────────────────────────────────────
// Assinatura conferida no SERVIDOR (fase 3 — grupos). A compra acontece antes da conta, então
// o evento de loja (webhook do Superwall → `assinaturas_loja`) chega só com ids anônimos.
//
// Parte B, Fase 0A (08/nov/2026): a cada abertura com sessão, o app manda ao servidor os ids
// anônimos deste aparelho (Superwall e, enquanto existir, RevenueCat) e o que ele mesmo vê
// (`premium`). O servidor liga as compras à conta e registra se os dois discordam. Antes ia
// só o id do RevenueCat, uma vez por conta: as compras novas, que chegam com o id do
// Superwall, nunca eram ligadas.
// Também identifica a conta no Superwall, para as próximas compras já chegarem com ela.
// Nunca bloqueia nada: é só para o servidor saber.
// ─────────────────────────────────────────────────────────────────────────────
import { SuperwallExpoModule, useSuperwallStore } from 'expo-superwall';
import { comprovantesApple } from './comprovanteApple';
import { fetchComSessao, supabase } from './supabase';
import { transacaoDaCompraRecente } from './transacaoDaCompra';
import { getCustomerInfo, isPremium } from './revenuecat';

const FN_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/assinatura`;
const FN_COMPROVANTE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/comprovar-assinatura`;
const FN_CONFIRMAR_COMPRA = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/confirmar-compra`;
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const PREFIXO_SUPERWALL = '$SuperwallAlias:';
const ESPERA_SUPERWALL_MS = 10000;
// ⚠️ Ligado para o teste junto com a compra sandbox (08/nov/2026). Se o A/B do paywall mudar,
// voltar para false.
const IDENTIFY_LIGADO = true;

let emAndamento = false;

/** O SDK do Superwall não pode ser chamado antes de configurado. */
function superwallPronto(esperaMs = ESPERA_SUPERWALL_MS): Promise<boolean> {
  if (useSuperwallStore.getState().isConfigured) return Promise.resolve(true);
  return new Promise((resolve) => {
    const fim = (ok: boolean) => { clearTimeout(t); parar(); resolve(ok); };
    const t = setTimeout(() => fim(false), esperaMs);
    const parar = useSuperwallStore.subscribe((s) => { if (s.isConfigured) fim(true); });
  });
}

/** Devolve o id anônimo da compra e identifica a conta no Superwall. */
async function identidadeSuperwall(uid: string): Promise<string | null> {
  try {
    if (!(await superwallPronto())) return null;
    const store = useSuperwallStore.getState();
    const attrs = await store.getUserAttributes();
    const atual = typeof attrs?.appUserId === 'string' ? attrs.appUserId : '';
    // Identificado como outra conta: esse id anônimo não é desta pessoa.
    if (atual && atual !== uid) {
      if (IDENTIFY_LIGADO) await store.identify(uid);
      return null;
    }
    const alias = typeof attrs?.aliasId === 'string' ? attrs.aliasId : '';
    if (!atual && IDENTIFY_LIGADO) await store.identify(uid);
    if (!alias) return null;
    return alias.startsWith(PREFIXO_SUPERWALL) ? alias : `${PREFIXO_SUPERWALL}${alias}`;
  } catch {
    return null;
  }
}

/** Confere a assinatura no servidor e liga as compras anônimas à conta logada. */
export async function vincularAssinatura(uid: string): Promise<void> {
  if (emAndamento) return;
  emAndamento = true;
  try {
    const superwallId = await identidadeSuperwall(uid);
    const info = await getCustomerInfo().catch(() => null);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const headers = { Authorization: `Bearer ${session.access_token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' };
    // Prova da Apple (0B): vai antes, para o `conferir` já ver a compra ligada.
    const jws = await comprovantesApple();
    if (jws.length) await fetchComSessao(FN_COMPROVANTE, { method: 'POST', headers, body: JSON.stringify({ jws }) }).catch(() => {});
    await fetchComSessao(FN_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        acao: 'conferir',
        rc_id: info?.originalAppUserId ?? null,
        superwall_id: superwallId,
        premium: info ? isPremium(info) : null,
      }),
    });
  } catch {
    // sem rede: tenta na próxima abertura
  } finally {
    emAndamento = false;
  }
}

/** Por que a compra pode mudar de conta: só quando ela comprou ou restaurou neste aparelho. */
export type OrigemTransferencia = 'restaurar' | 'compra' | 'cadastro';

/** Liga a compra à conta logada pela prova da Apple. Usado logo depois do cadastro. */
export async function enviarComprovantes(transferir?: OrigemTransferencia): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const jws = await comprovantesApple();
    if (jws.length) await fetchComSessao(FN_COMPROVANTE, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ jws, transferir }) });
  } catch {
    // tenta de novo na próxima abertura
  }
}

/** Ao sair da conta: a próxima pessoa do aparelho recebe um id anônimo novo. */
export async function limparIdentidadeSuperwall(): Promise<void> {
  try {
    const store = useSuperwallStore.getState();
    if (store.isConfigured) await store.reset();
  } catch {
    // não impede a saída da conta
  }
}

const TETO_MS = 4000;
const ESPERA_PORTAO_MS = 5000;

function comTeto<T>(p: Promise<T>, ms = TETO_MS): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

const cabecalhos = (token: string) => ({ Authorization: `Bearer ${token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' });

type StatusSuperwall = 'ACTIVE' | 'INACTIVE' | null;

/** `null` = sem resposta (não configurado, erro ou UNKNOWN depois de alguns segundos). */
async function statusSuperwall(): Promise<StatusSuperwall> {
  if (!(await superwallPronto(ESPERA_PORTAO_MS))) return null;
  for (let i = 0; i < 3; i++) {
    const st = await comTeto(SuperwallExpoModule.getSubscriptionStatus());
    if (st?.status === 'ACTIVE' || st?.status === 'INACTIVE') return st.status;
    if (i < 2) await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

async function servidorConfirma(token: string): Promise<boolean | null> {
  const resp = await comTeto(fetchComSessao(FN_URL, { method: 'POST', headers: cabecalhos(token), body: JSON.stringify({ acao: 'status' }) }));
  if (!resp?.ok) return null;
  const r = await comTeto(resp.json());
  return typeof r?.assinante === 'boolean' ? r.assinante : null;
}

/** 1.64: o servidor diz se ESTA conta é assinante (`null` = sem sessão ou sem resposta). */
export async function assinanteNoServidor(): Promise<boolean | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return null;
    return await servidorConfirma(session.access_token);
  } catch {
    return null;
  }
}

/** Manda a prova da Apple ao servidor. Sem comprovante ou sem resposta, tudo zero: na dúvida, sem conflito. */
async function enviarProvaApple(token: string, transferir?: OrigemTransferencia): Promise<{ ligadas: number; conflitos: number }> {
  const nada = { ligadas: 0, conflitos: 0 };
  const jws = await comprovantesApple();
  if (!jws.length) return nada;
  const resp = await comTeto(fetchComSessao(FN_COMPROVANTE, { method: 'POST', headers: cabecalhos(token), body: JSON.stringify({ jws, transferir }) }));
  if (!resp?.ok) return nada;
  const r = await comTeto(resp.json());
  return { ligadas: Number(r?.ligadas) || 0, conflitos: Number(r?.conflitos) || 0 };
}

export type ConferenciaPortao = {
  confirmado: boolean;
  /** Compra ligada a outra conta: vai ao paywall, e o RevenueCat não pode liberar. */
  outraConta: boolean;
  /** Tentou trazer a compra para esta conta e o servidor recusou. */
  transferenciaFalhou: boolean;
  superwall: StatusSuperwall;
  servidor: boolean | null;
  token: string | null;
};

/**
 * Parte B, Fase 0C, Etapa 1: Superwall → servidor. Quem chama (`confirmPremium`) usa o
 * RevenueCat só como reserva. Sem sessão, só o Superwall pode responder. Nunca lança.
 */
/**
 * Para a pergunta "usar a assinatura desta Apple ID nesta conta?" (`deveriaPerguntar`):
 * o Superwall vê assinatura no Apple ID e, com sessão, se o servidor diz que é de outra conta.
 * Só lê: não manda `transferir`. Na dúvida, sem assinatura (não pergunta).
 */
export async function assinaturaDoAppleId(): Promise<{ superwallAtivo: boolean; temSessao: boolean; outraConta: boolean }> {
  try {
    const superwallAtivo = (await statusSuperwall()) === 'ACTIVE';
    const { data: { session } } = await supabase.auth.getSession();
    if (!superwallAtivo || !session) return { superwallAtivo, temSessao: !!session, outraConta: false };
    const c = await conferirPortao();
    return { superwallAtivo, temSessao: true, outraConta: c.outraConta };
  } catch {
    return { superwallAtivo: false, temSessao: false, outraConta: false };
  }
}

export async function conferirPortao(transferir?: OrigemTransferencia): Promise<ConferenciaPortao> {
  const base: ConferenciaPortao = { confirmado: false, outraConta: false, transferenciaFalhou: false, superwall: null, servidor: null, token: null };
  try {
    base.superwall = await statusSuperwall();
    const { data: { session } } = await supabase.auth.getSession();
    base.token = session?.access_token ?? null;
    if (!base.token) return { ...base, confirmado: base.superwall === 'ACTIVE' };
    base.servidor = await servidorConfirma(base.token);
    if (base.servidor === true) return { ...base, confirmado: true };
    // Com `transferir` a prova vai mesmo sem o Superwall ativo: logo depois da restauração ele
    // pode ainda não ter atualizado, e a própria Apple confirma a assinatura.
    if (base.superwall !== 'ACTIVE' && !transferir) return base;
    const prova = await enviarProvaApple(base.token, transferir);
    if (prova.conflitos > 0 && prova.ligadas === 0) {
      return { ...base, outraConta: true, transferenciaFalhou: !!transferir };
    }
    return { ...base, confirmado: base.superwall === 'ACTIVE' || (!!transferir && prova.ligadas > 0) };
  } catch {
    return base;
  }
}

/** Registra que o RevenueCat discordou da decisão. Só com sessão. Nunca lança. */
export async function registrarDiscordanciaRc(c: ConferenciaPortao, rc: boolean | null): Promise<void> {
  if (!c.token) return;
  try {
    await comTeto(fetchComSessao(FN_URL, {
      method: 'POST',
      headers: cabecalhos(c.token),
      body: JSON.stringify({ acao: 'discordancia_rc', rc, superwall: c.superwall }),
    }));
  } catch {
    // é só medição
  }
}

// ── Compra que o aparelho não confirma (correção 2b, 26/nov/2026) ───────────────────────────
// O Superwall disse "comprou", mas o status no aparelho não ficou ativo (assinatura sandbox
// travada do TestFlight; em produção, atraso da loja). O webhook da loja chega ao servidor em
// ~10 s com o id anônimo deste aparelho: a função `confirmar-compra` (migration 20261230120000)
// diz se a compra saiu DESTE aparelho há pouco. Sem conta, só lê; com conta, também liga a
// compra à conta (e, com `transferir`, traz de outra conta: ela comprou aqui nesta sessão).

/** Id anônimo do Superwall deste aparelho (`$SuperwallAlias:<uuid>`). Não identifica a conta. */
export async function aliasSuperwallDoAparelho(): Promise<string | null> {
  try {
    if (!(await superwallPronto(ESPERA_PORTAO_MS))) return null;
    const attrs = await useSuperwallStore.getState().getUserAttributes();
    const alias = typeof attrs?.aliasId === 'string' ? attrs.aliasId : '';
    if (!alias) return null;
    return alias.startsWith(PREFIXO_SUPERWALL) ? alias : `${PREFIXO_SUPERWALL}${alias}`;
  } catch {
    return null;
  }
}

export type CompraNoServidor = {
  confirmado: boolean;
  produto: string | null;
  /** Só com conta: a compra ficou ligada a ela e ela é assinante segundo o servidor. */
  ligada?: boolean;
  assinante?: boolean;
};

/** `null` = sem id do Superwall, sem rede ou erro. Nunca lança. */
export async function compraRecenteNoServidor(transferir?: OrigemTransferencia): Promise<CompraNoServidor | null> {
  try {
    // O id anônimo do aparelho e, se houve compra aqui na última hora, o id da transação
    // (o servidor usa quando o webhook veio com o id anônimo antigo — 1.68 (2)). Basta um dos dois.
    const [alias, transacao] = await Promise.all([aliasSuperwallDoAparelho(), transacaoDaCompraRecente()]);
    if (!alias && !transacao) return null;
    const { data: { session } } = await supabase.auth.getSession();
    const resp = await comTeto(fetchComSessao(FN_CONFIRMAR_COMPRA, {
      method: 'POST',
      headers: cabecalhos(session?.access_token ?? ANON_KEY),
      body: JSON.stringify({ superwall_id: alias ?? undefined, transacao: transacao ?? undefined, transferir: session ? transferir : undefined }),
    }));
    if (!resp?.ok) return null;
    const r = await comTeto(resp.json());
    if (typeof r?.confirmado !== 'boolean') return null;
    return {
      confirmado: r.confirmado,
      produto: typeof r.produto === 'string' ? r.produto : null,
      ...(typeof r.ligada === 'boolean' ? { ligada: r.ligada } : {}),
      ...(typeof r.assinante === 'boolean' ? { assinante: r.assinante } : {}),
    };
  } catch {
    return null;
  }
}
