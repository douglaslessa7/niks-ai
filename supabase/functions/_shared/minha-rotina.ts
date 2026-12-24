// ─────────────────────────────────────────────────────────────────────────────
// A "Minha rotina" (tabela `minha_rotina_passos`) no formato de passo que o chat, a
// análise de produto e a camada de mudanças (`protocol-write.ts`) já usam
// ({ id, name, ingredient, instruction }) — plano da Rotina, Fase 8.
//
// QUEM TEM Minha rotina: `users.minha_rotina_criada_em` preenchido (só a build nova cria
// a cópia). Para quem NÃO tem — inclusive quem ainda usa o app das lojas — tudo
// continua na rotina ideal (`protocolos`), exatamente como antes.
//
// Cada passo mapeado carrega `_rowId` (o id do registro). `applyProposal` mantém os
// passos que não toca (mesmo objeto) e cria os novos sem `_rowId` — é assim que
// `gravarMudanca` sabe o que manter, apagar ou criar. Quem grava é a função do banco
// `aplicar_rotina` (gravador único, 09/dez/2026), numa transação, com a revisão como base.
// ─────────────────────────────────────────────────────────────────────────────

import { classifyStep, detectTargetActive } from './protocol-write.ts'
import { avaliarProduto, codigoTipoPele, type Aviso } from './aviso-produto.ts'

export type PassoMinha = {
  id: number
  _rowId?: string
  name: string
  ingredient: string
  instruction: string
  produto?: string | null
  dias?: string[] | null
  [k: string]: unknown
}

export async function temMinhaRotina(supabase: any, userId: string): Promise<boolean> {
  const { data } = await supabase.from('users').select('minha_rotina_criada_em').eq('id', userId).maybeSingle()
  return !!data?.minha_rotina_criada_em
}

/** Minha rotina no formato de protocolo: { rotina_am, rotina_pm }, na ordem. */
export async function lerMinhaRotina(supabase: any, userId: string): Promise<{ rotina_am: PassoMinha[]; rotina_pm: PassoMinha[] }> {
  const { data, error } = await supabase
    .from('minha_rotina_passos')
    .select('id, periodo, ordem, nome, ingrediente, instrucao, dias, colecao_item_id, produto_catalogo_id, product_scan_id, aviso_nivel, aviso_texto, produto_estante:colecao_produtos(nome, marca, status)')
    .eq('user_id', userId)
    .order('ordem', { ascending: true })
  if (error) throw error
  const mapa = (rows: any[]) => rows.map((r, i): PassoMinha => {
    const prod = r.produto_estante ? [r.produto_estante.marca, r.produto_estante.nome].filter(Boolean).join(' ') : null
    const dias = Array.isArray(r.dias) && r.dias.length ? r.dias : null
    // O produto e os dias entram no texto do ingrediente: é o que a IA e os detectores
    // de ativo/categoria (classifyStep/detectTargetActive) leem.
    // Status da estante: o produto segue no passo, mas a IA precisa saber que ela não o tem agora.
    const st = r.produto_estante?.status
    const semEmCasa = st === 'acabou' ? ' (acabou, ela não tem agora)' : st === 'quero_comprar' ? ' (ela ainda não tem, quer comprar)' : ''
    const ingrediente = [r.ingrediente, prod ? `produto: ${prod}${semEmCasa}` : null].filter(Boolean).join(' · ')
    return {
      id: i + 1,
      _rowId: r.id,
      name: r.nome ?? prod ?? 'Passo',
      ingredient: dias ? `${ingrediente} (${dias.join('/')})` : ingrediente,
      instruction: r.instrucao ?? '',
      produto: prod,
      dias,
      // Para o passo que entra no lugar (troca de um passo ou do período) manter o produto
      // de um passo equivalente que sai — da estante, do catálogo ou escaneado.
      _colecao: r.colecao_item_id ?? null,
      _produto: refProduto(r),
      _marca: r.produto_estante?.marca ?? null,
      _produtoNome: r.produto_estante?.nome ?? null,
      _aviso: { nivel: r.aviso_nivel ?? 'nenhum', texto: r.aviso_texto ?? null },
    }
  })
  const rows = data ?? []
  return { rotina_am: mapa(rows.filter((r: any) => r.periodo === 'am')), rotina_pm: mapa(rows.filter((r: any) => r.periodo === 'pm')) }
}

