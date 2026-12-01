// ─────────────────────────────────────────────────────────────────────────────
// Boas-vindas pós-pagamento (07/nov/2026, design "NiksBoasVindas", telas 1–9 do Claude
// Design; a 10 ficou de fora a pedido do produto). Compra confirmada e SEM conta → as 8
// telas `(onboarding)/bv-*` → cadastro → tela de espera → home.
//
// A conta ainda não existe nessas telas, então o que ela faz fica guardado aqui (memória +
// o registro da compra pendente, que sobrevive a fechar o app):
//   • a FOTO DE PARTIDA (tela 3) — arquivo no cache do app com o prefixo `scan-compra-`,
//     apagado junto com a foto do scan;
//   • quando ela SELOU O PACTO (tela 5);
//   • pós-compra v2: os PRODUTOS DE CASA reconhecidos e únicos (ids de `identificar-produto-casa`,
//     +20 cada, até 7 — o servidor confere e credita junto com o pacto, migration 20261231120000).
// Depois da conta, `creditarBoasVindas` (núcleo em lib/creditoBoasVindas.ts, com testes) — pela
// tela de espera do cadastro OU, para a ex-convidada, na saída das boas-vindas: a foto vira a Foto do
// dia 1 (bucket `routine-photos`) e a foto de perfil (`users.foto_home_url`, se ainda não
// houver uma), e o servidor credita os +100 NIKS
// Points (Nível 2) e a sequência de 1 dia (`cartas` → `boas_vindas`, migration
// 20261114120000). Sem rede, fica marcado e o próximo `estadoCartas()` tenta de novo.
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { atualizarCompraPendente, type CompraPendente } from './compraPendente';
import { BOAS_VINDAS_PENDENTE, chamarCartas, invalidarCartas } from './cartasServidor';
import { saveRoutinePhoto } from './routinePhotos';
import { supabase } from './supabase';
import { invalidateCache } from './cache';
import { uploadScanPhoto } from '../store/onboarding';
import { trackFora } from './mixpanel/MixpanelProvider';
import { useAcesso } from './acesso';
import { getUserId } from './currentUser';
import {
  creditarBoasVindasCom, marcarFluxoEx, pedidoDasBoasVindas, pendenteSerializado, PRODUTOS_MAX_CREDITO,
  type DadosBoasVindas, type OrigemCredito, type PedidoBoasVindas, type RespostaBoasVindas,
} from './creditoBoasVindas';

type Estado = DadosBoasVindas;
const vazio = (): Estado => ({ fotoUri: null, pactoEm: null, produtos: 0, produtosIds: [] });
const estado: Estado = vazio();
/** Lembrete do 1º skincare (tela 7). Por enquanto só visual — ver o README. */
let lembrete = true;

/**
 * Reabertura no meio do pós-compra (lib/posCompraProgresso.ts, 01/dez/2026): devolve à memória o
 * que já estava no registro da compra. Sem isto, a 1ª gravação depois de reabrir (foto de novo,
 * pacto, produtos) regravaria o registro a partir da memória VAZIA e apagaria os ids dos
 * produtos já escaneados (os pontos deles). Não credita nada.
 */
export function restaurarBoasVindas(bv: CompraPendente['boasVindas']) {
  if (!bv) return;
  estado.fotoUri = bv.fotoUri ?? null;
  estado.pactoEm = bv.pactoEm ?? null;
  estado.produtosIds = Array.isArray(bv.produtosIds) ? [...bv.produtosIds] : [];
  estado.produtos = estado.produtosIds.length || (typeof bv.produtos === 'number' ? bv.produtos : 0);
}

export function boasVindasAtual(): Estado & { lembrete: boolean } {
  return { ...estado, lembrete };
}

export function setLembreteBoasVindas(v: boolean) {
  lembrete = v;
}

export type { RespostaBoasVindas };

/** Recusa não passa em silêncio (26/nov/2026): de 12 a 26/nov a regra de "conta nova" recusava
 *  quase toda conta e ninguém viu. Manda ao Mixpanel o resultado; o servidor também loga o motivo
 *  (`raise log` na função `boas_vindas`, migration 20261226120000). */
export function registrarRespostaBoasVindas(r: RespostaBoasVindas, produtos: number, origem: 'tela_espera' | 'nova_tentativa' | 'ex_convidada') {
  if (r && r.ok === false) {
    console.warn('[boasVindas] recusada:', r.motivo);
    trackFora('boas_vindas_recusada', { motivo: r.motivo ?? 'desconhecido', produtos, origem });
  } else if (r && r.ok) {
    trackFora('boas_vindas_creditada', { pontos: r.pontos ?? null, produtos, origem });
  }
}

/** Pós-compra v2: os ids dos produtos de casa aceitos na câmera ([] = "Não tenho produtos agora"). */
export async function registrarProdutosBoasVindas(ids: string[]) {
  estado.produtosIds = [...new Set(ids)].slice(0, PRODUTOS_MAX_CREDITO);
  estado.produtos = estado.produtosIds.length;
  await atualizarCompraPendente({ boasVindas: { ...estado } });
  await guardarPendenteDaExConvidada();
}

