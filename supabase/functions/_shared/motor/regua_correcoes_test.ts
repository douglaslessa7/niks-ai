// cd supabase/functions && deno test --no-lock --allow-env --allow-read _shared/motor/regua_correcoes_test.ts
// Correções de 11/dez/2026 (régua 4): abrasivo, ácido e vitamina C pura só antes da linha de ~1%, salicilato de betaína fraco.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { notaRegua, NOTA_MAXIMA_ATIVO_FORTE } from './regua.ts'
import { fichaDaLista, fichaEstimada } from './ficha.ts'

const perfil = (onb: any, scan: any = {}) => ({ onboarding: { pregnancy_status: 'no', tipo_pele: 'Normal', concerns: ['Cravos', 'Poros dilatados'], ...onb }, scan, memorias: [] })
const NORMAL = perfil({})
const codigos = (r: any) => r.motivos.map((m: any) => m.codigo)

Deno.test('abrasivo: perlita de protetor e jojoba esters de sérum não contam; casca de noz em esfoliante conta', () => {
  assert(!fichaDaLista(['Aqua', 'Homosalate', 'Perlite', 'Silica', 'Phenoxyethanol'], 'Protetor Solar FPS 60').abrasivo)
  assert(!fichaDaLista(['Aqua', 'Glycerin', 'Hydrolyzed Jojoba Esters', 'Niacinamide', 'Phenoxyethanol'], 'Glow Serum').abrasivo)
  assert(!fichaDaLista(['Aqua', 'Glycerin', 'Jojoba Esters', 'Phenoxyethanol'], 'Capsule Serum').abrasivo)
  assert(fichaDaLista(['Aqua', 'Juglans Regia (Walnut) Shell Powder', 'Glycerin', 'Phenoxyethanol'], 'Esfoliante Facial').abrasivo)
  assert(fichaDaLista(['Aqua', 'Sodium Laureth Sulfate', 'Jojoba Esters', 'Phenoxyethanol'], 'Sabonete Esfoliante').abrasivo)
  const r = notaRegua(fichaDaLista(['Aqua', 'Homosalate', 'Perlite', 'Silica', 'Phenoxyethanol'], 'Protetor Solar FPS 60'), perfil({}, { contraindicacoes: ['esfoliantes_fisicos'] }))
  assert(!codigos(r).includes('contraindicacao_scan'))
})

Deno.test('ácido depois da linha de ~1%: sem "comece devagar" e sem a contraindicação de ácido; antes dela, continua', () => {
  const b5 = fichaDaLista(['Aqua', 'Panthenol', 'Niacinamide', 'Glycerin', 'Phenoxyethanol', 'Mandelic Acid'], 'B5 Cream')
  assert(b5.ativos.includes('aha')); assert(!b5.ativosAltos.includes('aha'))
  assertEquals(notaRegua(b5, NORMAL).orientacao ?? null, null)
  assert(!codigos(notaRegua(b5, perfil({}, { contraindicacoes: ['acidos_esfoliantes_alta_concentracao'] }))).includes('contraindicacao_scan'))
  const toner = fichaDaLista(['Aqua', 'Glycolic Acid', 'Glycerin', 'Phenoxyethanol'], 'Glycolic Toner')
  assert(notaRegua(toner, NORMAL).orientacao); assert(codigos(notaRegua(toner, perfil({}, { contraindicacoes: ['acidos_esfoliantes_alta_concentracao'] }))).includes('contraindicacao_scan'))
})

Deno.test('retinoide depois da linha continua com "comece devagar"', () => {
  const r = notaRegua(fichaDaLista(['Aqua', 'Glycerin', 'Squalane', 'Phenoxyethanol', 'Retinal'], 'Retinal Shot'), NORMAL)
  assert(r.orientacao); assert(r.nota <= NOTA_MAXIMA_ATIVO_FORTE)
})

Deno.test('ácido ascórbico de traço: sem fototipo e sem bloqueio de isotretinoína; antes da linha, vale', () => {
  const traco = fichaDaLista(['Aqua', 'Betula Alba Juice', 'Glycerin', 'Phenoxyethanol', 'Ascorbic Acid'], 'Birch Cream')
  const iv = perfil({}, { skin_phototype: 'V' })
  assert(!codigos(notaRegua(traco, iv)).includes('fototipo'))
  assertEquals(notaRegua(traco, perfil({ isotretinoina: true })).bloqueio, null)
  const serum = fichaDaLista(['Aqua', 'Ascorbic Acid', 'Glycerin', 'Phenoxyethanol'], 'Vitamin C 23 Serum')
  assert(codigos(notaRegua(serum, iv)).includes('fototipo'))
  assertEquals(notaRegua(serum, perfil({ isotretinoina: true })).veredito, 'evitaria')
})

