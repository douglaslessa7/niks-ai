import { assert, assertEquals, assertNotEquals } from 'jsr:@std/assert@1'
import { buscarNoCache, CACHE_DIAS, chaveComFps, chavesDoCache, fpsDoNome, pediuAnaliseNova, perfilHash, produtoChave, produtoChaveAntiga } from './cache.ts'
import type { ProductContext } from './context.ts'

const ctx = (x: { profile?: Record<string, unknown>; lastScan?: Record<string, unknown> | null; memories?: any[]; protocol?: any } = {}): ProductContext => ({
  profile: {
    nome: 'Ana', genero: 'feminino', idade: 28, tipo_pele: 'mista', concerns: ['acne', 'manchas'],
    pregnancy_status: 'none', allergy_type: null, allergy_description: null, isotretinoina: 'nao',
    sun_exposure: 'baixa', sunscreen: 'sempre', skincare_routine_type: 'basic', ...x.profile,
  },
  lastScan: x.lastScan === undefined ? { id: 'scan-1', barrier_status: 'integra' } : x.lastScan,
  protocol: x.protocol ?? { rotina_am: [{ name: 'Gel de Limpeza' }], rotina_pm: [] },
  memories: x.memories ?? [],
})

// Banco de mentira: guarda os scans e responde à mesma consulta que buscarNoCache faz.
function banco() {
  const linhas: { id: string; user_id: string; produto_chave: string | null; perfil_hash: string | null; created_at: string; resultado: any }[] = []
  const supabase = {
    from: () => {
      const f: Record<string, (r: any) => boolean> = {}
      const q: any = {
        select: () => q,
        eq: (col: string, v: unknown) => { f[col] = col === 'resultado->>status' ? (r) => r.resultado?.status === v : (r) => r[col] === v; return q },
        in: (col: string, vs: unknown[]) => { f[`${col} in`] = (r) => vs.includes(r[col]); return q },
        gte: (col: string, v: string) => { f[`${col}>=`] = (r) => r[col] >= v; return q },
        order: () => q,
        limit: () => q,
        maybeSingle: async () => {
          const ok = linhas.filter((r) => Object.values(f).every((fn) => fn(r))).sort((a, b) => b.created_at.localeCompare(a.created_at))
          return { data: ok[0] ?? null, error: null }
        },
        // `await` na consulta sem maybeSingle: a lista inteira, a mais recente primeiro.
        then: (res: (v: any) => unknown) => {
          const ok = linhas.filter((r) => Object.values(f).every((fn) => fn(r))).sort((a, b) => b.created_at.localeCompare(a.created_at))
          return Promise.resolve({ data: ok, error: null }).then(res)
        },
      }
      return q
    },
  }
  return { linhas, supabase }
}

Deno.test('chave: mesmo produto com caixa, acento e marca repetida no nome dá a mesma chave', () => {
  const a = produtoChave('CeraVe', 'Loção Hidratante')
  assertEquals(a, produtoChave('cerave', 'LOCAO  hidratante!'))
  assertEquals(a, produtoChave('CeraVe', 'CeraVe Loção Hidratante'))
})

Deno.test('chave: produto parecido mas diferente não bate', () => {
  assertNotEquals(produtoChave('ISDIN', 'Fusion Water FPS 50'), produtoChave('ISDIN', 'Fusion Water FPS 30'))
  assertNotEquals(produtoChave('Principia', 'Sérum NC-10'), produtoChave('Principia', 'Sérum NC-05'))
  assertNotEquals(produtoChave('Creamy', 'Sérum Niacinamida'), produtoChave('Creamy', 'Sérum Niacinamida + Zinco'))
  assertNotEquals(produtoChave('La Roche-Posay', 'Effaclar Sérum'), produtoChave('La Roche-Posay', 'Effaclar Gel'))
})

Deno.test('chave: sem marca ou sem nome, sem cache', () => {
  assertEquals(produtoChave(null, 'Sérum'), null)
  assertEquals(produtoChave('Creamy', ''), null)
})

Deno.test('hash: mesmo perfil dá o mesmo hash; rotina e nome não mudam o hash', async () => {
  const h = await perfilHash(ctx(), 'pt')
  assertEquals(h, await perfilHash(ctx(), 'pt'))
  assertEquals(h, await perfilHash(ctx({ protocol: { rotina_am: [{ name: 'Outro' }], rotina_pm: [{ name: 'Retinol' }] } }), 'pt'))
  assertEquals(h, await perfilHash(ctx({ profile: { nome: 'Outra' } }), 'pt'))
  assertEquals(h, await perfilHash(ctx({ profile: { concerns: ['manchas', 'acne'] } }), 'pt')) // ordem das queixas
  assertEquals(h, await perfilHash(ctx({ memories: [{ type: 'preference', value: 'gosta de textura leve' }] }), 'pt'))
})