// 'Sab' (camada de mudanças) → 'Sáb' (app); só os 7 dias, na ordem.
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
function diasApp(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null
  const k = (x: unknown) => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().slice(0, 3)
  const pedidos = new Set(v.map(k))
  const ok = DIAS.filter((d) => pedidos.has(k(d)))
  return ok.length && ok.length < 7 ? ok : null
}

// Passo novo equivale a um antigo? Mesma categoria E (mesmo ativo conhecido, ou mesmo
// nome). Usado só na troca do período inteiro, para não perder o produto escolhido.
const normNome = (x: unknown) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
function equivalente(novo: any, velho: PassoMinha, en = false): boolean {
  if (normNome(novo.name) === normNome(velho.name)) return true
  const cn = classifyStep(String(novo.name ?? ''), String(novo._raw?.ingredient ?? novo.ingredient ?? ''), en).category
  const cv = classifyStep(String(velho.name ?? ''), String(velho.ingredient ?? ''), en).category
  if (cn !== cv || cn === 'Cuidado') return false
  const an = detectTargetActive(String(novo.name ?? ''), String(novo._raw?.ingredient ?? novo.ingredient ?? ''), en)
  const av = detectTargetActive(String(velho.name ?? ''), String(velho.ingredient ?? ''), en)
  if (an.kind === 'known' || av.kind === 'known') return an.kind === 'known' && av.kind === 'known' && an.label === av.label
  return true // limpeza/hidratante/protetor sem ativo: mesma categoria basta
}

// ── Herança do produto (24/dez/2026) ─────────────────────────────────────────
// Antes, só a troca do período inteiro herdava, e só produto da estante: na troca de UM
// passo o novo nascia sem produto, e o da usuária sumia sem aviso. Agora, na troca de um
// passo (replace) e na do período (replace_period), o passo que ENTRA herda o produto
// (e o aviso) de um passo que SAI do mesmo período e é equivalente. Não herda: passo
// novo (add), remoção, passo que fica, tipo diferente, ou quando o chat cita outra marca
// no passo novo. A trava do banco (gatilho) continua valendo para o produto herdado.

type RefProduto = { colecao_item_id: string | null; produto_catalogo_id: string | null; product_scan_id: string | null }

function refProduto(r: any): RefProduto | null {
  const ref = {
    colecao_item_id: r?.colecao_item_id ?? null,
    produto_catalogo_id: r?.produto_catalogo_id ?? null,
    product_scan_id: r?.product_scan_id ?? null,
  }
  return ref.colecao_item_id || ref.produto_catalogo_id || ref.product_scan_id ? ref : null
}

// Produto do passo antigo; `_colecao` sozinho vale (passo montado antes de `_produto` existir).
function produtoDe(v: PassoMinha): RefProduto | null {
  return (v._produto as RefProduto | null | undefined) ?? (v._colecao ? refProduto({ colecao_item_id: v._colecao }) : null)
}

// O chat cita OUTRO produto no passo novo? As marcas vêm entre parênteses
// ("Gel de limpeza Effaclar (La Roche-Posay)"). É o mesmo produto quando a marca do antigo
// aparece em qualquer lugar do texto novo, ou quando o que está entre parênteses é a marca
// ou o nome do produto antigo (comparando sem acento, espaço nem pontuação: "Dr. Althea" =
// "Dr.Althea"). Sem marca no antigo, ou sem parênteses no novo, não dá para dizer que é
// outro → herda. Na dúvida (parêntese com outra coisa), não herda: o passo entra sem
// produto e a confirmação avisa — nunca liga o produto errado.
const compacto = (x: unknown) => normNome(x).replace(/[^a-z0-9]/g, '')
function citaOutraMarca(novo: any, velho: PassoMinha): boolean {
  const marca = compacto(velho._marca)
  if (!marca) return false
  const nomeVelho = compacto(velho._produtoNome)
  const texto = `${novo.name ?? ''} ${novo._raw?.ingredient ?? novo.ingredient ?? ''}`
  if (compacto(texto).includes(marca)) return false
  const citadas = [...texto.matchAll(/\(([^)]+)\)/g)].map((m) => compacto(m[1])).filter((c) => c.length >= 3 && !/^\d/.test(c))
  if (!citadas.length) return false
  const mesmo = (c: string) => c.includes(marca) || marca.includes(c) || (!!nomeVelho && (nomeVelho.includes(c) || c.includes(nomeVelho)))
  return !citadas.some(mesmo)
}

