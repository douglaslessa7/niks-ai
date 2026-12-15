// ─────────────────────────────────────────────────────────────────────────────
// Ficha do produto da Rotina (14/dez/2026, `app/(app)/ficha-produto.tsx`). Abre ao tocar no
// produto de um passo. Duas variações: "Sugestão" (produto do catálogo que ela ainda não tem) e
// "Na sua estante" (item da estante como "tenho", ou escaneado).
//
// Nada aqui escreve texto de saúde: cada bloco mostra só o que já está gravado.
//  · Nota: Sugestão → `compatibilidade` gravada no recomendado (`recomendacoes_produtos`, régua);
//    estante → a nota do item (`colecao_produtos`, com o mesmo fallback da estante); escaneado →
//    a do scan (`product_scans.resultado.compatibilidade`). Sem nota → o card some.
//  · "Por que": linhas {rótulo "Sua análise: …", frase}. Hoje: UMA linha — a frase do recomendado
//    (`copy`) ou "por que é especial" do catálogo; no produto escaneado, "o que esperar pra você"
//    (ou "o que faz"), com as queixas que a régua diz que ele trata (`resultado.regua.trata`) no
//    rótulo. Quando o servidor gravar `beneficios: [{ queixa, texto }]` em cada recomendado, a
//    ficha mostra uma linha por queixa, sem mudar o layout (formato a confirmar com a sessão do
//    servidor).
//  · "Fique de olho": o aviso do produto no passo, os avisos do scan e, no recomendado de reserva,
//    o texto aprovado em 14/dez. Sem aviso → o bloco some.
//  · Opções: itens "tenho" da estante da mesma categoria (pela nota) + os recomendados do mesmo
//    passo e os da mesma categoria em toda a recomendação (pela nota). Sai o que tem aviso forte
//    e, com gestação declarada OU perfil sem resposta de gestação (regra 9 do CLAUDE.md), o que
//    não é seguro na gestação. A ficha mostra as 3 primeiras ("Opções parecidas") e a lista
//    inteira em "Ver todas as opções". Tocar numa troca o produto do passo (`trocarPorOpcao`).
//
// Modo produto (14/dez/2026): a mesma ficha abre para qualquer produto da aba Produtos (estante →
// "Detalhes", "Recomendados pra você", escaneados), sem passo (`passo: null`). Sai "Opções
// parecidas"; entra "Na sua rotina": para cada passo da mesma categoria, se já é o produto dele,
// se o passo está vazio, ou a comparação das notas (5 pontos ou mais acima = vale trocar; até 4
// de diferença = tanto faz; abaixo = vale manter o dela). Produto com aviso forte ou não seguro
// na gestação (regra 9) não entra na comparação nem ganha o botão "Usar no passo".
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from './supabase';
import { getUserId } from './currentUser';
import { t } from './i18n';
import { setColecaoStatus, type ColecaoItem } from './colecao';
import { catOf } from './productCategory';
import { normStepKey } from './savedProducts';
import { sameProduct } from './productMatch';
import { tipoDoPasso, type TipoPasso } from './tipoPasso';
import { peekCache } from './cache';
import { avaliarProduto, temRetinoide, type PeleParaAviso, type ProdutoAvaliavel } from './avisoProduto';
import {
  avisoDoProduto, definirProdutoDoPasso, listarMinhaRotina, nomeDoPasso, paraEstante,
  type MinhaRotina, type PassoRotina, type Periodo, type ProdutoDoPasso, type RefProduto,
} from './minhaRotina';
import type { Aviso } from './avisoProduto';
import type { FaixaPreco } from './faixaPreco';
import { baseProdutosNaMao, carregarBaseProdutos, type BaseProdutos } from '../components/rotina/EscolherProdutoSheet';

// ── O que a Rotina entrega ao abrir ─────────────────────────────────────────────
export type FichaAberta = {
  /** Chave da ficha aberta (parâmetro da rota e origem do zoom): o id do passo, ou `p:…` no modo produto. */
  chave: string;
  /** null = modo produto (aberta da aba Produtos, fora de um passo). */
  passo: PassoRotina | null;
  produto: ProdutoDoPasso;
  /** Número do passo no dia (o mesmo do círculo do card); null = o passo não vale hoje. */
  numero: number | null;
  /** Posição do passo na lista do período (1…), para quando ele não tem número hoje. */
  posicao: number;
  /** Nome do passo anterior do mesmo período (legenda "Depois de …"). */
  anterior: string | null;
  /** O produto do passo mudou ("Já tenho esse", troca por uma opção): a Rotina relê. */
  aoMudar: () => void;
  /** Produto escaneado: "Ver análise completa" (a ficha fecha e quem abriu mostra a análise). */
  aoVerAnalise?: () => void;
  /** Para onde voltar quando não há tela atrás (app recarregado com a ficha aberta). */
  voltarPara?: string;
};