Deno.test('hash: gravidez, isotretinoína, reação, memória de reação, scan de pele e idioma mudam o hash', async () => {
  const h = await perfilHash(ctx(), 'pt')
  for (const outro of [
    ctx({ profile: { pregnancy_status: 'pregnant' } }),
    ctx({ profile: { pregnancy_status: 'trying' } }),
    ctx({ profile: { isotretinoina: 'sim' } }),
    ctx({ profile: { allergy_type: 'reaction', allergy_description: 'ácido glicólico' } }),
    ctx({ memories: [{ type: 'product_reaction', value: 'ardeu com o sérum X' }] }),
    ctx({ memories: [{ type: 'treatment', value: 'começou roacutan' }] }),
    ctx({ lastScan: { id: 'scan-2', barrier_status: 'integra' } }),
    ctx({ lastScan: { id: 'scan-1', barrier_status: 'comprometida' } }),
    ctx({ profile: { concerns: ['acne'] } }),
  ]) assertNotEquals(h, await perfilHash(outro, 'pt'))
  assertNotEquals(h, await perfilHash(ctx(), 'en'))
})

Deno.test('perfil incompleto conta como gestante também no hash', async () => {
  const incompleto = ctx({ profile: { pregnancy_status: null, concerns: [] } })
  const completo = ctx({ profile: { pregnancy_status: 'none', concerns: [] } })
  assertNotEquals(await perfilHash(incompleto, 'pt'), await perfilHash(completo, 'pt'))
})

Deno.test('mesmo produto duas vezes com o mesmo perfil: a mesma nota, sem IA', async () => {
  const { linhas, supabase } = banco()
  const chave = produtoChave('Creamy', 'Niacinamide B Complex 20%')!
  const hash = await perfilHash(ctx(), 'pt')
  linhas.push({ id: 's1', user_id: 'u1', produto_chave: chave, perfil_hash: hash, created_at: new Date(Date.now() - 3_600_000).toISOString(), resultado: { status: 'ok', compatibilidade: 82, veredito: 'pode_usar' } })
  const hit = await buscarNoCache(supabase, 'u1', produtoChave('creamy', 'Niacinamide B Complex 20 %')!, await perfilHash(ctx(), 'pt'))
  assertEquals(hit?.resultado.compatibilidade, 82)
  assertEquals(hit?.id, 's1')
})

Deno.test('perfil mudou (gestante), outra usuária, outro produto parecido ou mais de 90 dias: análise nova', async () => {
  const { linhas, supabase } = banco()
  const chave = produtoChave('Creamy', 'Niacinamide B Complex 20%')!
  const hash = await perfilHash(ctx(), 'pt')
  linhas.push({ id: 's1', user_id: 'u1', produto_chave: chave, perfil_hash: hash, created_at: new Date().toISOString(), resultado: { status: 'ok', compatibilidade: 82 } })
  assertEquals(await buscarNoCache(supabase, 'u1', chave, await perfilHash(ctx({ profile: { pregnancy_status: 'pregnant' } }), 'pt')), null)
  assertEquals(await buscarNoCache(supabase, 'u2', chave, hash), null)
  assertEquals(await buscarNoCache(supabase, 'u1', produtoChave('Creamy', 'Niacinamide B Complex 10%')!, hash), null)
  const depois = new Date(Date.now() + (CACHE_DIAS + 1) * 86_400_000)
  assertEquals(await buscarNoCache(supabase, 'u1', chave, hash, depois), null)
})

Deno.test('só análise "ok" entra no cache; a mais recente vence', async () => {
  const { linhas, supabase } = banco()
  const chave = produtoChave('A', 'B')!
  const hash = await perfilHash(ctx(), 'pt')
  linhas.push({ id: 'velho', user_id: 'u1', produto_chave: chave, perfil_hash: hash, created_at: '2026-12-01T00:00:00Z', resultado: { status: 'ok', compatibilidade: 70 } })
  linhas.push({ id: 'novo', user_id: 'u1', produto_chave: chave, perfil_hash: hash, created_at: '2026-12-05T00:00:00Z', resultado: { status: 'ok', compatibilidade: 75 } })
  linhas.push({ id: 'foto', user_id: 'u1', produto_chave: chave, perfil_hash: hash, created_at: '2026-12-06T00:00:00Z', resultado: { status: 'precisa_foto' } })
  assertEquals((await buscarNoCache(supabase, 'u1', chave, hash, new Date('2026-12-09T00:00:00Z')))?.id, 'novo')
})

