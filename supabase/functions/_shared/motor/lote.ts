// Motor da rotina v2 — resultado do lote "Montar minha rotina com o que eu tenho" (puro).
//
// Formato de `rotina_lotes.resultado` que o app da loja (1.62) já lê:
//   produtos[] (por índice do lote), rotina {am, pm} (SÓ os passos com produto dela),
//   fora_da_rotina[], faltam[] ("Para completar" — aqui com o produto do catálogo), cobre_tudo.
// Campos novos (1.63): rotina_completa {am, pm} com TODOS os passos na ordem (casa,
// catálogo ou sem produto), faltam[].produto, produtos[].lista_ingredientes, motor = 'v2'.

import { ATIVOS } from './ativos.ts'
import { diasDoPasso } from './conferencia.ts'
import { ehCorteDeSeguranca, nomeDoProduto, type CategoriaCasa, type DecisaoPasso, type FichaCasa, type ResultadoCasa } from './casa.ts'

const CATEGORIA_TEXTO: Record<CategoriaCasa, string | null> = {
  limpeza: 'limpeza', limpeza_oleosa: 'óleo de limpeza', micelar: 'água micelar', tonico: 'tônico',
  serum: 'sérum', esfoliante: 'esfoliante', tratamento: 'tratamento', olhos: 'olhos',
  hidratante: 'hidratante', oclusivo: 'oclusivo', protetor: 'protetor solar', mascara: 'máscara', outro: null,
}

const FORTE_AVISO = ['reacao', 'memoria', 'gravidez']

export interface ProdutoCatalogoResumo { id: string; marca: string; nome: string; categoria: string; imagem_url?: string | null }

function resumo(p: DecisaoPasso['principal']): ProdutoCatalogoResumo | null {
  if (!p) return null
  return { id: p.id, marca: p.marca, nome: p.nome, categoria: p.categoria, imagem_url: (p as { imagem_url?: string | null }).imagem_url ?? null }
}

/** `resultado` do lote. `total` = quantos produtos ela fotografou (os não identificados não têm ficha). */
/** Sem a lista de ingredientes, produto com ativo forte não entra (`fichasDaEstante`). Texto aprovado em 09/dez/2026. */
export const FORTE_SEM_LISTA = {
  pt: 'Não conseguimos conferir todos os ingredientes deste produto. Se ele tiver ácidos ou retinol, use só à noite e com protetor solar de dia.',
  en: "We couldn't check all of this product's ingredients. If it has acids or retinol, use it only at night and wear sunscreen during the day.",
}

/**
 * Itens da estante que o motor deixou de fora por segurança, com o motivo e o nível do aviso.
 * O banco põe o motivo no passo DELA que usa o produto (o passo fica, com o aviso).
 */
export function foraDaColecao(
  r: ResultadoCasa, colecaoDe: (indice: number) => string | null, forteSemLista: string[] = [],
  /** Inglês: a tradução dos motivos (`en.ts` da função). */
  traduzir?: (t: string) => string | null,
): { colecao_item_id: string; tipo: string; texto: string; nivel: 'leve' | 'forte' }[] {
  const out: { colecao_item_id: string; tipo: string; texto: string; nivel: 'leve' | 'forte' }[] = []
  for (const x of r.fora) {
    if (!ehCorteDeSeguranca(x.motivo)) continue
    const id = x.ficha.colecaoId ?? colecaoDe(x.ficha.indice)
    if (!id) continue
    out.push({
      colecao_item_id: id, tipo: x.motivo.tipo, texto: traduzir ? (traduzir(x.motivo.texto) ?? x.motivo.texto) : x.motivo.texto,
      nivel: FORTE_AVISO.includes(x.motivo.tipo) ? 'forte' : 'leve',
    })
  }
  for (const id of forteSemLista) {
    if (!out.some((o) => o.colecao_item_id === id)) {
      out.push({ colecao_item_id: id, tipo: 'forte_sem_lista', texto: traduzir ? FORTE_SEM_LISTA.en : FORTE_SEM_LISTA.pt, nivel: 'leve' })
    }
  }
  return out
}