let aberta: FichaAberta | null = null;
export function abrirFicha(f: FichaAberta) { aberta = f; }
export function fichaAberta(chave: string): FichaAberta | null {
  return aberta && aberta.chave === chave ? aberta : null;
}

/** Sugestão = produto que ela ainda não tem ("quero comprar", do catálogo ou da estante). */
export function ehSugestao(p: ProdutoDoPasso): boolean {
  return p.status === 'quero_comprar';
}

// ── Dados carregados ────────────────────────────────────────────────────────────
export type LinhaPorque = { rotulo: string | null; texto: string };
export type Parecida = {
  key: string; ref: RefProduto; marca: string | null; nome: string | null; img: string | null; cut: boolean;
  catalogoId: string | null; naEstante: boolean; rotulo: string; compat: number | null; faixa?: FaixaPreco;
};
export type Veredito = 'pode_usar' | 'com_ressalva' | 'evitaria';
/** Uma linha de "Na sua rotina" (modo produto). `podeUsar` = mostra o botão "Usar no passo". */
/**
 * Uma linha de "Na sua rotina" (modo produto): um passo da mesma categoria, com o produto que ela
 * usa nele, o que o NIKS acha da troca (`veredito` + `motivo`) e se mostra o botão (`podeUsar`).
 * `sem_passo` = a rotina não tem passo da categoria (só o texto).
 */
export type VereditoTroca = 'mesmo' | 'vazio' | 'recomenda' | 'tanto_faz' | 'nao_recomenda' | 'sem_nota' | 'sem_passo';
export type LinhaRotina = {
  key: string; passoId: string; periodo: Periodo; numero: number; nomePasso: string;
  atual: { nome: string; img: string | null } | null;
  veredito: VereditoTroca; motivo: string | null; podeUsar: boolean;
};
/** O passo em que o produto já está (modo produto): cabeçalho e "Como usar" como na Rotina. */
export type NoPasso = { passo: PassoRotina; posicao: number; anterior: string | null };
/**
 * `opcoes` = todas (estante primeiro, depois recomendados, cada grupo pela nota); `parecidas` = as 3 primeiras.
 * Modo produto: `naRotina` (null = rotina ainda não lida), `noPasso`, `categoria`.
 */
export type DadosFicha = {
  nota: number | null; veredito: Veredito | null; porque: LinhaPorque[]; avisos: string[];
  parecidas: Parecida[]; opcoes: Parecida[];
  categoria: string | null; naRotina: LinhaRotina[] | null; noPasso: NoPasso | null;
};
export const DADOS_VAZIOS: DadosFicha = {
  nota: null, veredito: null, porque: [], avisos: [], parecidas: [], opcoes: [], categoria: null, naRotina: null, noPasso: null,
};

const TEXTO_RESERVA = 'Entre os produtos que temos para este passo, este é o que mais combina com a sua pele. Se quiser, toque em "Trocar produto" para ver outras opções.';
const MAX_PARECIDAS = 3;

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const HIDROQUINONA_RE = /(hidroquinona|hydroquinone)/i;

/** Gestação declarada ou sem resposta (regra 9: perfil incompleto conta como gestante). */
function contaComoGestante(pele: PeleParaAviso): boolean {
  const s = (pele.pregnancyStatus ?? '').trim();
  return !s || s === 'pregnant' || s === 'breastfeeding' || s === 'trying';
}

/** Pode aparecer em "Opções parecidas"? */
function seguroParaSugerir(av: ProdutoAvaliavel, pele: PeleParaAviso): boolean {
  if (avaliarProduto(av, pele).nivel === 'forte') return false;
  if (!contaComoGestante(pele)) return true;
  const txt = [av.nome, av.categoria, ...(av.ativos ?? [])].filter(Boolean).join(' ');
  return av.seguroGestante !== false && !temRetinoide(txt) && !HIDROQUINONA_RE.test(txt);
}

