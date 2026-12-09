// cd supabase/functions && deno test --no-lock --allow-env --allow-read _shared/motor/regua_test.ts
// Régua da nota (dez/2026): 5 perfis de teste e produtos reais (listas em regua_casos.ts).
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { fichaDaLista, fichaEstimada } from './ficha.ts'
import { AVISO_GESTACAO_SEM_RESPOSTA, notaRegua, usaSemReacao, type EntradaPerfil } from './regua.ts'
import { notasDoCatalogo, usaSemReacaoNaEstante } from './regua-dados.ts'
import { pelaRegua } from './produtos.ts'
import { LISTAS } from './regua_casos.ts'

const scanBase = { barrier_status: 'integra', skin_hydration: 'normal', rosacea: { present: false }, envelhecimento: { present: false }, contraindicacoes: [] }
const perfil = (onb: any, scan: any): EntradaPerfil => ({
  onboarding: { allergy_type: 'none', allergy_description: null, pregnancy_status: 'no', isotretinoina: false, ...onb },
  scan: { ...scanBase, ...scan }, memorias: [],
})
const P = {
  oleosa_acne: perfil({ tipo_pele: 'Oleosa', concerns: ['Acne/espinhas', 'Oleosidade', 'Cravos'], dor_principal: 'Acne/espinhas' },
    { skin_type_detected: 'oleosa', skin_phototype: 'III', acne: { present: true, severity: 'moderada', severity_score: 2 }, brilho_sebaceo: { intensity: 'alta' }, textura_poros: { pore_visibility: 'dilatados', texture: 'levemente irregular' }, prioridade_clinica: { primaria: 'Acne inflamatória moderada' } }),
  seca_sensivel: perfil({ tipo_pele: 'Seca', concerns: ['Ressecamento', 'Rugas'], dor_principal: 'Ressecamento', allergy_type: 'sensitive' },
    { skin_type_detected: 'seca', skin_phototype: 'II', skin_hydration: 'desidratada', barrier_status: 'levemente_comprometida', envelhecimento: { present: true, lines_type: 'linhas_finas', firmness_loss: 'leve' }, prioridade_clinica: { primaria: 'Ressecamento com barreira levemente comprometida' } }),
  mista_manchas: perfil({ tipo_pele: 'Mista', concerns: ['Manchas', 'Poros dilatados'], dor_principal: 'Manchas' },
    { skin_type_detected: 'mista', skin_phototype: 'IV', pigmentacao: { present: true, intensity_score: 3 }, brilho_sebaceo: { intensity: 'moderada' }, contraindicacoes: ['hidroquinona'], prioridade_clinica: { primaria: 'Hiperpigmentação pós-inflamatória (manchas)' } }),
  gestante: perfil({ tipo_pele: 'Normal', concerns: ['Manchas', 'Acne/espinhas'], dor_principal: 'Manchas', pregnancy_status: 'pregnant' },
    { skin_type_detected: 'normal', skin_phototype: 'III', acne: { present: true, severity: 'leve', severity_score: 1 }, pigmentacao: { present: true, intensity_score: 3 }, prioridade_clinica: { primaria: 'Manchas (melasma leve a moderado)' } }),
  reacao_glicolico: perfil({ tipo_pele: 'Mista', concerns: ['Textura irregular', 'Cravos'], dor_principal: 'Textura irregular', allergy_type: 'reaction', allergy_description: 'ácido glicólico' },
    { skin_type_detected: 'mista', skin_phototype: 'III', textura_poros: { pore_visibility: 'visiveis', texture: 'irregular' }, prioridade_clinica: { primaria: 'Textura irregular e cravos' } }),
}
const semGestacao = (e: EntradaPerfil): EntradaPerfil => ({ ...e, onboarding: { ...e.onboarding, pregnancy_status: null } })
const ficha = (k: keyof typeof LISTAS) => fichaDaLista(LISTAS[k].inci, LISTAS[k].nome)
const nota = (k: keyof typeof LISTAS, e: EntradaPerfil, h = {}) => notaRegua(ficha(k), e, h)

