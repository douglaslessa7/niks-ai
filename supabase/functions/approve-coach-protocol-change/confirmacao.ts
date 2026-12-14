// Confirmação no chat depois de aplicar uma mudança na Minha rotina (I1, dez/2026).
// Quando o gatilho de segurança barra um passo (ou tira o produto dele), a mensagem diz
// isso em vez de "Pronto, sua rotina foi atualizada". O período vem da sugestão.

type Nome = { nome?: string | null }

const nomes = (l: Nome[] | undefined) => (l ?? []).map((x) => String(x?.nome ?? '').trim()).filter(Boolean)

/** "A" · "A" e "B" · "A", "B" e "C" (com aspas). */
function lista(ns: string[], en: boolean): string {
  const q = ns.map((n) => `"${n}"`)
  if (q.length <= 1) return q[0] ?? ''
  return `${q.slice(0, -1).join(', ')} ${en ? 'and' : 'e'} ${q[q.length - 1]}`
}

export function confirmacaoAplicada(
  periodo: 'am' | 'pm',
  dados: { passos_barrados?: Nome[]; passos_sem_produto?: Nome[]; nada_aplicado?: boolean },
  en = false,
): string {
  const barrados = nomes(dados.passos_barrados)
  const semProduto = nomes(dados.passos_sem_produto)
  const quando = en ? (periodo === 'am' ? 'morning' : 'evening') : (periodo === 'am' ? 'da manhã' : 'da noite')
  const varios = barrados.length > 1

  if (barrados.length && dados.nada_aplicado) {
    if (en) return varios
      ? `I couldn't apply this change: for your safety right now, the steps ${lista(barrados, true)} can't be added to your routine yet.`
      : `I couldn't apply this change: for your safety right now, the step ${lista(barrados, true)} can't be added to your routine yet.`
    return varios
      ? `Não consegui aplicar essa mudança: por segurança para o seu momento, os passos ${lista(barrados, false)} não podem entrar na sua rotina agora.`
      : `Não consegui aplicar essa mudança: por segurança para o seu momento, o passo ${lista(barrados, false)} não pode entrar na sua rotina agora.`
  }

  const partes: string[] = []
  if (barrados.length) {
    partes.push(en
      ? (varios
        ? `I updated your ${quando} routine, but the steps ${lista(barrados, true)} weren't added: for your safety right now, they can't be added yet.`
        : `I updated your ${quando} routine, but the step ${lista(barrados, true)} wasn't added: for your safety right now, it can't be added yet.`)
      : (varios
        ? `Atualizei sua rotina ${quando}, mas os passos ${lista(barrados, false)} não entraram: por segurança para o seu momento, eles não podem entrar agora.`
        : `Atualizei sua rotina ${quando}, mas o passo ${lista(barrados, false)} não entrou: por segurança para o seu momento, ele não pode entrar agora.`))
  }
  if (semProduto.length) {
    const v = semProduto.length > 1
    partes.push(en
      ? (v
        ? `The steps ${lista(semProduto, true)} were added without a product: for your safety right now, the chosen products can't be used yet. Tap "See suggestions" on each step to see other options.`
        : `The step ${lista(semProduto, true)} was added without a product: for your safety right now, the chosen product can't be used yet. Tap "See suggestions" on the step to see other options.`)
      : (v
        ? `Os passos ${lista(semProduto, false)} entraram sem produto: por segurança para o seu momento, os produtos escolhidos não podem ser usados agora. Toque em "Ver sugestões" em cada passo para ver outras opções.`
        : `O passo ${lista(semProduto, false)} entrou sem produto: por segurança para o seu momento, o produto escolhido não pode ser usado agora. Toque em "Ver sugestões" no passo para ver outras opções.`))
  }
  if (!partes.length) return en ? `Done, your ${quando} routine has been updated ✓` : `Pronto, sua rotina ${quando} foi atualizada ✓`
  // Só sem produto (nada barrado): avisa que atualizou antes de explicar o passo.
  if (!barrados.length) partes.unshift(en ? `I updated your ${quando} routine.` : `Atualizei sua rotina ${quando}.`)
  return partes.join(' ')
}
