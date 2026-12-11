// ─────────────────────────────────────────────────────────────────────────────
// "Montar minha rotina com meus produtos" — o lote no servidor (plano da Rotina,
// Fase 6). Tabela `rotina_lotes` (migração 20261009180000) + função
// `montar-rotina-com-produtos` em modo lote (`{ caminhos, tem_rotulo }`): ela cria o
// lote, responde na hora e roda a IA em segundo plano; no fim grava o resultado,
// põe os produtos identificados na estante e manda o push.
//
// O app: envia as fotos (lib/loteProdutos.enviarLote) → `iniciarLote` → tela
// "Montando sua rotina…" (acompanha com `buscarLote`) → "Sua rotina está pronta"
// (`marcarVisto`). A Minha rotina é trocada AUTOMATICAMENTE no servidor quando o lote
// termina (função do banco `aplicar_lote_rotina`, que grava pela `aplicar_rotina`; rotina vazia
// não apaga a atual). Se ela mudou a rotina depois da base do lote, a montada vira PROPOSTA
// (`rotina_status = 'proposta'`) e a tela do resultado oferece "Usar a nova rotina" (`usarProposta`)
// e "Manter a atual" (`recusarProposta`).
// Teto: 1 lote por dia (fuso de Brasília); lote com erro não conta.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from './supabase';
import { idioma } from './i18n';
import { getScanCutouts } from './scanCutouts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { trackFora } from './mixpanel/MixpanelProvider';
import { refazerRecomendacaoDoLote } from './loteDoPosCompra';

// Mixpanel: `lote_concluido` / `lote_erro` uma vez por lote, quando o app vê o fim (na tela
// "Montando…" ou no aviso dentro do app). Ids já medidos ficam no aparelho. Só lotes que
// terminaram nas últimas 6 h (não mede lotes antigos na 1ª leitura depois da atualização).
const MEDIDOS_KEY = 'mx:lotes_medidos';
async function medirFimDoLote(l: Lote | null): Promise<void> {
  if (!l || (l.status !== 'pronto' && l.status !== 'erro')) return;
  const fim = l.concluido_em ? Date.parse(l.concluido_em) : Date.now();
  if (Date.now() - fim > 6 * 3600_000) return;
  try {
    const raw = await AsyncStorage.getItem(MEDIDOS_KEY);
    const ids: string[] = raw ? JSON.parse(raw) : [];
    if (ids.includes(l.id)) return;
    await AsyncStorage.setItem(MEDIDOS_KEY, JSON.stringify([...ids, l.id].slice(-50)));
  } catch { return; }
  const ms = l.concluido_em ? Date.parse(l.concluido_em) - Date.parse(l.criado_em) : null;
  const qtd = l.caminhos?.length ?? 0;
  if (l.status === 'pronto') {
    const r = l.resultado as any;
    trackFora('lote_concluido', {
      ms, qtd_produtos: qtd,
      identificados: Array.isArray(r?.produtos) ? r.produtos.filter((p: any) => p?.identificado !== false).length : null,
      fora_da_rotina: Array.isArray(r?.fora_da_rotina) ? r.fora_da_rotina.length : null,
    });
  } else {
    trackFora('lote_erro', { ms, qtd_produtos: qtd, etapa: 'servidor' });
  }
}

export type StatusLote = 'processando' | 'pronto' | 'erro';