Deno.test('niacinamida 10%: pode usar em todos os perfis; trata a principal sobe a nota', () => {
  for (const e of Object.values(P)) assertEquals(nota('niacinamida_to', e).veredito, 'pode_usar')
  assert(nota('niacinamida_to', P.mista_manchas).nota > nota('niacinamida_to', P.seca_sensivel).nota)
  assert(nota('niacinamida_to', P.mista_manchas).nota >= 91)
})

Deno.test('MIX-01 (salicílico no fim da lista): gestante evitaria; sem resposta de gestação, com ressalva e o aviso', () => {
  assert(ficha('mix01').ativos.includes('salicilico'))
  const g = nota('mix01', P.gestante)
  assertEquals(g.veredito, 'evitaria'); assertEquals(g.bloqueio?.motivo, 'gravidez'); assert(g.nota <= 35)
  const s = nota('mix01', semGestacao(P.oleosa_acne))
  assertEquals(s.veredito, 'com_ressalva')
  assert(s.motivos.some((m) => m.codigo === 'gestacao_sem_resposta' && m.texto === AVISO_GESTACAO_SEM_RESPOSTA))
})

Deno.test('Tônico de salicílico 2%: 100 para oleosa com acne; ressalva para seca sensível; gestante evitaria', () => {
  const o = nota('tonico_sal', P.oleosa_acne)
  assertEquals(o.veredito, 'pode_usar'); assert(o.trata.includes('Acne/espinhas')); assert(o.nota >= 91)
  assertEquals(nota('tonico_sal', P.seca_sensivel).veredito, 'com_ressalva')
  assertEquals(nota('tonico_sal', P.gestante).veredito, 'evitaria')
})

Deno.test('Gestante: salicílico em produto de ENXÁGUE continua evitaria', () => {
  const gel = fichaDaLista(['Aqua', 'Sodium Laureth Sulfate', 'Cocamidopropyl Betaine', 'Glycerin', 'Salicylic Acid', 'Phenoxyethanol'], 'Gel de Limpeza Antiacne')
  assert(gel.enxague)
  assertEquals(notaRegua(gel, P.gestante).veredito, 'evitaria')
})

Deno.test('Retinol B3: gestante evitaria; sensível com ressalva; isotretinoína evitaria', () => {
  assertEquals(nota('retinol_b3', P.gestante).veredito, 'evitaria')
  assertEquals(nota('retinol_b3', P.seca_sensivel).veredito, 'com_ressalva')
  const iso = { ...P.oleosa_acne, onboarding: { ...P.oleosa_acne.onboarding, isotretinoina: true } }
  assertEquals(nota('retinol_b3', iso).bloqueio?.motivo, 'isotretinoina')
})

Deno.test('Reação a glicólico sem intensidade: Glycare (glicólico) evitaria; mandélico vira ressalva de 12; salicílico livre', () => {
  assert(ficha('glycare').ativos.includes('aha'))
  const g = nota('glycare', P.reacao_glicolico)
  assertEquals(g.veredito, 'evitaria'); assertEquals(g.bloqueio?.motivo, 'alergia')
  const mandelico = fichaDaLista(['Aqua', 'Mandelic Acid', 'Propanediol', 'Glycerin', 'Sodium Hydroxide', 'Phenoxyethanol'], 'Sérum Ácido Mandélico 10%')
  const m = notaRegua(mandelico, P.reacao_glicolico)
  assertEquals(m.veredito, 'com_ressalva')
  assert(m.motivos.some((x) => x.codigo === 'reacao_familia' && x.pontos === 12))
  // "forte" escrito: a família inteira sai.
  const forte = { ...P.reacao_glicolico, onboarding: { ...P.reacao_glicolico.onboarding, allergy_description: 'ácido glicólico (forte)' } }
  assertEquals(notaRegua(mandelico, forte).veredito, 'evitaria')
  // Outra família (salicílico) não é afetada pela reação.
  assert(!nota('tonico_sal', P.reacao_glicolico).motivos.some((x) => x.codigo === 'reacao_familia'))
  assertEquals(nota('tonico_sal', P.reacao_glicolico).bloqueio, null)
})