const avaliavelCatalogo = (p: any): ProdutoAvaliavel => ({
  nome: p?.nome ?? null, categoria: p?.categoria ?? null,
  ativos: Array.isArray(p?.ativos_principais) ? p.ativos_principais : null,
  seguroGestante: typeof p?.seguro_gestante === 'boolean' ? p.seguro_gestante : null,
  tiposPele: Array.isArray(p?.tipos_pele) ? p.tipos_pele : null,
});
const avaliavelScan = (r: any, nome: string | null): ProdutoAvaliavel => ({
  nome, categoria: r?.produto?.categoria ?? null,
  ativos: Array.isArray(r?.produto?.ativos_detectados) ? r.produto.ativos_detectados : null,
  veredito: r?.veredito ?? null,
  compat: num(r?.compatibilidade),
  avisosAnalise: Array.isArray(r?.avisos) ? r.avisos : null,
});

/** Linhas que o servidor vier a gravar no recomendado (`beneficios: [{ queixa, texto }]`). */
function linhasDoServidor(x: any): LinhaPorque[] {
  const lista: any[] = Array.isArray(x?.beneficios) ? x.beneficios : [];
  return lista
    .map((b) => ({ queixa: texto(b?.queixa), frase: texto(b?.texto) }))
    .filter((b) => b.frase)
    .map((b) => ({ rotulo: b.queixa ? t('Sua análise: {{queixa}}', { queixa: b.queixa.toLowerCase() }) : null, texto: b.frase }));
}

const VEREDITOS = new Set<string>(['pode_usar', 'com_ressalva', 'evitaria']);
/** Categoria de produto (a de `catOf`) de cada tipo de passo; o passo dos olhos não tem. */
const CAT_DO_TIPO: Partial<Record<TipoPasso, string>> = {
  protetor: 'Protetor solar', limpeza: 'Limpeza', tonico: 'Tônico', serum: 'Sérum', hidratante: 'Hidratante',
};
/** Diferença de nota a partir da qual vale trocar (abaixo disso, tanto faz). */
const VALE_TROCAR = 5;

/** Quem é o produto: item da estante, produto do catálogo e/ou scan (o item da estante aponta para um dos dois). */
type Ident = { colecaoId: string | null; catId: string | null; scanId: string | null; item?: ColecaoItem; marca: string | null; nome: string | null };
type Ctx = { b: BaseProdutos; scanPorId: Map<string, any> };

function identificar(b: BaseProdutos, p: ProdutoDoPasso): Ident {
  if (p.origem === 'catalogo') return { colecaoId: null, catId: p.id, scanId: null, marca: p.marca, nome: p.nome };
  if (p.origem === 'escaneado') return { colecaoId: null, catId: null, scanId: p.id, marca: p.marca, nome: p.nome };
  const item = b.colecao.find((c) => c.id === p.id);
  return { colecaoId: p.id, catId: item?.produtoId ?? p.catalogoId ?? null, scanId: item?.productScanId ?? null, item, marca: p.marca, nome: p.nome };
}
function mesmoProduto(a: Ident, x: Ident): boolean {
  if (a.colecaoId && a.colecaoId === x.colecaoId) return true;
  if (a.catId && a.catId === x.catId) return true;
  if (a.scanId && a.scanId === x.scanId) return true;
  return !!(a.nome && x.nome) && sameProduct({ marca: a.marca, nome: a.nome }, { marca: x.marca, nome: x.nome });
}
/** O recomendado do produto (com a nota da régua) e o passo da recomendação em que ele está. */
function recDe(passosRec: any[], catId: string | null, periodo: Periodo | null): { rec: any; passoRec: any } {
  let rec: any = null;
  let passoRec: any = null;
  if (!catId) return { rec, passoRec };
  for (const r of passosRec) {
    const x = (Array.isArray(r?.produtos) ? r.produtos : []).find((y: any) => y?.produto_id === catId);
    if (x) { rec = x; passoRec = r; if (!periodo || String(r?.periodo ?? '').includes(periodo)) break; }
  }
  return { rec, passoRec };
}
/** Nota do produto: catálogo → a do recomendado; estante → a do item (mesmo fallback da estante); scan → a dele. */
function notaDe(c: Ctx, origem: ProdutoDoPasso['origem'], id: Ident, rec: any): number | null {
  const scan = id.scanId ? c.scanPorId.get(id.scanId) : null;
  return origem === 'catalogo'
    ? num(rec?.compatibilidade)
    : (id.item?.compat ?? num(scan?.compatibilidade) ?? num(rec?.compatibilidade));
}
function categoriaDe(c: Ctx, id: Ident): string | null {
  const prod = id.catId ? c.b.prodPorId.get(id.catId) : null;
  const scan = id.scanId ? c.scanPorId.get(id.scanId) : null;
  return catOf(id.item?.categoria ?? prod?.categoria ?? scan?.produto?.categoria ?? null);
}
function avaliavelDe(c: Ctx, id: Ident): ProdutoAvaliavel {
  const prod = id.catId ? c.b.prodPorId.get(id.catId) : null;
  if (prod) return avaliavelCatalogo(prod);
  const scan = id.scanId ? c.scanPorId.get(id.scanId) : null;
  if (scan) return avaliavelScan(scan, id.nome);
  return { nome: id.nome, categoria: id.item?.categoria ?? null, compat: id.item?.compat ?? null, veredito: id.item?.verdict ?? null };
}
/** Categoria do passo: a do produto dele; sem produto (ou sem categoria), pelo nome do passo. */
function categoriaDoPasso(c: Ctx, p: PassoRotina): string | null {
  const doProduto = p.produto ? categoriaDe(c, identificar(c.b, p.produto)) : null;
  if (doProduto) return doProduto;
  const tipo = tipoDoPasso([p.nome, p.passoIdealNome].filter(Boolean).join(' '), p.ingrediente ?? '');
  return tipo ? CAT_DO_TIPO[tipo] ?? null : null;
}
const nomeCurto = (p: { marca: string | null; nome: string | null }) => [p.marca, p.nome].filter(Boolean).join(' ');

