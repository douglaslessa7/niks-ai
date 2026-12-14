// cd supabase/functions && deno test --no-lock --allow-env --allow-read _shared/motor/detectar_vitc_test.ts
// Vitamina C por ingrediente (10/dez/2026).
import { assertEquals } from 'jsr:@std/assert@1'
import { detectarAtivos } from './detectar.ts'
import { fichaDaLista, fichaEstimada } from './ficha.ts'

const vc = (...t: string[]) => detectarAtivos(...t).filter((a) => a.startsWith('vitc'))

Deno.test('ácido ascórbico + decyl glucoside / sodium phosphate / ascorbyl palmitate: pura', () => {
  assertEquals(vc('Aqua', 'Ascorbic Acid', 'Glycerin', 'Decyl Glucoside', 'Phenoxyethanol'), ['vitc_pura'])
  assertEquals(vc('Aqua', 'Ascorbic Acid', 'Sodium Phosphate'), ['vitc_pura'])
  assertEquals(vc('Aqua', 'L-Ascorbic Acid', 'Ascorbyl Palmitate', 'Tocopherol'), ['vitc_pura'])
  assertEquals(vc('Aqua, Ascorbic Acid, Glycerin, Decyl Glucoside'), ['vitc_pura']) // texto único com vírgulas
  assertEquals(vc('Ácido ascórbico'), ['vitc_pura']); assertEquals(vc('Ácido L-ascórbico 10%'), ['vitc_pura'])
})

Deno.test('só derivados: derivado (inclusive etil ascórbico, que tem "ascorbic acid" no nome)', () => {
  for (const d of ['Ascorbyl Glucoside', 'Sodium Ascorbyl Phosphate', 'Magnesium Ascorbyl Phosphate', 'Tetrahexyldecyl Ascorbate', '3-O-Ethyl Ascorbic Acid', 'Ethyl Ascorbic Acid', 'Ascorbyl Palmitate'])
    assertEquals(vc('Aqua', d, 'Glycerin'), ['vitc_derivado'], d)
})

Deno.test('"vitamina C estabilizada", "estável": derivado; "vitamina C" sem forma: pura', () => {
  assertEquals(vc('Vitamina C estabilizada'), ['vitc_derivado'])
  assertEquals(vc('Vitamina C estável'), ['vitc_derivado'])
  assertEquals(vc('Vitamina C'), ['vitc_pura'])
  assertEquals(vc('Vitamina C (forma e concentração não identificáveis na foto)'), ['vitc_pura'])
})

Deno.test('nome do produto diz só "Vitamin C" e o ingrediente é derivado: derivado', () => {
  assertEquals(fichaEstimada({ nome: 'Vitamin C Serum', textos: ['Ascorbyl Glucoside', 'Niacinamida'] }).ativos.filter((a) => a.startsWith('vitc')), ['vitc_derivado'])
  assertEquals(fichaEstimada({ nome: 'Sérum Antioxidante', textos: ['vitamina C', 'cafeína'] }).ativos.filter((a) => a.startsWith('vitc')), ['vitc_pura'])
})

Deno.test('lista: ácido ascórbico puro com glucoside de tensoativo é pura; sem vitamina C, nada', () => {
  const f = fichaDaLista(['Aqua', 'Ascorbic Acid', 'Glycerin', 'Coco-Glucoside', 'Ferulic Acid', 'Phenoxyethanol'], 'Sérum C')
  assertEquals(f.ativos.filter((a) => a.startsWith('vitc')), ['vitc_pura'])
  assertEquals(fichaDaLista(['Aqua', 'Glycerin', 'Decyl Glucoside', 'Sodium Phosphate', 'Phenoxyethanol'], 'Gel').ativos.filter((a) => a.startsWith('vitc')), [])
})
