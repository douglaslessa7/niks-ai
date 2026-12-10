// Simulação só leitura do montarProdutosV2 (recomendar-produtos) com um banco falso em memória.
// uso: deno run --allow-read --allow-env sim.ts <pasta .../supabase/functions> <pasta fixtures> <saida.json>
const [raiz, fix, saida] = Deno.args
const { montarProdutosV2 } = await import(`file://${raiz}/_shared/motor/recomendar.ts`)

const ler = (t: string) => Deno.readTextFileSync(`${fix}/${t}.jsonl`).split('\n').filter(Boolean)
  .map((l) => { const o = JSON.parse(l); return o.j ?? o })
const tabelas: Record<string, any[]> = {}
for (const t of ['users', 'skin_scans', 'protocolos', 'colecao_produtos', 'coach_memories', 'minha_rotina_passos',
  'recomendacoes_produtos', 'product_scans', 'produtos', 'produtos_ingredientes']) tabelas[t] = ler(t)
// marca_norm não vem no to_jsonb se for coluna gerada? (vem; se faltar, a busca por marca acha nada)

const escritas: string[] = []
function projetar(row: any, sel: string) {
  if (!sel || sel.trim() === '*') return { ...row }
  const out: any = { ...row }
  for (const c of sel.split(',').map((s) => s.trim())) {
    const m = c.match(/^(\w+):(\w+)->>(\w+)$/)
    if (m) out[m[1]] = row[m[2]]?.[m[3]] == null ? null : String(row[m[2]][m[3]])
  }
  return out
}
function consulta(tabela: string) {
  const filtros: ((r: any) => boolean)[] = []
  let sel = '*', ordem: [string, boolean] | null = null, lim: number | null = null, modo: 'lista' | 'um' | 'talvez' = 'lista'
  let escrita: string | null = null
  const q: any = {
    select(s = '*') { sel = s; return q },
    eq(c: string, v: unknown) { filtros.push((r) => r[c] === v); return q },
    neq(c: string, v: unknown) { filtros.push((r) => r[c] !== v); return q },
    in(c: string, vs: unknown[]) { filtros.push((r) => vs.includes(r[c])); return q },
    is(c: string, v: unknown) { filtros.push((r) => (r[c] ?? null) === v); return q },
    not(c: string, op: string, v: unknown) { if (op === 'is') filtros.push((r) => (r[c] ?? null) !== v); else throw new Error(`not ${op}`); return q },
    order(c: string, o?: { ascending?: boolean }) { ordem = [c, o?.ascending !== false]; return q },
    limit(n: number) { lim = n; return q },
    maybeSingle() { modo = 'talvez'; return q },
    single() { modo = 'um'; return q },
    insert() { escrita = 'insert'; return q }, update() { escrita = 'update'; return q },
    upsert() { escrita = 'upsert'; return q }, delete() { escrita = 'delete'; return q },
    then(res: any, rej: any) {
      try {
        if (escrita) { escritas.push(`${escrita} ${tabela}`); return Promise.resolve({ data: null, error: null }).then(res, rej) }
        let rows = (tabelas[tabela] ?? (() => { throw new Error(`tabela sem dados: ${tabela}`) })()).filter((r) => filtros.every((f) => f(r)))
        if (ordem) { const [c, asc] = ordem; rows = [...rows].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1)) }
        if (lim != null) rows = rows.slice(0, lim)
        rows = rows.map((r) => projetar(r, sel))
        const data = modo === 'lista' ? rows : rows[0] ?? null
        return Promise.resolve({ data, error: null }).then(res, rej)
      } catch (e) { return Promise.reject(e).then(res, rej) }
    },
  }
  return q
}
const db = { from: consulta, rpc: (n: string) => { escritas.push(`rpc ${n}`); return Promise.resolve({ data: null, error: null }) } }

const ids = ler('ids').map((x: any) => x.id)
const resultado: Record<string, unknown> = {}
for (const uid of ids) {
  for (const estante of [true, false]) {
    try {
      const r: any = await montarProdutosV2(db, uid, { simular: true, estante })
      resultado[`${uid}|${estante ? 'estante' : 'antigo'}`] = {
        vazios: r.vazios, casaFora: (r.casaFora ?? []).map((x: any) => x.colecaoId).sort(),
        semProduto: (r.recomendacao ?? []).filter((p: any) => p.sem_produto).map((p: any) => p.passo),
        passos: (r.passosMinha ?? []).map((p: any) => [p.periodo, p.nome, p.produto?.colecao_id ? `casa:${p.produto.colecao_id}` : p.produto?.produto_id ? `cat:${p.produto.produto_id}` : null, p.produto_nome]),
      }
    } catch (e) {
      resultado[`${uid}|${estante ? 'estante' : 'antigo'}`] = { erro: String((e as Error)?.message ?? e).slice(0, 200) }
    }
  }
}
Deno.writeTextFileSync(saida, JSON.stringify({ resultado, escritas: [...new Set(escritas)] }))
console.log('ok', Object.keys(resultado).length)
