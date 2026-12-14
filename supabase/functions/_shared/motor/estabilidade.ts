// Motor da rotina v2 — produtos ESTÁVEIS entre gerações (01/dez/2026).
//
// Caso real (caso de suporte de 30/nov/2026): a rotina foi gerada duas vezes em 30 min e os
// produtos recomendados mudaram todos, sem explicação. Ela já tinha ido procurar os primeiros.
//
// Regra: o produto principal de cada passo SÓ muda quando precisa —
//   • o passo continua do mesmo tipo (e, se é tratamento, com o mesmo ativo) e o produto de antes
//     ainda serve (passa em todos os filtros de agora: segurança, pele, alergia, fortes) → fica;
//   • o ativo do passo mudou, o produto não serve mais para o perfil, saiu do catálogo, ou ela tem
//     um de casa → troca, e a troca é registrada com o MOTIVO (o app mostra).
// Puro: sem banco. Testes em estabilidade_test.ts.

import { ativosDoPasso, type Passo } from './conferencia.ts'
import { tipoDoPasso, type Escolha, type ProdutoCatalogo } from './produtos.ts'

export interface PassoRecomendado {
  passo: string
  periodo?: string
  produtos?: { produto_id: string; principal?: boolean }[]
  sem_produto?: boolean
}

export type MotivoTroca =
  | 'ativo_mudou'      // o passo de tratamento passou a ser de outro ativo
  | 'nao_serve_mais'   // o produto de antes não passa nos filtros de agora (perfil, segurança)
  | 'saiu_do_catalogo' // o produto de antes não está mais ativo no catálogo
  | 'produto_de_casa'  // ela tem um produto de casa que serve para o passo
  | 'passo_novo'       // a rotina ganhou um passo
  | 'passo_saiu'       // a rotina perdeu um passo