/**
 * "Na sua rotina" (modo produto): para cada passo da manhã e da noite da mesma categoria, o
 * produto que ela usa nele e o que o NIKS acha de trocar por este, pelas notas (nada de texto de
 * saúde novo): 5 pontos ou mais acima = recomenda; até 4 de diferença = tanto faz (dizendo qual
 * fica um pouco à frente); abaixo = não recomenda. Produto não seguro pra ela (aviso forte, ou
 * gestação declarada/sem resposta e não seguro na gestação) = não recomenda, com o aviso, e sem
 * botão. Sem rotina lida → null (o bloco espera).
 */
function compararComRotina(c: Ctx, id: Ident, nota: number | null, categoria: string | null, seguro: boolean, avisoForte: string | null, rotina: MinhaRotina | null): { linhas: LinhaRotina[] | null; noPasso: NoPasso | null } {
  if (!rotina) return { linhas: null, noPasso: null };
  const linhas: LinhaRotina[] = [];
  let noPasso: NoPasso | null = null;
  let temPassoDaCategoria = false;
  for (const periodo of ['am', 'pm'] as const) {
    const lista = rotina[periodo] ?? [];
    lista.forEach((p, i) => {
      const numero = i + 1;
      const atualId = p.produto ? identificar(c.b, p.produto) : null;
      const atual = p.produto ? { nome: nomeCurto(p.produto), img: p.produto.recorteUrl ?? p.produto.imagemUrl } : null;
      const base = {
        key: p.id, passoId: p.id, periodo, numero, atual,
        nomePasso: p.nome?.trim() || p.passoIdealNome?.trim() || (categoria ? t(categoria) : ''),
      };
      if (atualId && mesmoProduto(id, atualId)) {
        temPassoDaCategoria = true;
        if (!noPasso) noPasso = { passo: p, posicao: numero, anterior: i > 0 ? nomeDoPasso(lista[i - 1]) : null };
        linhas.push({ ...base, veredito: 'mesmo', motivo: null, podeUsar: false });
        return;
      }
      if (!categoria || categoriaDoPasso(c, p) !== categoria) return;
      temPassoDaCategoria = true;
      if (!seguro) {
        linhas.push({ ...base, veredito: 'nao_recomenda', podeUsar: false, motivo: avisoForte ?? t('Esse produto pede cuidado na sua pele.') });
        return;
      }
      if (!p.produto || !atualId) {
        linhas.push({ ...base, veredito: 'vazio', podeUsar: true, motivo: nota != null
          ? t('Esse passo está sem produto, e este combina {{a}}% com a sua pele.', { a: nota })
          : t('Esse passo está sem produto.') });
        return;
      }
      const notaAtual = notaDe(c, p.produto.origem, atualId, recDe(c.b.passosRec, atualId.catId, periodo).rec);
      if (nota == null || notaAtual == null) {
        linhas.push({ ...base, veredito: 'sem_nota', motivo: null, podeUsar: true });
        return;
      }
      const ab = { a: nota, b: notaAtual };
      const dif = nota - notaAtual;
      if (dif >= VALE_TROCAR) {
        linhas.push({ ...base, veredito: 'recomenda', podeUsar: true, motivo: t('Este combina mais com a sua pele: {{a}}% contra {{b}}% do seu.', ab) });
      } else if (-dif < VALE_TROCAR) {
        const lado = dif > 0 ? t('Se quiser trocar, este fica um pouco à frente.') : dif < 0 ? t('Se for trocar, o seu fica um pouco à frente.') : '';
        linhas.push({ ...base, veredito: 'tanto_faz', podeUsar: true,
          motivo: [t('Os dois combinam parecido com a sua pele: {{a}}% e {{b}}%.', ab), lado].filter(Boolean).join(' ') });
      } else {
        linhas.push({ ...base, veredito: 'nao_recomenda', podeUsar: true, motivo: t('O seu combina mais com a sua pele: {{b}}% contra {{a}}% deste.', ab) });
      }
    });
  }
  if (categoria && !temPassoDaCategoria) {
    linhas.push({ key: 'sem-passo', passoId: '', periodo: 'am', numero: 0, nomePasso: '', atual: null, veredito: 'sem_passo', podeUsar: false,
      motivo: t('Sua rotina não tem um passo de {{categoria}}.', { categoria: t(categoria).toLowerCase() }) });
  }
  return { linhas, noPasso };
}