/** Passos que podem passar o produto adiante: os que SAEM do período, com produto, numa troca. */
function passosHerdaveis(action: string | undefined, velhos: PassoMinha[], novos: any[]): PassoMinha[] {
  if (action !== 'replace' && action !== 'replace_period') return []
  const ficam = new Set(novos.map((s) => s._rowId).filter(Boolean))
  return velhos.filter((v) => !(v._rowId && ficam.has(v._rowId)) && produtoDe(v))
}

/** Tira de `herdaveis` o passo de onde `novo` herda o produto (ou null). */
function tirarHerdado(herdaveis: PassoMinha[], novo: any, en: boolean): PassoMinha | null {
  const k = herdaveis.findIndex((v) => equivalente(novo, v, en) && !citaOutraMarca(novo, v))
  return k >= 0 ? herdaveis.splice(k, 1)[0] : null
}

function camposHerdados(herda: PassoMinha | null) {
  const ref = herda ? produtoDe(herda) : null
  const aviso = herda?._aviso as { nivel: string; texto: string | null } | undefined
  return {
    colecao_item_id: ref?.colecao_item_id ?? null,
    produto_catalogo_id: ref?.produto_catalogo_id ?? null,
    product_scan_id: ref?.product_scan_id ?? null,
    aviso_nivel: ref && aviso ? aviso.nivel : 'nenhum',
    aviso_texto: ref && aviso ? aviso.texto : null,
  }
}

// ── Produto citado que ela tem na estante (24/dez/2026) ──────────────────────────
// O passo que entra e cita no nome ou no ingrediente um produto que ela tem em casa
// ("Gel de limpeza suave (Principia GL-02)") fica ligado a esse item da estante: quando
// entrou sem produto, e também quando herdou OUTRO item da estante (o citado ganha; se o
// herdado é do catálogo ou escaneado, fica o herdado). A confirmação diz qual produto usou. Só liga quando o casamento é seguro: a marca do item aparece no texto E
// o nome do item também (todas as palavras, ou as que distinguem o produto: "GL-02",
// "Toleriane", "Hydro Boost"). Na dúvida não liga, e a confirmação avisa que o passo está
// sem produto: dois itens empatados, só a marca, só o nome, item que já está noutro passo
// do período, item que ela não tem agora (acabou / quero comprar), ou aviso forte pra pele
// dela. A instrução não conta (cita o passo vizinho: "depois lave com o Glycare").

export type ItemEstante = { id: string; marca: string | null; nome: string | null }

// Palavras que não distinguem um produto de outro da mesma marca.
const GENERICAS = new Set(('serum creme cream gel limpador limpeza cleanser hidratante moisturizer moisturizing ' +
  'protetor solar sunscreen sun fps spf facial rosto face oil oleo tonico toner locao lotion mascara mask agua water ' +
  'esfoliante sabonete liquido espuma foam cleansing acido acid gotas drops pele skin uva uvb pa ml suave gentle leve ' +
  'light hidratacao noite night dia day olhos eye eyes labial lip corpo body').split(' '))
const LIGACAO = new Set('de da do das dos com para e a o em the and with of for in by'.split(' '))
const palavrasDe = (x: unknown) => normNome(x).split(/[\s/+,;:()|]+/).map(compacto).filter(Boolean)

/** Item da estante citado no texto do passo, ou null (nenhum, ou mais de um). */
export function produtoCitado(texto: string, estante: ItemEstante[]): ItemEstante | null {
  const tc = compacto(texto)
  const tw = new Set(palavrasDe(texto))
  const tem = (w: string) => (w.length >= 4 ? tc.includes(w) : tw.has(w))
  const ok: { it: ItemEstante; inteiro: boolean }[] = []
  for (const it of estante) {
    const marca = compacto(it.marca)
    if (marca.length < 3 || !tc.includes(marca)) continue
    const daMarca = new Set(palavrasDe(it.marca))
    const ws = palavrasDe(it.nome).filter((w) => !LIGACAO.has(w) && !daMarca.has(w))
    if (!ws.length) continue
    const dist = ws.filter((w) => !GENERICAS.has(w) && !/^\d+$/.test(w) && (w.length >= 3 || /\d/.test(w)))
    const inteiro = ws.every(tem)
    const h = dist.filter(tem).length
    if (inteiro || (dist.length && (h === dist.length || (h >= 2 && h / dist.length >= 2 / 3)))) ok.push({ it, inteiro })
  }
  const final = ok.length > 1 ? ok.filter((o) => o.inteiro) : ok
  return final.length === 1 ? final[0].it : null
}