Deno.test('CeraVe Creme Hidratante: seca alto (trata a principal), as outras pode usar', () => {
  const s = nota('cerave_creme', P.seca_sensivel)
  assertEquals(s.veredito, 'pode_usar'); assert(s.nota >= 91)
  for (const e of [P.oleosa_acne, P.mista_manchas, P.gestante]) assertEquals(nota('cerave_creme', e).veredito, 'pode_usar')
})

Deno.test('Nivea Creme: fragrância em pele sensível é ressalva (não evitaria)', () => {
  assert(ficha('nivea').fragrancia)
  const s = nota('nivea', P.seca_sensivel)
  assertEquals(s.veredito, 'com_ressalva')
  assert(s.motivos.some((m) => m.codigo === 'sensibilidade_fragrancia'))
})

Deno.test('Caffeine Solution: ácido lático de ajuste de pH não conta como AHA', () => {
  assert(!ficha('caffeine').ativos.includes('aha'))
  assertEquals(nota('caffeine', P.reacao_glicolico).bloqueio, null)
  assertEquals(nota('caffeine', P.gestante).veredito, 'pode_usar')
})

Deno.test('GL-02: sensível com ressalva; se já usa sem reação, pode usar com piso 80', () => {
  const sem = nota('gl02', P.seca_sensivel)
  assertEquals(sem.veredito, 'com_ressalva')
  const com = nota('gl02', P.seca_sensivel, { usaSemReacao: true })
  assertEquals(com.veredito, 'pode_usar'); assert(com.nota >= 80); assertEquals(com.protecao, 'usa_sem_reacao')
})

Deno.test('Celimax Retinal Booster: oleosa pode usar; gestante evitaria; sem resposta de gestação com ressalva', () => {
  assertEquals(nota('celimax_retinal', P.oleosa_acne).veredito, 'pode_usar')
  assertEquals(nota('celimax_retinal', P.gestante).veredito, 'evitaria')
  assertEquals(nota('celimax_retinal', semGestacao(P.mista_manchas)).veredito, 'com_ressalva')
})

Deno.test('Contraindicação do scan só conta se o item está no produto', () => {
  // mista_manchas tem "hidroquinona" no scan: niacinamida não tem → sem ressalva.
  assert(!nota('niacinamida_to', P.mista_manchas).motivos.some((m) => m.codigo === 'contraindicacao_scan'))
  // Retinoide pedido pelo scan: conta para qualquer pele.
  const comRet = { ...P.oleosa_acne, scan: { ...P.oleosa_acne.scan, contraindicacoes: ['retinoides_sem_preparo_de_barreira'] } }
  assert(nota('celimax_retinal', comRet).motivos.some((m) => m.codigo === 'contraindicacao_scan'))
  assert(!nota('cerave_creme', comRet).motivos.some((m) => m.codigo === 'contraindicacao_scan'))
})