/**
 * Ex-convidada (já tem conta, não passa pelo cadastro): a partir do pacto, o crédito fica
 * gravado no aparelho como PENDENTE (`boas_vindas_pendente`, com os ids dos produtos). A saída
 * das boas-vindas credita e apaga; se o app fechar antes, a próxima abertura credita pelo
 * `estadoCartas`, uma vez só (o servidor recusa a 2ª com `ja_recebeu`). Na mesma abertura, a nova
 * tentativa espera a saída (`fluxoExAberto`). Nunca lança.
 */
async function guardarPendenteDaExConvidada() {
  try {
    if (!estado.pactoEm || !useAcesso.getState().boasVindasEx) return;
    const uid = await getUserId();
    if (!uid) return;
    marcarFluxoEx(true);
    await AsyncStorage.setItem(BOAS_VINDAS_PENDENTE, pendenteSerializado(uid, pedidoDasBoasVindas(estado), true));
  } catch (e) {
    console.warn('[boasVindas] pendente da ex-convidada não gravou:', e);
  }
}

/** Tela 3: guarda a foto de partida (JPEG em base64, já reduzida). */
export async function registrarFotoPartida(base64: string): Promise<string | null> {
  try {
    if (estado.fotoUri) {
      try { new File(estado.fotoUri).delete(); } catch { /* segue */ }
    }
    const f = new File(Paths.cache, `scan-compra-partida-${Date.now()}.jpg`);
    f.write(base64, { encoding: 'base64' });
    estado.fotoUri = f.uri;
    await atualizarCompraPendente({ boasVindas: { ...estado } });
    return f.uri;
  } catch (e) {
    console.warn('[boasVindas] não guardou a foto de partida:', e);
    return null;
  }
}

/** Tela 5: pacto selado. */
export async function selarPacto() {
  estado.pactoEm = new Date().toISOString();
  await atualizarCompraPendente({ boasVindas: { ...estado } });
  await guardarPendenteDaExConvidada();
}

/**
 * A foto de partida vira a foto de perfil (`users.foto_home_url`), para ela não entrar no
 * app sem foto. Nunca substitui uma foto que já exista: a tela de espera pode rodar de novo.
 */
async function usarComoFotoDePerfil(uid: string, base64: string) {
  try {
    const { data, error } = await supabase.from('users').select('foto_home_url').eq('id', uid).maybeSingle();
    if (error) throw error;
    if (data?.foto_home_url) return;
    const url = await uploadScanPhoto(uid, base64, 'home_');
    const { error: e2 } = await supabase.from('users').update({ foto_home_url: url }).eq('id', uid).is('foto_home_url', null);
    if (e2) throw e2;
    invalidateCache(`home:${uid}`);
    invalidateCache(`progresso:${uid}`);
    invalidateCache(`perfil:${uid}`);
  } catch (e) {
    console.warn('[boasVindas] foto de perfil não salva:', e);
  }
}

/** Pendente de crédito (sem rede): `{ uid, produtos_ids }` (app novo) ou `{ uid, produtos }`.
 *  `cartasServidor.estadoCartas` tenta de novo. */
async function guardarPendente(p: { uid: string; pedido: PedidoBoasVindas }) {
  await AsyncStorage.setItem(BOAS_VINDAS_PENDENTE, pendenteSerializado(p.uid, p.pedido)).catch(() => {});
}

async function subirFotoPartida(uid: string, fotoUri: string) {
  try {
    const f = new File(fotoUri);
    if (!f.exists) return;
    const base64 = await f.base64();
    await saveRoutinePhoto(uid, base64).catch((e) => console.warn('[boasVindas] foto de partida não subiu:', e));
    await usarComoFotoDePerfil(uid, base64);
  } catch (e) {
    console.warn('[boasVindas] foto de partida não subiu:', e);
  }
}

/**
 * Crédito das boas-vindas — o MESMO para os dois caminhos (ver lib/creditoBoasVindas.ts):
 *   • 'cadastro': tela de espera (lib/concluirCompra.ts), ANTES de apagar o registro da compra;
 *   • 'ex_convidada': saída das boas-vindas de quem era convidada e assinou
 *     (components/boasVindas/sairDasBoasVindas.ts) — ela não passa pelo cadastro.
 * `reg` = registro da compra pendente (sobrevive a fechar o app); sem ele, o que está na memória.
 * Nunca lança; nunca credita duas vezes a mesma conta (memória + `ja_recebeu` no servidor).
 */
export async function creditarBoasVindas(uid: string, reg: CompraPendente | null, origem: OrigemCredito) {
  const bv = reg?.boasVindas ?? estado;
  const r = await creditarBoasVindasCom({
    chamarCartas: (pedido) => chamarCartas<RespostaBoasVindas>(pedido),
    subirFotoPartida,
    guardarPendente,
    limparPendente: () => AsyncStorage.removeItem(BOAS_VINDAS_PENDENTE).catch(() => {}),
    invalidar: invalidarCartas,
    registrarResposta: (resp, produtos, o) => registrarRespostaBoasVindas(resp, produtos, o === 'cadastro' ? 'tela_espera' : 'ex_convidada'),
  }, uid, bv, origem);
  if (r === 'sem_pacto' || r === 'ja_feito') return r;
  // Usado: a memória volta ao começo (a próxima conta no aparelho não herda o pacto). A foto de
  // partida da ex-convidada não está no registro da compra (que a limpeza apaga): apaga aqui.
  if (origem === 'ex_convidada' && bv.fotoUri) {
    try { new File(bv.fotoUri).delete(); } catch { /* segue */ }
  }
  Object.assign(estado, vazio());
  return r;
}
