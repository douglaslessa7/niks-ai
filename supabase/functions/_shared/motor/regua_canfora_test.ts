// cd supabase/functions && deno test --no-lock --allow-env --allow-read _shared/motor/regua_canfora_test.ts
// Cânfora (decisão de 11/dez/2026): pele sensível e gestante/tentante → "com ressalva", nunca "evitaria".
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { notaRegua } from './regua.ts'
import { fichaDaLista, fichaEstimada } from './ficha.ts'

const perfil = (onb: any) => ({ onboarding: { tipo_pele: 'Seca', concerns: ['Ressecamento'], ...onb }, scan: {}, memorias: [] })
const NORMAL = perfil({ pregnancy_status: 'no' })
const SENSIVEL = perfil({ pregnancy_status: 'no', allergy_type: 'sensitive' })
const GRAVIDA = perfil({ pregnancy_status: 'pregnant' })
const TENTANTE = perfil({ pregnancy_status: 'trying' })
const LACTANTE = perfil({ pregnancy_status: 'breastfeeding' })
const POMADA = ['Zinc Oxide', 'Petrolatum', 'Lanolin', 'Camphor', 'Benzalkonium Chloride']
const codigos = (r: any) => r.motivos.map((m: any) => m.codigo)

Deno.test('lista com Camphor: sensível e gestante/tentante → com ressalva com o motivo; sem perfil de risco não muda', () => {
  const f = fichaDaLista(POMADA, 'Pomada X')
  assert(f.canfora)
  assertEquals(notaRegua(f, NORMAL).veredito, 'pode_usar')
  for (const [p, cod] of [[SENSIVEL, 'sensibilidade_canfora'], [GRAVIDA, 'gestacao_canfora'], [TENTANTE, 'gestacao_canfora']] as const) {
    const r = notaRegua(f, p)
    assertEquals(r.veredito, 'com_ressalva'); assert(codigos(r).includes(cod), codigos(r).join())
    assert(r.motivos.find((m) => m.codigo === cod)!.texto.includes('cânfora'))
  }
  assertEquals(notaRegua(f, LACTANTE).veredito, 'pode_usar') // pedido foi gestante/tentante
})

Deno.test('sem lista: "cânfora" lido pela IA ou no nome; em inglês, texto em inglês', () => {
  const f = fichaEstimada({ nome: 'Pomada Minancora', textos: ['cloreto de benzalcônio', 'óxido de zinco', 'cânfora'] })
  assert(f.canfora)
  const r = notaRegua(f, perfil({ pregnancy_status: 'trying', allergy_type: 'sensitive' }), {}, 'en')
  assertEquals(r.veredito, 'com_ressalva')
  assertEquals(codigos(r).filter((c: string) => c.endsWith('canfora')).sort(), ['gestacao_canfora', 'sensibilidade_canfora'])
  assert(r.motivos.every((m) => !m.texto.includes('cânfora')))
  assert(fichaEstimada({ nome: 'Gel Camphor Cooling', textos: [] }).canfora)
})

Deno.test('não é cânfora: filtros solares e sais com "camphor" no nome', () => {
  for (const i of ['Benzylidene Camphor Sulfonic Acid', 'Terephthalylidene Dicamphor Sulfonic Acid', '4-Methylbenzylidene Camphor', 'Camphor Benzalkonium Methosulfate']) {
    assert(!fichaDaLista(['Aqua', 'Glycerin', i, 'Phenoxyethanol'], 'Protetor').canfora, i)
  }
  assert(fichaDaLista(['Aqua', 'Cinnamomum Camphora (Camphor) Bark Oil', 'Phenoxyethanol'], 'Gel').canfora)
  assert(fichaDaLista(['Aqua', 'dl-Camphor', 'Phenoxyethanol'], 'Gel').canfora)
})

Deno.test('enxágue com cânfora (sensível ou tentante): só tira pontos, continua "pode usar"; nunca evitaria', () => {
  const lista = ['Aqua', 'Sodium Laureth Sulfate', 'Camphor', 'Phenoxyethanol']
  const sem = notaRegua(fichaDaLista(lista.filter((i) => i !== 'Camphor'), 'Sabonete Facial'), NORMAL)
  for (const p of [SENSIVEL, TENTANTE]) {
    const r = notaRegua(fichaDaLista(lista, 'Sabonete Facial'), p)
    assertEquals(r.veredito, 'pode_usar'); assertEquals(r.motivos.length, 0); assert(r.nota < sem.nota, `${r.nota} ${sem.nota}`)
  }
  const g = notaRegua(fichaDaLista(POMADA, 'Pomada X'), perfil({ pregnancy_status: 'pregnant', allergy_type: 'sensitive' }))
  assertEquals(g.veredito, 'com_ressalva'); assert(g.nota >= 40)
})
