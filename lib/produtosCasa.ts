// ─────────────────────────────────────────────────────────────────────────────
// Identificação dos PRODUTOS DE CASA na hora da foto (pós-compra v2, 30/nov/2026).
//
// Cada foto da câmera (`(scan)/pc-camera`) vai, em segundo plano, para a Edge Function
// `identificar-produto-casa` (Haiku lê marca, nome e categoria — o mesmo modelo e o mesmo pedido
// do lote "Montar minha rotina"). Ela ainda não tem conta: a chamada usa a anon key, como a
// `analise-rapida`, e o servidor limita por IP.
//
//   • As fotos são identificadas UMA DE CADA VEZ, na ordem: é isso que deixa a comparação de
//     repetido confiável (a 2ª foto do mesmo protetor já encontra a 1ª nos aceitos).
//   • O disparador não espera: ela continua fotografando; a miniatura mostra "lendo".
//   • A decisão é de lib/regraProdutoCasa.ts. Produto aceito guarda o `id` que o servidor devolveu
//     — no cadastro o app manda esses ids, e o servidor confere e credita (função `cartas`).
//   • Falha de rede, limite ou demora (15 s) → `falhou`: sem ponto, e a miniatura vira
//     "Tentar de novo" (`tentarDeNovo`).
// ─────────────────────────────────────────────────────────────────────────────
import * as ImageManipulator from 'expo-image-manipulator';
import { create } from 'zustand';
import { avaliarProdutoCasa, type RespostaIdentCasa, type ResultadoCasa } from './regraProdutoCasa';
import { registrarProdutoAceito, usePosCompraV2 } from './posCompraV2';
import { trackFora } from './mixpanel/MixpanelProvider';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const TEMPO_MS = 15_000;
/** Largura da foto mandada para identificar (a do lote continua em 1024). */
const LARGURA = 768;

export type EstadoFoto = 'lendo' | ResultadoCasa | 'falhou';
export type FotoCasa = { id: string; uri: string };

/** Estado de cada foto da câmera, por `ProdutoLote.id`. */
export const useIdentCasa = create<{ estados: Record<string, EstadoFoto> }>(() => ({ estados: {} }));

function setEstado(fotoId: string, e: EstadoFoto) {
  useIdentCasa.setState((s) => ({ estados: { ...s.estados, [fotoId]: e } }));
}

/** O que a câmera faz quando uma foto é decidida (som, vibração, barra, aviso, tirar do lote). */
export type Efeitos = (fotoId: string, resultado: Exclude<EstadoFoto, 'lendo'>, pontos: { antes: number; depois: number }) => void;

async function identificar(uri: string, ja: string[]): Promise<RespostaIdentCasa> {
  const img = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: LARGURA } }], {
    compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true,
  });
  if (!img.base64) throw new Error('foto sem base64');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TEMPO_MS);
  try {
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/identificar-produto-casa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ imageBase64: img.base64, ja }),
      signal: ctrl.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const r = (await resp.json()) as RespostaIdentCasa;
    if (!r || typeof r.status !== 'string') throw new Error('resposta inválida');
    return r;
  } finally {
    clearTimeout(timer);
  }
}

let cadeia: Promise<void> = Promise.resolve();
/** Sobe a cada `zerarIdentificacoes`: resposta de uma câmera anterior nunca é aplicada. */
let geracao = 0;

async function identificarUma(foto: FotoCasa, efeitos: Efeitos, ger: number) {
  if (ger !== geracao || !useIdentCasa.getState().estados[foto.id]) return; // foto tirada da tela
  const aceitos = () => usePosCompraV2.getState().aceitos;
  let resp: RespostaIdentCasa;
  try {
    resp = await identificar(foto.uri, aceitos().map((a) => a.id));
  } catch (e) {
    if (ger !== geracao) return;
    console.warn('[produtosCasa] identificação falhou:', e);
    setEstado(foto.id, 'falhou');
    trackFora('produto_casa_identificado', { resultado: 'falhou', motivo: String((e as Error)?.message ?? e).slice(0, 60) });
    const n = aceitos().length;
    efeitos(foto.id, 'falhou', { antes: n, depois: n });
    return;
  }
  if (ger !== geracao) return;
  const resultado = avaliarProdutoCasa(resp, aceitos());
  const antes = aceitos().length;
  if (resultado === 'aceito' && resp.id && resp.marca && resp.nome) {
    registrarProdutoAceito({ fotoId: foto.id, id: resp.id, marca: resp.marca, nome: resp.nome });
  }
  setEstado(foto.id, resultado);
  trackFora('produto_casa_identificado', { resultado, categoria: resp.categoria ?? null });
  efeitos(foto.id, resultado, { antes, depois: aceitos().length });
}

/** Põe a foto na fila de identificação (uma de cada vez). Nunca lança. */
export function identificarNaFila(foto: FotoCasa, efeitos: Efeitos): Promise<void> {
  setEstado(foto.id, 'lendo');
  const ger = geracao;
  const p = cadeia.then(() => identificarUma(foto, efeitos, ger)).catch((e) => console.warn('[produtosCasa]', e));
  cadeia = p;
  return p;
}

/** "Tentar de novo" na miniatura de uma foto que falhou. */
export function tentarDeNovo(foto: FotoCasa, efeitos: Efeitos): Promise<void> {
  return identificarNaFila(foto, efeitos);
}

/** "Concluir": espera as identificações em andamento (até `tetoMs`). O que ainda estiver
 *  "lendo" depois disso vira `falhou` — sem ponto, mas a foto segue no lote. */
export async function esperarIdentificacoes(tetoMs = 20_000): Promise<void> {
  const ger = geracao;
  await Promise.race([cadeia, new Promise<void>((r) => setTimeout(r, tetoMs))]);
  if (ger !== geracao) return;
  const { estados } = useIdentCasa.getState();
  const presos = Object.entries(estados).filter(([, e]) => e === 'lendo');
  if (presos.length) {
    geracao++; // respostas que ainda chegarem não mudam mais nada
    useIdentCasa.setState({ estados: { ...estados, ...Object.fromEntries(presos.map(([id]) => [id, 'falhou' as EstadoFoto])) } });
  }
}

/** Tira uma foto do controle (ela saiu do lote). */
export function esquecerFoto(fotoId: string) {
  useIdentCasa.setState((s) => {
    const { [fotoId]: _, ...resto } = s.estados;
    return { estados: resto };
  });
}

/** Câmera fechada / pós-compra recomeçado. */
export function zerarIdentificacoes() {
  geracao++;
  cadeia = Promise.resolve();
  useIdentCasa.setState({ estados: {} });
}