/** Aviso do item da estante pra pele dela: a mesma regra do app (lib/minhaRotina → avisoDoProduto). */
async function avisoDoItem(supabase: any, userId: string, item: { produto_id: string | null; product_scan_id: string | null }, en: boolean): Promise<Aviso> {
  const [{ data: u }, { data: sk }] = await Promise.all([
    supabase.from('users').select('pregnancy_status, tipo_pele').eq('id', userId).maybeSingle(),
    supabase.from('skin_scans').select('sebaceo:full_result->>skin_type_sebaceous, detectado:full_result->>skin_type_detected')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  const pele = { pregnancyStatus: u?.pregnancy_status ?? null, tipoPele: codigoTipoPele(u?.tipo_pele, sk, en) }
  if (item.produto_id) {
    const { data: p } = await supabase.from('produtos').select('nome, categoria, ativos_principais, seguro_gestante, tipos_pele').eq('id', item.produto_id).maybeSingle()
    return avaliarProduto({
      nome: p?.nome ?? null, categoria: p?.categoria ?? null,
      ativos: Array.isArray(p?.ativos_principais) ? p.ativos_principais : null,
      seguroGestante: typeof p?.seguro_gestante === 'boolean' ? p.seguro_gestante : null,
      tiposPele: Array.isArray(p?.tipos_pele) ? p.tipos_pele : null,
    }, pele, en)
  }
  if (!item.product_scan_id) return { nivel: 'nenhum', texto: null }
  const { data: sc } = await supabase.from('product_scans').select('produto_nome, resultado').eq('id', item.product_scan_id).maybeSingle()
  const r: any = sc?.resultado ?? {}
  return avaliarProduto({
    nome: sc?.produto_nome ?? r?.produto?.nome ?? null, categoria: r?.produto?.categoria ?? null,
    ativos: Array.isArray(r?.produto?.ativos_detectados) ? r.produto.ativos_detectados : null,
    veredito: r?.veredito ?? null, compat: typeof r?.compatibilidade === 'number' ? r.compatibilidade : null,
    avisosAnalise: Array.isArray(r?.avisos) ? r.avisos : null,
  }, pele, en)
}

/**
 * Liga aos passos novos o item da estante que eles citam (muda `passos`): os sem produto e
 * os que herdaram outro item da estante. Devolve os ligados. Erro de leitura = não liga nada
 * (o herdado fica).
 */
async function ligarCitados(supabase: any, userId: string, passos: any[], ficam: PassoMinha[], textos: Map<any, string>, en: boolean): Promise<{ nome: string; produto: string }[]> {
  const vazios = passos.filter((p) => !p.id && !p.produto_catalogo_id && !p.product_scan_id)
  if (!vazios.length) return []
  try {
    const { data, error } = await supabase.from('colecao_produtos')
      .select('id, marca, nome, status, produto_id, product_scan_id').eq('user_id', userId)
    if (error || !Array.isArray(data)) return []
    const estante = data.filter((c: any) => (c.status ?? 'tenho') === 'tenho')
    const ligados: { nome: string; produto: string }[] = []
    for (const p of vazios) {
      // Item que já está noutro passo do período (que fica ou outro que entra) não é ligado de novo.
      const usados = new Set<string>([
        ...ficam.map((v) => produtoDe(v)?.colecao_item_id),
        ...passos.filter((o) => o !== p).map((o) => o.colecao_item_id),
      ].filter((x): x is string => !!x))
      const it = produtoCitado(textos.get(p) ?? '', estante.filter((c: any) => !usados.has(c.id))) as any
      if (!it || it.id === p.colecao_item_id) continue
      const aviso = await avisoDoItem(supabase, userId, it, en)
      if (aviso.nivel === 'forte') continue
      p.colecao_item_id = it.id
      p.aviso_nivel = aviso.nivel
      p.aviso_texto = aviso.texto
      ligados.push({ nome: String(p.nome ?? ''), produto: [it.marca, it.nome].filter(Boolean).join(' ') })
    }
    return ligados
  } catch (e) {
    console.warn('ligarCitados', (e as Error)?.message)
    return []
  }
}

/** Esta conta grava pela `aplicar_rotina`? (chave `rotina_config.gravador`; erro = não). */
export async function usaGravadorUnico(supabase: any, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('usa_gravador_unico', { p_uid: userId })
  if (error) { console.warn('usa_gravador_unico', error.message); return false }
  return data === true
}

/** Revisão atual da Minha rotina (`rotina_estado`): leia ANTES de `lerMinhaRotina` e passe para `gravarMudanca`. */
export async function lerRevisao(supabase: any, userId: string): Promise<number | null> {
  const { data } = await supabase.from('rotina_estado').select('revisao').eq('user_id', userId).maybeSingle()
  return data?.revisao == null ? null : Number(data.revisao)
}

export type ResultadoGravacao = {
  status: 'aplicada' | 'igual' | 'conflito'
  /** Passos do período que o chat pediu (a lista inteira do período depois da mudança). */
  pedidos: { nome: string }[]
  gravados: { nome: string }[]
  /** O gatilho de trava não deixou entrar (contraindicado para o momento dela). */
  barrados: { nome: string }[]
  /** Entraram, mas sem o produto (o gatilho tirou o produto contraindicado). */
  semProduto: { nome: string }[]
  /** Passos NOVOS que entraram sem produto nenhum (não havia o que herdar). A confirmação avisa. */
  semProdutoNovo?: { nome: string }[]
  /** Passos novos ligados ao produto da estante que citam (`produtoCitado`). */
  ligadosCitados?: { nome: string; produto: string }[]
  /** A rotina ficou como estava: todo passo novo foi barrado e nada saiu (a confirmação diz que não aplicou). */
  nadaMudou?: boolean
}

/**
 * Grava na Minha rotina o resultado de `applyProposal` sobre `lerMinhaRotina`, só no
 * período da mudança, numa transação só (`aplicar_rotina`, origem 'chat'): o que saiu sai,
 * o que entrou é criado (origem 'chat'), o resto fica com o mesmo id. Na troca (de um passo
 * ou do período), o passo criado herda o produto (e o aviso) de um passo equivalente que
 * sai; os que entram sem produto voltam em `semProdutoNovo`, para a confirmação avisar.
 *
 * `revisao` (de `lerRevisao`, lida antes de `antes`): se a rotina mudou desde então, nada é
 * gravado e volta `status: 'conflito'` (quem chama relê e tenta de novo).
 */
export async function gravarMudanca(
  supabase: any, userId: string,
  antes: { rotina_am: PassoMinha[]; rotina_pm: PassoMinha[] },
  depois: { rotina_am: any[]; rotina_pm: any[] },
  changes: { period: 'am' | 'pm'; action?: string; ingredient: string; schedule_days?: string[] | null },
  en = false,
  revisao: number | null = null,
): Promise<ResultadoGravacao> {
  const per = changes.period
  const outro = per === 'am' ? 'pm' : 'am'
  const velhos = per === 'am' ? antes.rotina_am : antes.rotina_pm
  const novos = per === 'am' ? depois.rotina_am : depois.rotina_pm
  const doOutro = per === 'am' ? antes.rotina_pm : antes.rotina_am

  const herdaveis = passosHerdaveis(changes.action, velhos, novos)
  const textos = new Map<any, string>()
  const doPeriodo: any[] = novos.map((s) => {
    if (s._rowId) return { id: s._rowId, periodo: per }
    const ingrediente = (s._raw?.ingredient ?? changes.ingredient) || null
    const passo = {
      periodo: per,
      nome: s.name ?? null,
      ingrediente,
      instrucao: s.instruction ?? null,
      dias: diasApp(s._raw ? s._raw.schedule_days : changes.schedule_days),
      origem: 'chat',
      ...camposHerdados(tirarHerdado(herdaveis, s, en)),
    }
    textos.set(passo, `${s.name ?? ''} ${ingrediente ?? ''}`)
    return passo
  })
  // Liga o produto da estante que o passo cita, se o casamento for seguro (ganha do herdado da estante).
  const ligados = await ligarCitados(supabase, userId, doPeriodo, novos.filter((s) => s._rowId), textos, en)
  const semProdutoPedido = doPeriodo
    .filter((p) => !p.id && !p.colecao_item_id && !p.produto_catalogo_id && !p.product_scan_id)
    .map((p) => String(p.nome ?? ''))
  const lista = [
    ...doOutro.filter((s) => s._rowId).map((s) => ({ id: s._rowId, periodo: outro })),
    ...doPeriodo,
  ]
  const pedidos = novos.map((s) => ({ nome: String(s.name ?? '') }))

  const { data, error } = await supabase.rpc('aplicar_rotina', {
    p_uid: userId, p_passos: lista, p_origem: 'chat',
    p_base_revisao: revisao, p_base_em: null, p_se_mudou: 'recusar',
    p_resumo: { acao: changes.action ?? null, periodo: per },
  })
  if (error) throw error
  const r = data as { status: string; barrados?: { nome: string | null }[]; sem_produto?: { nome: string | null }[] }
  if (r.status === 'conflito') return { status: 'conflito', pedidos, gravados: [], barrados: [], semProduto: [] }
  const barrados = (r.barrados ?? []).map((b) => ({ nome: String(b.nome ?? '') }))
  const fora = new Set(barrados.map((b) => b.nome))
  const novosNomes = novos.filter((s) => !s._rowId).map((s) => String(s.name ?? ''))
  const saiu = velhos.some((v) => v._rowId && !novos.some((s) => s._rowId === v._rowId))
  return {
    status: r.status === 'igual' ? 'igual' : 'aplicada',
    nadaMudou: r.status === 'igual' || (!saiu && novosNomes.length > 0 && novosNomes.every((n) => fora.has(n))),
    pedidos,
    gravados: pedidos.filter((p) => !fora.has(p.nome)),
    barrados,
    semProduto: (r.sem_produto ?? []).map((b) => ({ nome: String(b.nome ?? '') })),
    semProdutoNovo: r.status === 'igual' ? [] : semProdutoPedido.filter((n) => !fora.has(n)).map((nome) => ({ nome })),
    ligadosCitados: r.status === 'igual' ? [] : ligados.filter((l) => !fora.has(l.nome)),
  }
}

/**
 * CAMINHO DE ANTES (conta fora da chave `rotina_config.gravador`): grava direto, sem transação.
 * Grava na Minha rotina o resultado de `applyProposal` sobre `lerMinhaRotina`, só no
 * período da mudança: apaga o que saiu, cria o que entrou (origem 'chat') e renumera.
 * Na troca (de um passo ou do período), o passo criado herda o produto (e o aviso) de um
 * passo equivalente que sai.
 */
export async function gravarMudancaDireta(
  supabase: any, userId: string,
  antes: { rotina_am: PassoMinha[]; rotina_pm: PassoMinha[] },
  depois: { rotina_am: any[]; rotina_pm: any[] },
  changes: { period: 'am' | 'pm'; action?: string; ingredient: string; schedule_days?: string[] | null },
  en = false,
): Promise<void> {
  const per = changes.period
  const velhos = per === 'am' ? antes.rotina_am : antes.rotina_pm
  const novos = per === 'am' ? depois.rotina_am : depois.rotina_pm
  const ficam = new Set(novos.map((s) => s._rowId).filter(Boolean))

  const sair = velhos.filter((s) => s._rowId && !ficam.has(s._rowId)).map((s) => s._rowId!)
  if (sair.length) {
    const { error } = await supabase.from('minha_rotina_passos').delete().in('id', sair).eq('user_id', userId)
    if (error) throw error
  }

  const agora = new Date().toISOString()
  const herdaveis = passosHerdaveis(changes.action, velhos, novos)
  for (let i = 0; i < novos.length; i++) {
    const s = novos[i]
    if (s._rowId) {
      const { error } = await supabase.from('minha_rotina_passos').update({ ordem: i + 1, updated_at: agora }).eq('id', s._rowId).eq('user_id', userId)
      if (error) throw error
    } else {
      const { error } = await supabase.from('minha_rotina_passos').insert({
        user_id: userId, periodo: per, ordem: i + 1,
        nome: s.name ?? null,
        ingrediente: (s._raw?.ingredient ?? changes.ingredient) || null,
        instrucao: s.instruction ?? null,
        dias: diasApp(s._raw ? s._raw.schedule_days : changes.schedule_days),
        origem: 'chat',
        ...camposHerdados(tirarHerdado(herdaveis, s, en)),
      })
      if (error) throw error
    }
  }
}