Deno.test('novaAnalise: true pede análise nova de propósito', () => {
  assert(pediuAnaliseNova({ novaAnalise: true }))
  assert(!pediuAnaliseNova({ novaAnalise: 'true' }))
  assert(!pediuAnaliseNova({}))
})

// 14/dez/2026 (caso de suporte): o mesmo produto voltava com o nome em outra ordem e a nota mudava.
Deno.test('chave: palavras do nome em outra ordem dão a mesma chave', () => {
  assertEquals(produtoChave('Essential', 'Serum Niacinamida Boost NH+'), produtoChave('Essential', 'NH+ Sérum Niacinamida Boost'))
  assertEquals(produtoChave('CeraVe', 'Gel de Limpeza Espumante'), produtoChave('CeraVe', 'Espumante Gel Limpeza'))
})

Deno.test('chave: sinônimos e apelidos de marca do servidor valem', () => {
  assertEquals(produtoChave('CeraVe', 'Foaming Cleanser'), produtoChave('CeraVe', 'Cleanser Foam'))
  assertEquals(produtoChave('The Ordinary', 'Niacinamide 10% + Zinc 1%'), produtoChave('The Ordinary', 'Niacinamida 10% Zinc 1%'))
  assertEquals(produtoChave('Creamy Skincare', 'Sérum Niacinamida'), produtoChave('Creamy', 'Serum Niacinamida'))
  assertEquals(produtoChave('Principia Skincare', 'Sérum Facial NC-10'), produtoChave('Principia', 'Sérum NC-10'))
})

Deno.test('chave: parênteses e concentração continuam separando produtos (segurança)', () => {
  assertNotEquals(
    produtoChave('Creamy Skincare', 'Sérum Facial Anti-Aging (Retinal 0,05% + Gluconolactona)'),
    produtoChave('Creamy Skincare', 'Sérum Anti-Aging (Matrixyl Synthe6 + Acetil-Glucosamina)'),
  )
  assertNotEquals(produtoChave('Creamy Skincare', 'Sérum Facial Anti-Aging (Retinol + Glicosfectona)'), produtoChave('Creamy Skincare', 'Sérum Facial Anti-Aging'))
  assertNotEquals(produtoChave('TheraSkin', 'Gel Vitacid 0,25mg/g'), produtoChave('TheraSkin', 'Gel Vitacid 1mg/g'))
  assertNotEquals(produtoChave('TheraSkin', 'Gel Vitacid 0,25mg/g'), produtoChave('TheraSkin', 'Vitacid Gel'))
  assertNotEquals(produtoChave('Creamy', 'Ácido Glicólico 10%'), produtoChave('Creamy', 'Ácido Glicólico 5%'))
  assertNotEquals(produtoChave('TheraSkin', 'Vitacid Plus'), produtoChave('TheraSkin', 'Vitacid'))
})

Deno.test('chave: marca diferente continua produto diferente (Buhra × Cura)', () => {
  assertNotEquals(produtoChave('Buhra', 'Tropical Cleanser'), produtoChave('Cura', 'Tropical Cleanser'))
})

Deno.test('chave: tamanho e FPS como antes', () => {
  assertEquals(produtoChave('ISDIN', 'Fusion Water FPS 50 50ml'), produtoChave('ISDIN', 'Fusion Water FPS50'))
  assertNotEquals(produtoChave('ISDIN', 'Fusion Water FPS 50'), produtoChave('ISDIN', 'Fusion Water FPS 30'))
})

Deno.test('cache: acha a análise guardada com a chave antiga e com o nome em outra ordem', async () => {
  const { linhas, supabase } = banco()
  const hash = await perfilHash(ctx(), 'pt')
  const antiga = produtoChaveAntiga('Essential', 'Serum Niacinamida Boost NH+')!
  linhas.push({ id: 'velho', user_id: 'u1', produto_chave: antiga, perfil_hash: hash, created_at: new Date(Date.now() - 86_400_000).toISOString(), resultado: { status: 'ok', compatibilidade: 85 } })
  const chaves = chavesDoCache('Essential', 'NH+ Sérum Niacinamida Boost')
  assertEquals(chaves.length, 2) // nova + antiga deste nome
  // Guardado com a chave antiga: acha quem escreve o nome igual ao de antes.
  assertEquals((await buscarNoCache(supabase, 'u1', chavesDoCache('Essential', 'Serum Niacinamida Boost NH+'), hash))?.id, 'velho')
  // Gravado com a chave nova, acha em qualquer ordem.
  linhas.push({ id: 'novo', user_id: 'u1', produto_chave: produtoChave('Essential', 'Serum Niacinamida Boost NH+'), perfil_hash: hash, created_at: new Date().toISOString(), resultado: { status: 'ok', compatibilidade: 85 } })
  assertEquals((await buscarNoCache(supabase, 'u1', chaves, hash))?.id, 'novo')
})