export type ProdutoResultado = {
  indice: number;
  identificado: boolean;
  nome: string | null;
  marca: string | null;
  categoria: string | null;
  leu_rotulo: boolean;
  precisao: 'alta' | 'baixa' | null;
  veredito: 'pode_usar' | 'com_ressalva' | 'evitaria' | null;
  compatibilidade: number | null;
  nivel_aviso: 'nenhum' | 'leve' | 'forte';
  motivo: string | null;
  avisos: string[];
  uso: { diario: boolean; dias: string[] | null } | null;
  colecao_item_id?: string | null;
  /** Motor novo (19/nov/2026): a lista de ingredientes dele foi achada (tabela/busca). */
  lista_ingredientes?: boolean;
};
export type PassoResultado = { produto_indice: number; passo: string; instrucao: string; dias: string[] | null };
/** Produto do catálogo sugerido para um passo que nenhum produto dela cobriu (motor novo). */
export type ProdutoSugerido = { id: string; marca: string; nome: string; categoria: string; imagem_url?: string | null };
export type ResultadoLote = {
  /** 'v2' = lote do motor novo (a IA só identifica, o código decide). */
  motor?: 'v2';
  produtos: ProdutoResultado[];
  rotina: { am: PassoResultado[]; pm: PassoResultado[] };
  fora_da_rotina: { produto_indice: number; motivo: string }[];
  faltam: { passo_ideal: string; periodo: 'am' | 'pm'; por_que: string; produto?: ProdutoSugerido | null }[];
  cobre_tudo: boolean;
};

export type Lote = {
  id: string;
  status: StatusLote;
  caminhos: string[];
  tem_rotulo: boolean[];
  resultado: ResultadoLote | null;
  erro: string | null;
  criado_em: string;
  concluido_em: string | null;
  visto_em: string | null;
  aplicado_em: string | null;
  /** O que aconteceu com a Minha rotina (gravador único, 09/dez/2026): 'proposta' = ela mudou a
   *  rotina depois da base do lote, e a montada ficou guardada (`versao_id`) para ela decidir. */
  rotina_status: 'aplicada' | 'proposta' | 'recusada' | 'igual' | 'vazia' | null;
  versao_id: string | null;
};

/** O servidor não reconheceu nenhum produto nas fotos: o lote termina em 'erro' com esta
 *  mensagem (montar-rotina-com-produtos, `NenhumIdentificado`). A primeira rotina trata esse
 *  caso como resultado (rotina com sugestões), não como falha. */
export function loteSemProdutoReconhecido(l: Pick<Lote, 'status' | 'erro'> | null | undefined): boolean {
  return !!l && l.status === 'erro' && /^nenhum produto identificado/i.test(l.erro ?? '');
}

const CAMPOS = 'id, status, caminhos, tem_rotulo, resultado, erro, criado_em, concluido_em, visto_em, aplicado_em, rotina_status, versao_id';

/** 00:00 de hoje no fuso de Brasília (UTC−3, sem horário de verão), em ISO. */
export function inicioDoDiaBrasilia(agora: Date = new Date()): string {
  const br = new Date(agora.getTime() - 3 * 3600_000);
  return new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate(), 3)).toISOString();
}

/** O lote de hoje que conta para o teto (processando ou pronto), se houver. */
export async function loteDeHoje(userId: string): Promise<Lote | null> {
  const { data } = await supabase
    .from('rotina_lotes').select(CAMPOS)
    .eq('user_id', userId).neq('status', 'erro').gte('criado_em', inicioDoDiaBrasilia())
    .order('criado_em', { ascending: false }).limit(1).maybeSingle();
  return (data as Lote | null) ?? null;
}

export async function buscarLote(id: string): Promise<Lote | null> {
  const { data } = await supabase.from('rotina_lotes').select(CAMPOS).eq('id', id).maybeSingle();
  void medirFimDoLote((data as Lote | null) ?? null);
  // Lote do pós-compra que terminou: a recomendação é refeita com a estante (uma vez).
  void refazerRecomendacaoDoLote((data as Lote | null) ?? null);
  return (data as Lote | null) ?? null;
}

/**
 * O lote que pede atenção agora (para o aviso dentro do app): o mais recente que
 * ainda está processando, ou que terminou (pronto/erro) e ela ainda não viu.
 */
export async function lotePendente(userId: string): Promise<Lote | null> {
  const { data } = await supabase
    .from('rotina_lotes').select(CAMPOS)
    .eq('user_id', userId).is('visto_em', null)
    .order('criado_em', { ascending: false }).limit(1).maybeSingle();
  void medirFimDoLote((data as Lote | null) ?? null);
  void refazerRecomendacaoDoLote((data as Lote | null) ?? null);
  return (data as Lote | null) ?? null;
}