/**
 * Monta a ficha na hora (síncrono) a partir da base de produtos da Rotina — a mesma da folha
 * "Escolher produto" (`components/rotina/EscolherProdutoSheet`: pele, estante, escaneados,
 * recomendação, catálogo e faixas de preço), pré-carregada quando a Rotina ganha foco. Assim a
 * ficha abre já preenchida, sem esperar o servidor. `passo` null = modo produto, que usa `rotina`.
 */
export function montarFicha(b: BaseProdutos, passo: PassoRotina | null, produto: ProdutoDoPasso, rotina: MinhaRotina | null = null): DadosFicha {
  const { pele, colecao, passosRec, prodPorId, faixas } = b;
  const c: Ctx = { b, scanPorId: new Map(b.scans.map((x) => [x.id, x.result])) };
  const scanPorId = c.scanPorId;

  // De onde vem o produto: catálogo, scan, ou o item da estante (que aponta para um dos dois).
  const id = identificar(b, produto);
  const { catId, scanId, item } = id;

  // O recomendado (com a nota da régua) e o passo da recomendação em que ele está. Sem ele, o
  // passo da recomendação com o mesmo nome (mesma regra da folha "Escolher produto").
  let { rec, passoRec } = recDe(passosRec, catId, passo?.periodo ?? null);
  if (!passoRec && passo) {
    const nomes = new Set([passo.nome, passo.passoIdealNome].filter(Boolean).map((n) => normStepKey(n!)));
    passoRec = passosRec.find((r) => !r?.sem_produto && nomes.has(normStepKey(r?.passo ?? '')) && String(r?.periodo ?? '').includes(passo.periodo))
      ?? passosRec.find((r) => !r?.sem_produto && nomes.has(normStepKey(r?.passo ?? '')));
  }

  const scanAtual: any = scanId ? scanPorId.get(scanId) ?? null : null;
  const prodAtual: any = catId ? prodPorId.get(catId) ?? null : null;
  const categoria = categoriaDe(c, id);

  // ── Nota e veredito (o da análise do scan; sem ele, pela nota: 75+ / 40–74 / abaixo de 40) ──
  const nota = notaDe(c, produto.origem, id, rec);
  const veredito: Veredito | null = VEREDITOS.has(scanAtual?.veredito)
    ? scanAtual.veredito
    : nota == null ? null : nota >= 75 ? 'pode_usar' : nota >= 40 ? 'com_ressalva' : 'evitaria';

  // ── Por que ──
  let porque: LinhaPorque[] = linhasDoServidor(rec);
  if (!porque.length) {
    if (scanAtual) {
      const frase = texto(scanAtual.resultado_esperado_para_voce) || texto(scanAtual.o_que_faz) || texto(scanAtual.resumo);
      const trata: string[] = Array.isArray(scanAtual?.regua?.trata) ? scanAtual.regua.trata.filter((x: unknown) => typeof x === 'string') : [];
      const rotulo = trata.length ? t('Sua análise: {{queixa}}', { queixa: trata.map((d) => t(d).toLowerCase()).join(', ') }) : null;
      if (frase) porque = [{ rotulo, texto: frase }];
    } else {
      const frase = texto(rec?.copy) || texto(prodAtual?.porque_e_especial);
      if (frase) porque = [{ rotulo: null, texto: frase }];
    }
  }

  // ── Fique de olho ──
  // Na Rotina, o aviso gravado no passo; no modo produto, o aviso do produto pra pele dela.
  const avisos: string[] = [];
  const junta = (a: string) => { const x = a.trim(); if (x && !avisos.includes(x)) avisos.push(x); };
  if (passo) {
    if (passo.aviso && passo.aviso.nivel !== 'nenhum' && passo.aviso.texto) junta(t(passo.aviso.texto));
  } else {
    const proprio = avaliarProduto(avaliavelDe(c, id), pele);
    if (proprio.nivel !== 'nenhum' && proprio.texto) junta(t(proprio.texto));
  }
  if (Array.isArray(scanAtual?.avisos)) for (const a of scanAtual.avisos) if (typeof a === 'string') junta(a);
  if (rec?.reserva === true) junta(t(TEXTO_RESERVA));

  // ── Modo produto: "Na sua rotina" no lugar das opções ──
  if (!passo) {
    const av = avaliavelDe(c, id);
    const seguro = seguroParaSugerir(av, pele);
    const forte = avaliarProduto(av, pele);
    const { linhas, noPasso } = compararComRotina(c, id, nota, categoria, seguro, forte.nivel === 'forte' && forte.texto ? t(forte.texto) : null, rotina);
    return { nota, veredito, porque, avisos, parecidas: [], opcoes: [], categoria, naRotina: linhas, noPasso };
  }

  // Recomendados candidatos: os do passo + todos os outros da recomendação (a categoria filtra
  // depois). Nota de cada um: a gravada no recomendado (a do passo primeiro).
  const doPassoRec = new Set<string>((Array.isArray(passoRec?.produtos) ? passoRec.produtos : [])
    .map((x: any) => x?.produto_id).filter((x: unknown): x is string => typeof x === 'string'));
  const notaRec = new Map<string, number>();
  const todosRec: string[] = [];
  for (const r of [passoRec, ...passosRec.filter((x) => x !== passoRec)]) {
    for (const x of Array.isArray(r?.produtos) ? r.produtos : []) {
      const pid = x?.produto_id;
      if (typeof pid !== 'string' || pid === catId) continue;
      if (!todosRec.includes(pid)) todosRec.push(pid);
      const n = num(x?.compatibilidade);
      if (n != null && !notaRec.has(pid)) notaRec.set(pid, n);
    }
  }
  // Estante da mesma categoria (só "tenho"), fora o próprio produto.
  const daEstante = categoria
    ? colecao.filter((x) => x.status === 'tenho' && x.id !== produto.id
      && !(catId && x.produtoId === catId) && !(scanId && x.productScanId === scanId)
      && catOf(x.categoria) === categoria)
    : [];

  // ── Opções: estante primeiro, depois os recomendados; cada grupo pela nota ──
  const rotuloPasso = passo.nome?.trim() || (categoria ? t(categoria) : '');
  const pelaNota = (a: Parecida, z: Parecida) => (z.compat ?? -1) - (a.compat ?? -1);
  const estante: Parecida[] = [];
  const recomendados: Parecida[] = [];
  for (const x of daEstante) {
    const p = x.produtoId ? prodPorId.get(x.produtoId) : undefined;
    const sc = !p && x.productScanId ? scanPorId.get(x.productScanId) : undefined;
    const av = p ? avaliavelCatalogo(p) : sc ? avaliavelScan(sc, x.nome) : { nome: x.nome, categoria: x.categoria, compat: x.compat, veredito: x.verdict };
    if (!seguroParaSugerir(av, pele)) continue;
    estante.push({
      key: `e:${x.id}`, ref: { origem: 'estante', id: x.id }, marca: x.marca, nome: x.nome,
      img: (x.cutoutStatus === 'ok' ? x.cutoutUrl : null) ?? x.photoUrl, cut: x.cutoutStatus === 'ok' && !!x.cutoutUrl,
      catalogoId: x.produtoId ?? null, naEstante: true, rotulo: t('Na sua estante'), compat: x.compat,
      faixa: x.produtoId ? faixas.get(x.produtoId) : undefined,
    });
  }
  const jaTem = new Set(daEstante.map((x) => x.produtoId).filter(Boolean));
  for (const pid of todosRec) {
    const p: any = prodPorId.get(pid);
    if (!p || jaTem.has(pid)) continue;
    // Do passo, ou da mesma categoria (sem categoria conhecida: só os do passo).
    if (!doPassoRec.has(pid) && !(categoria && catOf(p.categoria) === categoria)) continue;
    if (!seguroParaSugerir(avaliavelCatalogo(p), pele)) continue;
    const recorte = p.imagem_recorte_status === 'ok' ? p.imagem_recorte_url : null;
    recomendados.push({
      key: `c:${pid}`, ref: { origem: 'catalogo', id: pid }, marca: p.marca ?? null, nome: p.nome ?? null,
      img: recorte ?? p.imagem_url ?? null, cut: !!recorte, catalogoId: pid,
      naEstante: false, rotulo: rotuloPasso, compat: notaRec.get(pid) ?? null, faixa: faixas.get(pid),
    });
  }
  const opcoes = [...estante.sort(pelaNota), ...recomendados.sort(pelaNota)];

  return { nota, veredito, porque, avisos, parecidas: opcoes.slice(0, MAX_PARECIDAS), opcoes, categoria, naRotina: null, noPasso: null };
}

