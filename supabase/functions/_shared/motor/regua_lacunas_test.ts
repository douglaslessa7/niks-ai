// cd supabase/functions && deno test --no-lock --allow-env --allow-read _shared/motor/regua_lacunas_test.ts
// Lacunas apontadas pela revisão de 40 scans do luna (10/dez/2026).
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { notaRegua, NOTA_MAXIMA_ATIVO_FORTE, TEXTO_COMECE_DEVAGAR } from './regua.ts'
import { fichaDaLista, fichaEstimada } from './ficha.ts'

const perfil = (onb: any, scan: any = {}) => ({ onboarding: { pregnancy_status: 'no', ...onb }, scan, memorias: [] })
const OLEOSA = perfil({ tipo_pele: 'Oleosa', concerns: ['Oleosidade', 'Poros dilatados', 'Cravos'] })
const SENSIVEL = perfil({ tipo_pele: 'Mista', concerns: ['Ressecamento'], allergy_type: 'sensitive' })

// Listas públicas dos produtos de referência (resumidas, na ordem do rótulo).
const GLYCOLIC_7 = ['Aqua (Water)', 'Glycolic Acid', 'Rosa Damascena Flower Water', 'Centaurea Cyanus Flower Water', 'Aloe Barbadensis Leaf Water',
  'Sodium Hydroxide', 'Glycerin', 'Tasmannia Lanceolata Fruit/Leaf Extract', 'Panax Ginseng Root Extract', 'Phenoxyethanol']
const COMEDOMED = ['Aqua', 'Glycerin', 'Dimethicone', 'Glycolic Acid', 'Retinal', 'Butylene Glycol', 'Sodium Hydroxide', 'Carbomer', 'Phenoxyethanol']
const TXA = ['Aqua', 'Niacinamide', 'Glycerin', 'Tranexamic Acid', 'Arbutin', 'Sodium Hyaluronate', 'Rosa Damascena Flower Oil', 'Phenoxyethanol']
const LIMPEZA_BHA = ['Aqua', 'Sodium Laureth Sulfate', 'Cocamidopropyl Betaine', 'Salicylic Acid', 'Glycerin', 'Phenoxyethanol']

Deno.test('(a) Glycolic 7% Toner e Cleanance Comedomed sem ressalva: pode usar, nota até 90 e "comece devagar"', () => {
  for (const [nome, inci] of [['Glycolic Acid 7% Exfoliating Toner', GLYCOLIC_7], ['Cleanance Comedomed Peeling', COMEDOMED]] as const) {
    const r = notaRegua(fichaDaLista([...inci], nome), OLEOSA)
    assertEquals(r.veredito, 'pode_usar'); assert(r.nota <= NOTA_MAXIMA_ATIVO_FORTE, `${nome} ${r.nota}`)
    assertEquals(r.orientacao?.texto, TEXTO_COMECE_DEVAGAR[0]); assertEquals(r.motivos.length, 0)
  }
})

Deno.test('(a) sem lista (pads lidos pela IA): mesmo tratamento; em inglês, texto em inglês', () => {
  const f = fichaEstimada({ nome: 'Kojic Acid Turmeric Pad', textos: ['Ácido glicólico', 'Niacinamida', 'Ácido kójico', 'Ácido salicílico'] })
  const r = notaRegua(f, OLEOSA, {}, 'en')
  assertEquals(r.veredito, 'pode_usar'); assert(r.nota <= NOTA_MAXIMA_ATIVO_FORTE); assertEquals(r.orientacao?.texto, TEXTO_COMECE_DEVAGAR[1])
})

Deno.test('(a) não vale para: produto de enxágue, quem já usa sem reação, indicado pela dermato, produto sem ácido nem retinoide', () => {
  assertEquals(notaRegua(fichaDaLista(LIMPEZA_BHA, 'Gel de Limpeza BHA'), OLEOSA).orientacao ?? null, null)
  const us = notaRegua(fichaDaLista([...GLYCOLIC_7], 'Glycolic Acid 7% Toner'), OLEOSA, { usaSemReacao: true })
  assertEquals(us.orientacao ?? null, null); assert(us.nota >= 80)
  const dermato = notaRegua(fichaDaLista([...GLYCOLIC_7], 'Glycolic Acid 7% Toner'), OLEOSA, { indicadoDermato: true })
  assertEquals(dermato.orientacao ?? null, null); assert(dermato.nota >= 85)
  assertEquals(notaRegua(fichaDaLista(['Aqua', 'Niacinamide', 'Glycerin', 'Panthenol', 'Phenoxyethanol'], 'Sérum B5'), OLEOSA).orientacao ?? null, null)
})