/** O lote está com a proposta esperando a decisão dela ("Usar a nova rotina" / "Manter a atual")? */
export function temPropostaAberta(l: Pick<Lote, 'rotina_status' | 'versao_id'> | null | undefined): boolean {
  return l?.rotina_status === 'proposta' && !!l.versao_id;
}

export class TetoDoDiaError extends Error {}

/** Começa a montagem no servidor. Devolve o código do lote. `baseEm` (fila do pós-compra):
 *  quando ela fotografou — se a Minha rotina mudou depois disso, o lote vira proposta. */
export async function iniciarLote(caminhos: string[], temRotulo: boolean[], baseEm?: string | null): Promise<string> {
  const { data, error } = await supabase.functions.invoke('montar-rotina-com-produtos', {
    // `aceita_proposta`: esta build sabe mostrar a proposta (build antiga não manda; lá o lote aplica direto).
    body: { caminhos, tem_rotulo: temRotulo, idioma, aceita_proposta: true, ...(baseEm ? { base_em: baseEm } : {}) },
  });
  if (error) {
    const status = (error as any)?.context?.status;
    if (status === 429) throw new TetoDoDiaError('teto');
    throw error;
  }
  // Respondeu sem o código: é resposta do servidor (não de rede) — lib/envioFilaCasa.ts.
  if (!data?.lote_id) throw Object.assign(new Error('sem lote_id'), { servidor: true });
  return data.lote_id as string;
}

/** Lote que deu erro: tenta de novo com as MESMAS fotos (já estão no bucket). */
export async function tentarDeNovo(lote: Lote): Promise<string> {
  await marcarVisto(lote.id);
  return iniciarLote(lote.caminhos, lote.tem_rotulo);
}

export async function marcarVisto(id: string): Promise<void> {
  await supabase.from('rotina_lotes').update({ visto_em: new Date().toISOString() }).eq('id', id).is('visto_em', null);
}

/**
 * Foto de cada produto do lote (por índice, 1…): o RECORTE sem fundo do scan que a
 * função grava para cada produto (`product_scans.client_scan_id = lote:{id}:{n}`),
 * quando existir; senão, a foto só da frente (`{n}-frente.jpg`) ou a combinada.
 */
export async function fotosDoLote(lote: Lote): Promise<Record<number, string>> {
  const out: Record<number, string> = {};
  // Fotos do bucket (privado → URL assinada): frente sozinha; sem ela, a combinada.
  const frentes = lote.caminhos.map((c) => c.replace(/\.jpg$/, '-frente.jpg'));
  const [{ data: f }, { data: c }] = await Promise.all([
    supabase.storage.from('rotina-lotes').createSignedUrls(frentes, 3600),
    supabase.storage.from('rotina-lotes').createSignedUrls(lote.caminhos, 3600),
  ]);
  lote.caminhos.forEach((_, i) => {
    const url = (f ?? [])[i]?.signedUrl ?? (c ?? [])[i]?.signedUrl ?? null;
    if (url) out[i + 1] = url;
  });
  // Recortes (por cima das fotos, quando prontos).
  const { data: scans } = await supabase
    .from('product_scans').select('id, client_scan_id').like('client_scan_id', `lote:${lote.id}:%`);
  if (scans?.length) {
    const rec = await getScanCutouts(scans.map((s: any) => s.id));
    scans.forEach((s: any) => {
      const n = Number(String(s.client_scan_id).split(':')[2]);
      const url = rec[s.id]?.url;
      if (n && url) out[n] = url;
    });
  }
  return out;
}

/** "Usar a nova rotina": aplica a rotina montada pelo lote que ficou como proposta. */
export async function usarProposta(versaoId: string): Promise<void> {
  const { error } = await supabase.rpc('aplicar_proposta', { p_versao: versaoId });
  if (error) throw error;
}

/** "Manter a atual": a proposta é descartada e a recusa fica registrada (a rotina não muda). */
export async function recusarProposta(versaoId: string): Promise<void> {
  const { error } = await supabase.rpc('recusar_proposta', { p_versao: versaoId });
  if (error) throw error;
}