// ── FPS na chave (dez/2026): a identificação rápida às vezes vem sem o FPS ─────────────────────

Deno.test('chave do protetor: FPS 30 e FPS 50 do mesmo produto dão chaves diferentes', () => {
  // Pelo nome da identificação.
  assertNotEquals(produtoChave('Principia', 'Protetor Solar PS-01 FPS 30'), produtoChave('Principia', 'Protetor Solar PS-01 FPS 50'))
  // Identificação sem o FPS: o nome completo salvo da análise decide.
  const curta = produtoChave('Principia', 'Protetor Solar PS-01')
  const fps30 = chaveComFps(curta, 'Protetor Solar Facial PS-01 FPS 30')
  const fps50 = chaveComFps(curta, 'Protetor Solar Facial PS-01 FPS 50')
  assertNotEquals(fps30, fps50)
  assertNotEquals(fps30, curta)
  // A chave gravada com o FPS do nome completo é a mesma de quando a identificação já traz o FPS.
  assertEquals(fps30, produtoChave('Principia', 'Protetor Solar PS-01 FPS 30'))
  assertEquals(chaveComFps(curta, 'Protetor Solar PS-01 (SPF50, PA++++)'), produtoChave('Principia', 'Protetor Solar PS-01 SPF 50'))
})

Deno.test('chave do protetor: sem FPS no nome completo, ou chave que já tem FPS, não muda', () => {
  const k = produtoChave('CeraVe', 'Loção Hidratante')
  assertEquals(chaveComFps(k, 'Loção Hidratante Facial'), k)
  const comFps = produtoChave('ISDIN', 'Fusion Water FPS 50')
  assertEquals(chaveComFps(comFps, 'Fusion Water Magic FPS 30'), comFps)
  assertEquals(chaveComFps(null, 'Protetor FPS 50'), null)
  assertEquals(fpsDoNome('Sun Fresh SPF50+'), 50)
  assertEquals(fpsDoNome('Gel de limpeza'), null)
})

Deno.test('cache do protetor: análise guardada de outro FPS não é devolvida', async () => {
  const { linhas, supabase } = banco()
  const hash = await perfilHash(ctx(), 'pt')
  const curta = produtoChave('Principia', 'Protetor Solar PS-01')!
  // Guardada antes do conserto: chave sem FPS, nome completo com FPS 99.
  linhas.push({ id: 'fps99', user_id: 'u1', produto_chave: curta, perfil_hash: hash, created_at: new Date(Date.now() - 7_200_000).toISOString(), resultado: { status: 'ok', compatibilidade: 60, produto: { nome: 'Protetor Solar PS-01 FPS 99' } } })
  // Identificação sem FPS: pode ser o FPS 60 → análise nova.
  assertEquals(await buscarNoCache(supabase, 'u1', curta, hash), null)
  // Identificação com FPS 60 → a de FPS 99 não serve.
  assertEquals(await buscarNoCache(supabase, 'u1', chavesDoCache('Principia', 'Protetor Solar PS-01 FPS 60'), hash), null)
  // Guardada depois do conserto (chave com o FPS do nome completo) → volta para o mesmo FPS.
  const k60 = chaveComFps(curta, 'Protetor Solar PS-01 FPS 60')!
  linhas.push({ id: 'fps60', user_id: 'u1', produto_chave: k60, perfil_hash: hash, created_at: new Date(Date.now() - 3_600_000).toISOString(), resultado: { status: 'ok', compatibilidade: 80, produto: { nome: 'Protetor Solar PS-01 FPS 60' } } })
  assertEquals((await buscarNoCache(supabase, 'u1', chavesDoCache('Principia', 'Protetor Solar PS-01 FPS 60'), hash))?.id, 'fps60')
  assertEquals(await buscarNoCache(supabase, 'u1', chavesDoCache('Principia', 'Protetor Solar PS-01 FPS 30'), hash), null)
})

Deno.test('cache sem FPS (não é protetor) continua igual', async () => {
  const { linhas, supabase } = banco()
  const hash = await perfilHash(ctx(), 'pt')
  const k = produtoChave('CeraVe', 'Loção Hidratante')!
  linhas.push({ id: 's1', user_id: 'u1', produto_chave: k, perfil_hash: hash, created_at: new Date().toISOString(), resultado: { status: 'ok', compatibilidade: 90, produto: { nome: 'Loção Hidratante Facial' } } })
  assertEquals((await buscarNoCache(supabase, 'u1', k, hash))?.id, 's1')
})