Deno.test('(a) com ressalva (pele sensível): continua com ressalva, sem a orientação a mais', () => {
  const r = notaRegua(fichaDaLista([...GLYCOLIC_7], 'Glycolic Acid 7% Toner'), SENSIVEL)
  assertEquals(r.veredito, 'com_ressalva'); assertEquals(r.orientacao ?? null, null)
})

Deno.test('(b) scan contraindica ácido esfoliante + produto com AHA/BHA: com ressalva', () => {
  for (const c of ['acidos_esfoliantes_alta_concentracao', 'acidos_esfoliantes_sem_supervisao']) {
    const p = perfil({ tipo_pele: 'Mista', concerns: ['Cravos'] }, { contraindicacoes: [c] })
    const pad = notaRegua(fichaEstimada({ nome: 'Zero Pore Pad 2.0', textos: ['AHA', 'BHA', 'pantenol'] }), p)
    assertEquals(pad.veredito, 'com_ressalva'); assert(pad.motivos.some((m) => m.codigo === 'contraindicacao_scan'))
    const pr = notaRegua(fichaEstimada({ nome: 'Pore Refiner', textos: ['Ácido salicílico (BHA)', 'Ácido glicólico (AHA)'] }), p)
    assertEquals(pr.veredito, 'com_ressalva')
  }
})

Deno.test('(b) a contraindicação de ácido não pega produto sem AHA/BHA, nem esfoliante físico vira ácido', () => {
  const p = perfil({ tipo_pele: 'Mista', concerns: ['Manchas'] }, { contraindicacoes: ['acidos_esfoliantes_alta_concentracao', 'esfoliantes_fisicos'] })
  const r = notaRegua(fichaDaLista(['Aqua', 'Niacinamide', 'Glycerin', 'Tranexamic Acid', 'Phenoxyethanol'], 'Sérum TXA'), p)
  assertEquals(r.motivos.filter((m) => m.codigo === 'contraindicacao_scan').length, 0)
})

Deno.test('(c) óleo de flor de rosa em pele sensível: ressalva de óleo essencial (com lista e sem lista)', () => {
  const comLista = notaRegua(fichaDaLista(TXA, 'TXA Niacinamide 15 Serum'), SENSIVEL)
  assert(comLista.motivos.some((m) => m.codigo === 'sensibilidade_oleo')); assertEquals(comLista.veredito, 'com_ressalva')
  const semLista = notaRegua(fichaEstimada({ nome: 'TXA Niacinamide 15 Serum', textos: ['Niacinamida', 'Ácido tranexâmico', 'Óleo de flor de rosa'] }), SENSIVEL)
  assert(semLista.motivos.some((m) => m.codigo === 'sensibilidade_oleo'))
  assertEquals(notaRegua(fichaDaLista(TXA, 'TXA Niacinamide 15 Serum'), OLEOSA).veredito, 'pode_usar') // não sensível: nada muda
})

Deno.test('(c) afins contam; água e extrato de rosa e rosa mosqueta não', () => {
  for (const i of ['Citrus Aurantium Dulcis Peel Oil', 'Jasminum Officinale Oil', 'Rosa Centifolia Flower Oil', 'Chamomilla Recutita Flower Oil', 'Citrus Paradisi Peel Oil'])
    assert(fichaDaLista(['Aqua', 'Glycerin', i, 'Phenoxyethanol'], 'x').oleoEssencial, i)
  for (const i of ['Rosa Damascena Flower Water', 'Rosa Canina Fruit Oil', 'Rosa Rubiginosa Seed Oil', 'Rosa Damascena Flower Extract'])
    assert(!fichaDaLista(['Aqua', 'Glycerin', i, 'Phenoxyethanol'], 'x').oleoEssencial, i)
  assert(fichaEstimada({ nome: 'x', textos: ['Óleos essenciais cítricos e aromáticos'] }).oleoEssencial)
  assert(!fichaEstimada({ nome: 'x', textos: ['Óleo de rosa mosqueta'] }).oleoEssencial)
})