/** A Minha rotina que a aba Rotina já leu (cache em memória), ou null. */
function rotinaNaMao(uid: string): MinhaRotina | null {
  return peekCache<MinhaRotina>(`minharotina:${uid}`)?.data ?? null;
}

/** A ficha já pronta, se a base da Rotina está na memória (para abrir sem esperar), ou null. */
export function fichaNaMao(uid: string | null, passo: PassoRotina | null, produto: ProdutoDoPasso): DadosFicha | null {
  const b = baseProdutosNaMao(uid);
  if (!b || !uid) return null;
  try { return montarFicha(b, passo, produto, passo ? null : rotinaNaMao(uid)); } catch { return null; }
}

/** Lê a base (da memória se ainda vale; `forcar` = do servidor) e monta a ficha. */
export async function carregarFicha(passo: PassoRotina | null, produto: ProdutoDoPasso, forcar = false): Promise<DadosFicha> {
  const uid = await getUserId();
  if (!uid) return DADOS_VAZIOS;
  const [b, rotina] = await Promise.all([
    carregarBaseProdutos(uid, forcar),
    passo ? Promise.resolve(null) : (!forcar && rotinaNaMao(uid)) || listarMinhaRotina(uid).catch(() => null),
  ]);
  return montarFicha(b, passo, produto, rotina);
}