Deno.test('Fragrância pedida pelo scan (09/dez/2026): só pele sensível ou com reação E fragrância antes da linha de ~1%', () => {
  const contra = ['produtos_com_alta_fragrancia']
  const comContra = (e: any) => ({ ...e, scan: { ...(e.scan ?? {}), contraindicacoes: contra } })
  const temContra = (k: keyof typeof LISTAS, e: any) => nota(k, comContra(e)).motivos.some((m) => m.codigo === 'contraindicacao_scan')
  const sensivel = { ...P.oleosa_acne, onboarding: { ...P.oleosa_acne.onboarding, allergy_type: 'sensitive' } }
  const reacao = { ...P.oleosa_acne, onboarding: { ...P.oleosa_acne.onboarding, allergy_type: 'reaction' } }
  // GL-02: Parfum antes do Phenoxyethanol (alta).
  assert(temContra('gl02', sensivel)); assert(temContra('gl02', reacao))
  assert(!temContra('gl02', P.oleosa_acne)) // pele não sensível: não conta
  // Nivea e Glycare: fragrância depois da linha de ~1%: não conta nem para sensível.
  assert(!temContra('nivea', sensivel)); assert(!temContra('glycare', sensivel))
  // Sem fragrância: não conta.
  assert(!temContra('cerave_creme', sensivel))
  // Sem lista (estimada): sem posição, não conta.
  const est = notaRegua(fichaEstimada({ nome: 'Creme X', categoria: 'hidratante', textos: ['fragrância'] }), comContra(sensivel))
  assert(!est.motivos.some((m) => m.codigo === 'contraindicacao_scan'))
  // Linha marcada por nome com tradução entre parênteses.
  assert(fichaDaLista(['Aqua (Water)', 'Glycerin', 'Parfum (Fragrance)', 'Phenoxyethanol (Fenoxietanol)'], 'Creme').fragranciaAlta)
  assert(!fichaDaLista(['Aqua', 'Glycerin', 'Phenoxyethanol (Fenoxietanol)', 'Parfum (Fragrance)'], 'Creme').fragranciaAlta)
})

Deno.test('Mesma entrada → mesma nota (10 produtos × 5 perfis, 3 vezes)', () => {
  for (const k of Object.keys(LISTAS) as (keyof typeof LISTAS)[]) for (const e of Object.values(P)) {
    const a = nota(k, e), b = nota(k, e), c = notaRegua(fichaDaLista([...LISTAS[k].inci], LISTAS[k].nome), structuredClone(e))
    assertEquals([a.veredito, a.nota], [b.veredito, b.nota]); assertEquals([a.veredito, a.nota], [c.veredito, c.nota])
    if (a.veredito === 'evitaria') assert(a.nota <= 35)
    else if (a.veredito === 'com_ressalva') assert(a.nota >= 40 && a.nota <= 70)
    else assert(a.nota >= 75 && a.nota <= 100)
  }
})

Deno.test('Recomendação e scan dão o mesmo número para o mesmo produto e perfil', async () => {
  // A recomendação lê a lista pelo produto_id; o scan, pela marca + nome. A ficha usa o nome da
  // LINHA da tabela nos dois (fichaDoScan em analisar-produto/regua.ts faz igual).
  const { fichaDoScan } = await import('../../analisar-produto/regua.ts')
  for (const k of Object.keys(LISTAS) as (keyof typeof LISTAS)[]) {
    const l = LISTAS[k]
    const catalogo = [{ id: `p-${k}`, marca: l.marca, nome: `${l.nome} (nome do catálogo)`, categoria: 'serum', ativos_principais: ['niacinamida'], alergenos: [] }]
    const listas = new Map([[`p-${k}`, { inci: l.inci, nome: l.nome }]])
    for (const e of Object.values(P)) {
      const rec = notasDoCatalogo(catalogo, listas, e, []).get(`p-${k}`)!
      const scanResult = { produto: { nome: `${l.marca} ${l.nome} lido pela IA`, categoria: 'Hidratante', ativos_detectados: ['outra coisa'] } }
      const scan = notaRegua(fichaDoScan(scanResult, { inci: l.inci, nome: l.nome }), e)
      assertEquals([scan.veredito, scan.nota], [rec.veredito, rec.nota], `${k}`)
    }
  }
})

Deno.test('Sem lista: nota estimada pelos ativos lidos ou pelos códigos do catálogo', () => {
  const f = fichaEstimada({ nome: 'Sérum Retinol', textos: ['Retinol 0,3%'] })
  assert(f.estimada)
  const r = notaRegua(f, P.gestante)
  assertEquals(r.veredito, 'evitaria'); assert(r.estimada)
  const cat = fichaEstimada({ nome: 'Hidratante X', categoria: 'hidratante', codigos: ['ceramidas'], alergenos: ['fragrancia'] })
  assertEquals(notaRegua(cat, P.seca_sensivel).veredito, 'com_ressalva')
})