Deno.test('teto (a) é 90', () => { assertEquals(NOTA_MAXIMA_ATIVO_FORTE, 90) })

Deno.test('(c) óleo essencial em produto de ENXÁGUE, pele sensível: nota menor, veredito igual (pode usar)', () => {
  const inci = ['Aqua', 'Sodium Cocoyl Glutamate', 'Glycerin', 'Citrus Aurantium Dulcis Peel Oil', 'Panthenol', 'Phenoxyethanol']
  const sem = notaRegua(fichaDaLista(['Aqua', 'Sodium Cocoyl Glutamate', 'Glycerin', 'Panthenol', 'Phenoxyethanol'], 'Gel de Limpeza'), SENSIVEL)
  const com = notaRegua(fichaDaLista(inci, 'Gel de Limpeza'), SENSIVEL)
  assertEquals(sem.veredito, 'pode_usar'); assertEquals(com.veredito, 'pode_usar')
  assert(com.nota < sem.nota && com.nota >= 75, `${sem.nota} -> ${com.nota}`)
  assertEquals(com.motivos.filter((m) => m.codigo === 'sensibilidade_oleo').length, 0)
  // Fica na pele: continua virando ressalva.
  assertEquals(notaRegua(fichaDaLista(inci, 'Sérum Calmante'), SENSIVEL).veredito, 'com_ressalva')
})

Deno.test('(c) enxágue com outra ressalva: continua com ressalva, e o óleo ainda tira pontos', () => {
  const p = perfil({ tipo_pele: 'Mista', concerns: ['Cravos'], allergy_type: 'sensitive' }, { contraindicacoes: ['acidos_esfoliantes_alta_concentracao'] })
  const base = ['Aqua', 'Sodium Laureth Sulfate', 'Salicylic Acid', 'Glycerin', 'Phenoxyethanol']
  const a = notaRegua(fichaDaLista(base, 'Gel de Limpeza BHA'), p)
  const b = notaRegua(fichaDaLista([...base.slice(0, 4), 'Citrus Aurantium Dulcis Peel Oil', 'Phenoxyethanol'], 'Gel de Limpeza BHA'), p)
  assertEquals(a.veredito, 'com_ressalva'); assertEquals(b.veredito, 'com_ressalva'); assert(b.nota <= a.nota)
})

Deno.test('esfoliantes_fisicos do scan: reconhecido com sublinhado e sem acento; só pega produto abrasivo', () => {
  const p = perfil({ tipo_pele: 'Mista', concerns: ['Cravos'] }, { contraindicacoes: ['esfoliantes_fisicos'] })
  const scrub = notaRegua(fichaDaLista(['Aqua', 'Glycerin', 'Juglans Regia (Walnut) Shell Powder', 'Cocamidopropyl Betaine', 'Phenoxyethanol'], 'Esfoliante Facial'), p)
  assert(scrub.motivos.some((m) => m.codigo === 'contraindicacao_scan'))
  const gel = notaRegua(fichaDaLista(['Aqua', 'Glycerin', 'Niacinamide', 'Panthenol', 'Phenoxyethanol'], 'Gel Hidratante'), p)
  assertEquals(gel.motivos.length, 0)
  const pt = perfil({ tipo_pele: 'Mista' }, { contraindicacoes: ['Esfoliantes físicos'] })
  assert(notaRegua(fichaDaLista(['Aqua', 'Glycerin', 'Juglans Regia (Walnut) Shell Powder', 'Cocamidopropyl Betaine', 'Phenoxyethanol'], 'Esfoliante Facial'), pt).motivos.some((m) => m.codigo === 'contraindicacao_scan'))
})

Deno.test('abrasivo: casca de noz e caroço de damasco em pó contam; jojoba esters continua; sem abrasivo, nada', () => {
  for (const i of ['Juglans Regia (Walnut) Shell Powder', 'Prunus Armeniaca (Apricot) Seed Powder', 'Jojoba Esters', 'Pumice'])
    assert(fichaDaLista(['Aqua', 'Glycerin', i, 'Phenoxyethanol'], 'Esfoliante Facial').abrasivo, i) // 11/dez: só limpeza, esfoliante e máscara
  assert(!fichaDaLista(['Aqua', 'Glycerin', 'Silica', 'Phenoxyethanol'], 'Esfoliante Facial').abrasivo)
})