Deno.test('salicilato de betaína: benefício sim, "comece devagar" e contraindicação de ácido não', () => {
  const f = fichaDaLista(['Aqua', 'Niacinamide', 'Betaine Salicylate', 'Glycerin', 'Phenoxyethanol'], 'Niacinamide Serum')
  assert(f.ativosAltos.includes('salicilico')); assert(f.salicilicoFraco)
  const r = notaRegua(f, NORMAL)
  assertEquals(r.orientacao ?? null, null); assert(r.trata.includes('Cravos'))
  assert(!codigos(notaRegua(f, perfil({}, { contraindicacoes: ['acidos_esfoliantes_alta_concentracao'] }))).includes('contraindicacao_scan'))
  const junto = fichaDaLista(['Aqua', 'Salicylic Acid', 'Betaine Salicylate', 'Phenoxyethanol'], 'BHA Liquid')
  assert(!junto.salicilicoFraco); assert(notaRegua(junto, NORMAL).orientacao)
  assert(fichaEstimada({ nome: 'Pad', codigos: ['betaine_salicylate', 'niacinamida'] }).salicilicoFraco)
  assert(!fichaEstimada({ nome: 'Pad', codigos: ['betaine_salicylate', 'acido_salicilico'] }).salicilicoFraco)
})

Deno.test('notaParaOrdem: sem o teto de 90; igual à nota quando não há teto', () => {
  const r = notaRegua(fichaDaLista(['Aqua', 'Salicylic Acid', 'Niacinamide', 'Phenoxyethanol'], 'BHA Liquid'), NORMAL)
  assertEquals(r.nota, Math.min(r.notaParaOrdem!, NOTA_MAXIMA_ATIVO_FORTE)); assert(r.notaParaOrdem! >= r.nota)
  const b = notaRegua(fichaDaLista(['Aqua', 'Niacinamide', 'Glycerin', 'Phenoxyethanol'], 'Niacinamide Serum'), NORMAL)
  assertEquals(b.notaParaOrdem, b.nota)
})

Deno.test('ácido ou vitamina C pura de traço não contam como ativo forte para pele sensível nem para barreira', () => {
  const sens = perfil({ allergy_type: 'sensitive' })
  const traco = fichaDaLista(['Aqua', 'Betula Alba Juice', 'Glycerin', 'Phenoxyethanol', 'Ascorbic Acid'], 'Birch Cream')
  assert(!codigos(notaRegua(traco, sens)).includes('sensibilidade'))
  assert(!codigos(notaRegua(traco, perfil({}, { barrier_status: 'levemente_comprometida' }))).includes('barreira_leve'))
  const ret = fichaDaLista(['Aqua', 'Glycerin', 'Squalane', 'Phenoxyethanol', 'Retinol'], 'Retinol Cream')
  assert(codigos(notaRegua(ret, sens)).includes('sensibilidade'))
})

Deno.test('Ascorbic Acid Polypeptide é derivado; gestação continua olhando a lista inteira', () => {
  const f = fichaDaLista(['Aqua', 'Niacinamide', 'Glycerin', 'Phenoxyethanol', 'Ascorbic Acid Polypeptide'], 'Brightening Cream')
  assert(!f.ativos.includes('vitc_pura')); assert(f.ativos.includes('vitc_derivado'))
  const sal = fichaDaLista(['Aqua', 'Glycerin', 'Niacinamide', 'Phenoxyethanol', 'Salicylic Acid'], 'Toner')
  assertEquals(notaRegua(sal, perfil({ pregnancy_status: 'pregnant' })).veredito, 'evitaria')
})

Deno.test('linha antes do 3º item (lista fora de ordem): tudo conta como acima da linha', () => {
  const mix = fichaDaLista(['Aqua', 'Xanthan Gum', 'Propanediol', 'Niacinamide', 'Tranexamic Acid', 'Salicylic Acid', 'Benzyl Alcohol'], 'Sérum MIX-01')
  assert(mix.ativosAltos.includes('salicilico'))
  assert(codigos(notaRegua(mix, perfil({ allergy_type: 'sensitive' }))).includes('sensibilidade'))
  const am = fichaDaLista(['Water', 'Disodium EDTA', 'Xanthan Gum', 'Propanediol', 'Mandelic Acid', 'Alpha-Arbutin', 'Benzyl Alcohol'], 'Sérum AM-10')
  assert(am.ativosAltos.includes('aha'))
})

Deno.test('"vitamina C + peptídeos" no nome continua pura; só "ascorbic acid polypeptide" é derivado', () => {
  assert(fichaEstimada({ nome: 'Gel-Creme Retinol 0,3% + nano vitamina C + peptídeos', textos: [] }).ativos.includes('vitc_pura'))
})

Deno.test('travas de segurança: isotretinoína continua barrando salicílico depois da linha', () => {
  const f = fichaDaLista(['Aqua', 'Glycerin', 'Niacinamide', 'Phenoxyethanol', 'Salicylic Acid'], 'Toner')
  assertEquals(notaRegua(f, perfil({ isotretinoina: true })).veredito, 'evitaria')
})
