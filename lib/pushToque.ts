// ─────────────────────────────────────────────────────────────────────────────
// Roteador ÚNICO do toque nas notificações (locais e do servidor). Antes cada tela
// lia `getLastNotificationResponseAsync` e limpava a resposta — quem montasse primeiro
// engolia o toque das outras. Agora só `useToquePush` (montado no layout do (app)) lê
// a resposta que abriu o app e as que chegam com ele aberto, mede `push_aberto` e
// despacha por `data.type` para quem se registrou (`registrarToque`):
//   · 'rotina_lote'      → components/rotina/AvisoLote.tsx (abre o resultado do lote)
//   · 'carta_misteriosa' → components/ToquePush.tsx (abre a Carta de volta para raspar)
//   · 'grupo_checkin' / 'grupo_falta' (avisos do grupo, servidor) → ToquePush abre o grupo
//   · 'espinha_retorno' (push de 24 h do acompanhamento) → ToquePush abre a conversa da espinha
//   · 'denuncia' (nova denúncia, só moderadoras) → ToquePush abre a tela de revisão
//   · 'boas_vindas_cortesia' (+100 de cortesia, 26/nov/2026) → components/AvisoCortesia.tsx abre a Caminhada
//   · 'lembrete_2h' (2 h depois da compra, local, 1.72) → ToquePush abre a Home ou a aba Rotina (modo zero)
//   · 'routine_reminder' → só a medição (abre o app, como sempre).
// Um toque de um tipo sem ninguém registrado ainda (ex.: o aviso do lote não monta
// durante o tutorial) fica guardado e é entregue quando o tipo se registrar.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { trackFora } from './mixpanel/MixpanelProvider';

export type DadosPush = { type?: string; [k: string]: unknown };
type Tratador = (dados: DadosPush) => void | Promise<void>;

const COM_TELA = new Set(['rotina_lote', 'carta_misteriosa', 'grupo_checkin', 'grupo_falta', 'espinha_retorno', 'denuncia', 'boas_vindas_cortesia', 'lembrete_2h']);
const tratadores = new Map<string, Tratador>();
const pendentes = new Map<string, DadosPush>();
const tratados = new Set<string>();

function entregar(tipo: string, dados: DadosPush) {
  const t = tratadores.get(tipo);
  if (!t) { pendentes.set(tipo, dados); return; }
  pendentes.delete(tipo);
  Promise.resolve(t(dados)).catch((e) => console.warn('[pushToque] falha ao tratar', tipo, e));
}

/** Mede e despacha. `soMedir`: não há tela para abrir agora (ver `medirToqueSemConta`). */
function receber(r: Notifications.NotificationResponse | null, soMedir = false) {
  if (!r || r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
  // A mesma resposta chega pelo "último toque" e pelo listener: trata uma vez só.
  const chave = `${r.notification.request.identifier}|${r.notification.date}`;
  if (tratados.has(chave)) return;
  tratados.add(chave);
  const dados = (r.notification.request.content.data ?? {}) as DadosPush;
  const tipo = typeof dados.type === 'string' ? dados.type : 'desconhecido';
  trackFora('push_aberto', { tipo, kind: dados.kind ?? null, dia: dados.day ?? dados.dia ?? null, ...(dados.modo !== undefined ? { modo: dados.modo } : {}) });
  if (!soMedir && COM_TELA.has(tipo)) entregar(tipo, dados);
}

/**
 * Toque com o layout do (app) fora da tela porque ela ainda não tem conta (pós-compra): mede já e
 * esquece a resposta. Sem isso o toque ficava guardado e só abria a tela depois do cadastro.
 */
export function medirToqueSemConta(r: Notifications.NotificationResponse) {
  receber(r, true);
  void Notifications.clearLastNotificationResponseAsync?.();
}

/** Quem abre uma tela para um tipo de push. Devolve o "desregistrar". */
export function registrarToque(tipo: string, tratador: Tratador): () => void {
  tratadores.set(tipo, tratador);
  const p = pendentes.get(tipo);
  if (p) entregar(tipo, p);
  return () => { if (tratadores.get(tipo) === tratador) tratadores.delete(tipo); };
}

/** Lê o toque que abriu o app e escuta os seguintes. Montar UMA vez (layout do (app)). */
export function useToquePush() {
  useEffect(() => {
    Notifications.getLastNotificationResponseAsync().then((r) => {
      receber(r);
      if (r) void Notifications.clearLastNotificationResponseAsync?.();
    }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((r) => receber(r));
    return () => sub.remove();
  }, []);
}