/**
 * "Já tenho esse": o produto vai para a estante como "tenho" (com a marca de que foi ela quem
 * disse) e o passo passa a usar esse item da estante. Devolve o produto do passo já atualizado.
 */
export async function marcarQueJaTem(passo: PassoRotina, produto: ProdutoDoPasso): Promise<ProdutoDoPasso> {
  const uid = await getUserId();
  if (!uid) throw new Error('sem sessão');
  if (produto.origem === 'escaneado') return { ...produto, status: 'tenho' };
  const colecaoId = produto.origem === 'estante' ? produto.id : await paraEstante(uid, { origem: 'catalogo', id: produto.id });
  await setColecaoStatus(colecaoId, 'tenho');
  if (produto.origem === 'catalogo') await definirProdutoDoPasso(passo.id, { origem: 'estante', id: colecaoId }, passo.aviso);
  return {
    ...produto, origem: 'estante', id: colecaoId, status: 'tenho',
    catalogoId: produto.origem === 'catalogo' ? produto.id : produto.catalogoId ?? null,
  };
}

/**
 * Troca o produto do passo por uma das opções da ficha. O produto vai pela estante, como em toda
 * escolha de produto (`definirProdutoDoPasso`): recomendado entra como "Quero comprar" (sugestão);
 * item da estante fica com o status que tem. Grava o aviso do produto novo pra pele dela.
 */