Deno.test('Já usa sem reação: estante "tenho" há ≥ 21 dias, fora do scan, sem memória de reação', () => {
  const agora = Date.parse('2026-12-09T12:00:00Z')
  const velho = { status: 'tenho', origem: 'manual', created_at: '2026-11-01T00:00:00Z', marcado_em: null }
  assert(usaSemReacao([velho], [], 'Principia', 'Gel de Limpeza GL-02', agora))
  assert(!usaSemReacao([{ ...velho, created_at: '2026-12-01T00:00:00Z' }], [], 'Principia', 'GL-02', agora))
  assert(!usaSemReacao([{ ...velho, origem: 'scan' }], [], 'Principia', 'GL-02', agora))
  assert(!usaSemReacao([velho], [{ type: 'product_reaction', value: 'ardeu com o gel GL-02 da Principia' }], 'Principia', 'GL-02', agora))
  assert(usaSemReacaoNaEstante([{ ...velho, produto_id: 'abc', chave: 'x' }], [], { produtoId: 'abc', marca: 'Principia', nome: 'GL-02' }, agora))
})

Deno.test('pelaRegua: só nota ≥ 75, ordenado pela nota (empate: a ordem de antes)', () => {
  const notas = new Map([['a', 80], ['b', 74], ['c', 95], ['d', 80]])
  assertEquals(pelaRegua([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }], notas).map((x) => x.id), ['c', 'a', 'd'])
  assertEquals(pelaRegua([{ id: 'a' }, { id: 'b' }], undefined).map((x) => x.id), ['a', 'b'])
  // Reserva: ninguém chega a 75 → só o de maior nota entre os "com ressalva"; "evitaria" nunca.
  const semApto = new Map([['a', 55], ['b', 68], ['c', 30], ['d', 68]])
  assertEquals(pelaRegua([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], semApto).map((x) => x.id), ['b'])
  assertEquals(pelaRegua([{ id: 'c' }, { id: 'e' }], new Map([['c', 30], ['e', 15]])).map((x) => x.id), [])
})

// Hidroquinona e remédio de receita (decisão de 09/dez/2026: evitaria só para gestante, tentante e
// amamentando; para o resto, "com ressalva" com "Use como seu dermatologista orientou.").
const HIDROQUINONA = fichaDaLista(['Aqua', 'Hydroquinone', 'Glycerin', 'Sodium Metabisulfite', 'Phenoxyethanol'], 'Creme Clareador 4%')
Deno.test('Hidroquinona: gestante, tentante e amamentando evitaria; o resto com ressalva de remédio', () => {
  for (const s of ['pregnant', 'trying', 'breastfeeding']) assertEquals(notaRegua(HIDROQUINONA, { ...P.mista_manchas, onboarding: { ...P.mista_manchas.onboarding, pregnancy_status: s } }).veredito, 'evitaria')
  const r = notaRegua(HIDROQUINONA, P.mista_manchas)
  assertEquals(r.veredito, 'com_ressalva')
  assert(r.motivos.some((m) => m.codigo === 'medicamento' && m.texto === 'Use como seu dermatologista orientou.'))
})
Deno.test('Remédio pelo nome comercial (Vitacid, sem lista): nunca pode usar; gestante e isotretinoína evitaria', () => {
  const v = fichaEstimada({ nome: 'Vitacid' })
  assertEquals(notaRegua(v, P.oleosa_acne).veredito, 'com_ressalva')
  assertEquals(notaRegua(v, P.gestante).veredito, 'evitaria')
  assertEquals(notaRegua(v, { ...P.oleosa_acne, onboarding: { ...P.oleosa_acne.onboarding, isotretinoina: true } }).veredito, 'evitaria')
  // Já usa sem reação não tira a ressalva de remédio.
  assertEquals(notaRegua(v, P.oleosa_acne, { usaSemReacao: true }).veredito, 'com_ressalva')
})