export interface Mudanca {
  passo: string
  motivo: MotivoTroca
  antes: { id: string; nome: string } | null
  depois: { id: string; nome: string } | null
  ativo_antes?: string | null
  ativo_depois?: string | null
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
const passoDoNome = (nome: string): Passo => ({ name: nome, ingredient: '' } as Passo)
const nomeProduto = (p: ProdutoCatalogo | undefined, id: string) => (p ? `${p.marca} ${p.nome}` : id)

/**
 * Mantém o principal de antes onde ele ainda serve; devolve o que mudou e por quê.
 * `elegiveis(e)` = lista do catálogo que serve para o passo HOJE (mesma função da escolha).
 * Mexe em `escolhas` no lugar (principal/alternativas).
 * `naoVolta` (modo da rotina, 14/dez/2026): produtos do catálogo que estão na estante dela e que
 * o modo `zero` ou `misto` deixou fora do passo. Não voltam como principal pela estabilidade
 * (voltariam como se fossem a escolha da NIKS) e a troca não é registrada: quem tirou foi o modo.
 */
export function manterEstaveis(
  escolhas: Escolha[],
  anterior: PassoRecomendado[] | null | undefined,
  elegiveis: (e: Escolha) => ProdutoCatalogo[],
  catalogoPorId: Map<string, ProdutoCatalogo>,
  naoVolta: ReadonlySet<string> = new Set(),
): Mudanca[] {
  const ant = (Array.isArray(anterior) ? anterior : []).filter((p) => p && typeof p.passo === 'string')
  if (!ant.length) return []

  // O mesmo passo de manhã e de noite é um só (a recomendação salva junta como 'am+pm').
  const vistos = new Set<string>()
  const unicos = ant.filter((p) => { const k = norm(p.passo); if (vistos.has(k)) return false; vistos.add(k); return true })
  const antes = unicos.map((p) => {
    const passo = passoDoNome(p.passo)
    const principal = (p.produtos ?? []).find((x) => x.principal) ?? (p.produtos ?? [])[0] ?? null
    return { nome: p.passo, chave: norm(p.passo), tipo: tipoDoPasso(passo), ativo: ativosDoPasso(passo)[0] ?? null, principal: principal?.produto_id ?? null, usado: false,
      periodos: new Set(String((p as { periodo?: unknown }).periodo ?? '').split('+')), repetido: false }
  })
  // O mesmo produto em dois passos diferentes do MESMO período (o motor punha o gel da limpeza no
  // demaquilante) não é mantido: o passo recebe a escolha nova, que já não repete (10/dez/2026).
  for (const a of antes) {
    a.repetido = !!a.principal && antes.some((b) => b !== a && b.principal === a.principal && [...a.periodos].some((x) => x && b.periodos.has(x)))
  }

  const mudancas: Mudanca[] = []
  // Outro passo (de outro nome) num período deste passo já usa o produto? Então o de antes não volta
  // e fica a escolha de agora, sem registro de troca (10/dez/2026).
  const ocupado = (e: Escolha, chave: string, id: string) => {
    const periodos = new Set(escolhas.filter((x) => norm(x.passo.name) === chave).map((x) => x.periodo))
    return escolhas.some((o) => o !== e && norm(o.passo.name) !== chave && periodos.has(o.periodo) &&
      (o.principal?.id === id || o.casa?.produtoId === id))
  }
  const feitos = new Map<string, { principal: ProdutoCatalogo | null; alternativas: ProdutoCatalogo[] }>()

  for (const e of escolhas) {
    const chave = norm(e.passo.name)
    // O mesmo passo de manhã e de noite: aplica a mesma decisão.
    const ja = feitos.get(chave)
    if (ja) {
      // ...a não ser que outro passo deste período já use o produto: aí fica a escolha de agora.
      if (!(ja.principal && ocupado(e, chave, ja.principal.id))) { e.principal = ja.principal; e.alternativas = ja.alternativas }
      continue
    }

    const tipo = tipoDoPasso(e.passo)
    const ehTrat = tipo === 'tratamento' || tipo === 'olhos'
    const livres = antes.filter((a) => !a.usado && a.tipo === tipo)
    const mesmo = livres.find((a) => a.chave === chave)
      ?? livres.find((a) => !ehTrat || a.ativo === e.ativo)
    const outroAtivo = !mesmo && ehTrat ? livres[0] : undefined
    const prev = mesmo ?? outroAtivo
    if (prev) prev.usado = true
    const prevId = prev && !prev.repetido ? prev.principal : null
    const depoisAgora = e.casa ? { id: e.casa.produtoId ?? e.casa.colecaoId, nome: `${e.casa.marca} ${e.casa.nome}` }
      : e.principal ? { id: e.principal.id, nome: nomeProduto(e.principal, e.principal.id) } : null
    const antesInfo = prevId ? { id: prevId, nome: nomeProduto(catalogoPorId.get(prevId), prevId) } : null

    if (!prev) {
      mudancas.push({ passo: e.passo.name, motivo: 'passo_novo', antes: null, depois: depoisAgora, ativo_depois: e.ativo })
    } else if (outroAtivo) {
      mudancas.push({ passo: e.passo.name, motivo: 'ativo_mudou', antes: antesInfo, depois: depoisAgora, ativo_antes: prev.ativo, ativo_depois: e.ativo })
    } else if (e.casa) {
      if (prevId && prevId !== e.casa.produtoId) {
        mudancas.push({ passo: e.passo.name, motivo: 'produto_de_casa', antes: antesInfo, depois: depoisAgora })
      }
    } else if (prevId && e.principal?.id !== prevId && !ocupado(e, chave, prevId) && !naoVolta.has(prevId)) {
      const deAntes = elegiveis(e).find((p) => p.id === prevId)
      if (deAntes) {
        // Ainda serve: volta a ser o principal; o escolhido agora vira alternativa.
        const resto = [e.principal, ...e.alternativas].filter((p): p is ProdutoCatalogo => !!p && p.id !== prevId)
        e.principal = deAntes
        e.alternativas = resto.slice(0, 2)
      } else {
        const motivo: MotivoTroca = catalogoPorId.has(prevId) ? 'nao_serve_mais' : 'saiu_do_catalogo'
        mudancas.push({ passo: e.passo.name, motivo, antes: antesInfo, depois: depoisAgora })
      }
    }
    feitos.set(chave, { principal: e.principal, alternativas: e.alternativas })
  }

  for (const a of antes) {
    if (a.usado || !a.principal) continue
    mudancas.push({ passo: a.nome, motivo: 'passo_saiu', antes: { id: a.principal, nome: nomeProduto(catalogoPorId.get(a.principal), a.principal) }, depois: null, ativo_antes: a.ativo })
  }
  return mudancas
}

/** O que vai em `recomendacoes_produtos.troca`: só quando algo mudou de fato. */
export function registroDaTroca(
  mudancas: Mudanca[],
  gatilho: 'novo_scan' | 'perfil',
  agora = new Date(),
): { em: string; gatilho: string; mudancas: Mudanca[] } | null {
  const relevantes = mudancas.filter((m) => m.antes || m.depois)
  if (!relevantes.length) return null
  return { em: agora.toISOString(), gatilho, mudancas: relevantes }
}