export async function trocarPorOpcao(passo: PassoRotina, op: Parecida): Promise<{ produto: ProdutoDoPasso; aviso: Aviso }> {
  const uid = await getUserId();
  if (!uid) throw new Error('sem sessão');
  const aviso = await avisoDoProduto(uid, op.ref);
  const colecaoId = await paraEstante(uid, op.ref);
  await definirProdutoDoPasso(passo.id, { origem: 'estante', id: colecaoId }, aviso);
  const { data } = await supabase.from('colecao_produtos').select('status').eq('id', colecaoId).maybeSingle();
  const status = (data?.status ?? (op.ref.origem === 'catalogo' ? 'quero_comprar' : 'tenho')) as ProdutoDoPasso['status'];
  return {
    aviso,
    produto: {
      origem: 'estante', id: colecaoId, marca: op.marca, nome: op.nome,
      imagemUrl: op.img, recorteUrl: op.cut ? op.img : null, status, catalogoId: op.catalogoId,
    },
  };
}

/**
 * "Já tenho esse" no modo produto: só põe o produto na estante como "tenho" — não mexe em nenhum
 * passo da rotina. Devolve o produto já como item da estante.
 */
export async function guardarQueJaTem(produto: ProdutoDoPasso): Promise<ProdutoDoPasso> {
  const uid = await getUserId();
  if (!uid) throw new Error('sem sessão');
  const colecaoId = await paraEstante(uid, { origem: produto.origem, id: produto.id });
  await setColecaoStatus(colecaoId, 'tenho');
  return {
    ...produto, origem: 'estante', id: colecaoId, status: 'tenho',
    catalogoId: produto.origem === 'catalogo' ? produto.id : produto.catalogoId ?? null,
  };
}

/**
 * "Usar no passo" do modo produto: o produto passa a ser o do passo (pela estante, como em toda
 * escolha: recomendado entra como "Quero comprar", escaneado como "tenho"), com o aviso dele pra
 * pele dela. Devolve o produto já como item da estante.
 */
export async function usarNoPasso(passoId: string, produto: ProdutoDoPasso): Promise<ProdutoDoPasso> {
  const uid = await getUserId();
  if (!uid) throw new Error('sem sessão');
  const ref: RefProduto = { origem: produto.origem, id: produto.id };
  const aviso = await avisoDoProduto(uid, ref);
  const colecaoId = await paraEstante(uid, ref);
  await definirProdutoDoPasso(passoId, { origem: 'estante', id: colecaoId }, aviso);
  const { data } = await supabase.from('colecao_produtos').select('status').eq('id', colecaoId).maybeSingle();
  const status = (data?.status ?? (produto.origem === 'catalogo' ? 'quero_comprar' : 'tenho')) as ProdutoDoPasso['status'];
  return {
    ...produto, origem: 'estante', id: colecaoId, status,
    catalogoId: produto.origem === 'catalogo' ? produto.id : produto.catalogoId ?? null,
  };
}

/**
 * Tela "Por que essa rotina é sua" (1.72, `app/(app)/por-que-rotina.tsx`): os textos que a ficha
 * já tem, separados em "para que serve" (o que o produto faz: `o_que_faz` do scan ou "por que é
 * especial" do catálogo) e "por que escolhemos" (as linhas do "Por que" da ficha, sem repetir o
 * primeiro). Nada é escrito aqui: sem dado, o campo fica vazio.
 */
export function textosDoProduto(b: BaseProdutos, passo: PassoRotina, produto: ProdutoDoPasso): { paraQueServe: string | null; porque: LinhaPorque[]; faixa: FaixaPreco | null } {
  const id = identificar(b, produto);
  const scan: any = id.scanId ? b.scans.find((x) => x.id === id.scanId)?.result ?? null : null;
  const cat: any = id.catId ? b.prodPorId.get(id.catId) ?? null : null;
  const serve = texto(scan?.o_que_faz) || texto(cat?.porque_e_especial) || null;
  const porque = montarFicha(b, passo, produto).porque.filter((l) => l.texto !== serve);
  // Faixa de preço: só produto do catálogo (direto ou pela estante), a de `produtos.faixa_preco`.
  const faixa = id.catId ? b.faixas.get(id.catId) ?? null : null;
  return { paraQueServe: serve, porque, faixa };
}