export function resultadoDoLote(r: ResultadoCasa, fichas: FichaCasa[], total: number) {
  const porIndice = new Map(fichas.map((f) => [f.indice, f]))
  const foraPorIndice = new Map(r.fora.map((x) => [x.ficha.indice, x.motivo]))
  const ressalvaPorIndice = new Map((r.ressalvas ?? []).map((x) => [x.indice, x.texto]))
  const naRotina = r.passos.filter((d) => d.casa)

  const produtos = []
  for (let i = 1; i <= total; i++) {
    const f = porIndice.get(i)
    if (!f) {
      produtos.push({
        indice: i, identificado: false, nome: null, marca: null, categoria: null, leu_rotulo: false,
        ingredientes_lidos: [], precisao: 'baixa', ativos_detectados: [], veredito: null, compatibilidade: null,
        nivel_aviso: 'nenhum', motivo: null, avisos: [], uso: null,
      })
      continue
    }
    const m = foraPorIndice.get(i) ?? null
    const seg = ehCorteDeSeguranca(m)
    const remedio = m?.tipo === 'medicamento'
    const passo = naRotina.find((d) => d.casa!.indice === i)
    // Reação leve (09/dez/2026): o produto da mesma família entra "com ressalva", com o aviso leve.
    const ressalva = !m && passo ? ressalvaPorIndice.get(i) ?? null : null
    const dias = passo ? diasDoPasso(passo.passo) : null
    produtos.push({
      indice: i, identificado: true, nome: f.nome, marca: f.marca, categoria: CATEGORIA_TEXTO[f.categoria],
      leu_rotulo: f.temLista, lista_ingredientes: f.temLista, ingredientes_lidos: [],
      precisao: f.temLista ? 'alta' : 'baixa',
      ativos_detectados: f.papel.map((a) => ATIVOS[a].nome),
      // Remédio de receita nunca sai "pode usar" (sem selo verde): com ressalva e a orientação
      // do dermatologista. Se o perfil contraindica, o corte de segurança vem antes (evitaria).
      // Aceito com a nota da régua (14/dez/2026): o veredito é o da faixa da régua, como no scan e
      // no recálculo da estante (bloqueio < 40 "evitaria", 40–74 "com ressalva", 75+ "pode usar").
      veredito: seg ? 'evitaria' : remedio || ressalva ? 'com_ressalva'
        : typeof f.nota === 'number' && f.nota < 40 ? 'evitaria'
        : typeof f.nota === 'number' && f.nota < 75 ? 'com_ressalva' : 'pode_usar',
      // Nota real (régua, 14/dez/2026) só para o que o motor aceitou: com lista, a nota; sem
      // lista, nenhuma. Remédio e reação leve seguem sem %; corte de segurança fica em 25 ou menos
      // (a régua não conta perfil incompleto como gestante nem vê o corte do motor e daria nota
      // alta ao lado de "evitaria"). Sem a régua (`nota` ausente): como antes, 80 ou 25.
      compatibilidade: remedio || ressalva ? null
        : seg ? (typeof f.nota === 'number' ? Math.min(f.nota, 25) : 25)
        : f.nota !== undefined ? f.nota : 80,
      nivel_aviso: seg ? (FORTE_AVISO.includes(m!.tipo) || m!.forte ? 'forte' : 'leve') : remedio || ressalva ? 'leve' : 'nenhum',
      motivo: m?.texto ?? ressalva,
      motivo_tipo: m?.tipo ?? (ressalva ? 'reacao_familia' : null),
      avisos: [],
      uso: { diario: !dias, dias },
    })
  }

  // Paliativo da etapa 1: produto da estante (fora das fotos, índice > total) entra na Minha
  // rotina, mas a tela do lote só lista as fotos dela ("Montei com X dos seus Y produtos").
  const doLote = (d: DecisaoPasso) => !!d.casa && d.casa.indice <= total
  const linha = (d: DecisaoPasso) => ({ produto_indice: d.casa!.indice, passo: d.passo.name, instrucao: d.passo.instruction ?? '', dias: diasDoPasso(d.passo) })
  const completo = (d: DecisaoPasso) => ({
    passo: d.passo.name, instrucao: d.passo.instruction ?? '', dias: diasDoPasso(d.passo), extra: !!d.extra,
    produto_indice: d.casa && doLote(d) ? d.casa.indice : null,
    produto_estante: d.casa && !doLote(d) ? { colecao_item_id: d.casa.colecaoId, marca: d.casa.marca, nome: d.casa.nome } : null,
    produto_catalogo: d.casa ? null : resumo(d.principal),
    sem_produto: d.semProduto ?? null,
  })
  const faltam = r.passos.filter((d) => !d.casa && !d.extra).map((d) => ({
    passo_ideal: d.passo.name,
    periodo: d.periodo,
    por_que: d.principal ? `Sugestão: ${nomeDoProduto(d.principal)}.` : (d.semProduto ?? ''),
    produto: resumo(d.principal),
  }))

  return {
    motor: 'v2',
    produtos,
    rotina: {
      am: r.passos.filter((d) => d.periodo === 'am' && doLote(d)).map(linha),
      pm: r.passos.filter((d) => d.periodo === 'pm' && doLote(d)).map(linha),
    },
    rotina_completa: {
      am: r.passos.filter((d) => d.periodo === 'am').map(completo),
      pm: r.passos.filter((d) => d.periodo === 'pm').map(completo),
    },
    fora_da_rotina: r.fora.filter((x) => x.ficha.indice <= total).map((x) => ({ produto_indice: x.ficha.indice, motivo: x.motivo.texto })),
    faltam,
    cobre_tudo: faltam.length === 0,
    conferencia: r.conferencia,
  }
}

/** Passos para `montar_minha_rotina_v2` (via `aplicar_lote_rotina_v2`): a rotina inteira, já com produto. */
export function passosDaMinhaRotina(r: ResultadoCasa, colecaoDe: (indice: number) => string | null) {
  const indice = { am: 0, pm: 0 }
  return r.passos.map((d) => {
    const i = d.extra ? null : indice[d.periodo]++
    const col = d.casa ? colecaoDe(d.casa.indice) : null
    return {
      periodo: d.periodo,
      nome: d.passo.name,
      ingrediente: d.passo.ingredient,
      instrucao: d.passo.instruction ?? null,
      como_usar: Array.isArray(d.passo.steps) ? d.passo.steps : null,
      tempo_espera: d.passo.waitTime ?? null,
      cor: d.passo.color ?? null,
      dias: diasDoPasso(d.passo),
      passo_ideal: i == null ? null : { periodo: d.periodo, indice: i, id: d.passo.id ?? null, nome: d.passo.name },
      produto: col ? { colecao_id: col } : d.principal ? { produto_id: d.principal.id } : null,
    }
  })
}
