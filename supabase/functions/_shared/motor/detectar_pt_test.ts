// Lista de ingredientes em português (site oficial brasileiro, 09/dez/2026): o detector e a ficha
// do lote têm de dar o MESMO resultado para a mesma lista em inglês e em português.
import { assertEquals } from 'jsr:@std/assert@1'
import { detectarAtivos } from './detectar.ts'
import { montarFicha } from './casa.ts'

const ord = (x: string[]) => [...x].sort()
const mesmo = (en: string, pt: string) => assertEquals(ord(detectarAtivos(pt)), ord(detectarAtivos(en)), `EN "${en}" × PT "${pt}"`)

// [inglês, português] — um ingrediente por par.
const PARES: [string, string][] = [
  ['Salicylic Acid', 'Ácido Salicílico'],
  ['Betaine Salicylate', 'Salicilato de Betaína'],
  ['Glycolic Acid', 'Ácido Glicólico'],
  ['Lactic Acid', 'Ácido Lático'],
  ['Lactic Acid', 'Ácido Láctico'],
  ['Mandelic Acid', 'Ácido Mandélico'],
  ['Azelaic Acid', 'Ácido Azelaico'],
  ['Gluconolactone', 'Gluconolactona'],
  ['Lactobionic Acid', 'Ácido Lactobiônico'],
  ['Retinol', 'Retinol'],
  ['Retinal', 'Retinal'],
  ['Retinaldehyde', 'Retinaldeído'],
  ['Retinyl Palmitate', 'Palmitato de Retinila'],
  ['Hydroxypinacolone Retinoate', 'Retinoato de Hidroxipinacolona'],
  ['Tretinoin', 'Tretinoína'],
  ['Adapalene', 'Adapaleno'],
  ['Benzoyl Peroxide', 'Peróxido de Benzoíla'],
  ['Niacinamide', 'Niacinamida'],
  ['Niacinamide', 'Nicotinamida'],
  ['Tranexamic Acid', 'Ácido Tranexâmico'],
  ['Alpha-Arbutin', 'Alfa-Arbutina'],
  ['Palmitoyl Tripeptide-1', 'Palmitoil Tripeptídeo-1'],
  ['Ceramide NP', 'Ceramida NP'],
  ['Sodium Hyaluronate', 'Hialuronato de Sódio'],
  ['Caffeine', 'Cafeína'],
  ['Ascorbic Acid', 'Ácido Ascórbico'],
  ['Ascorbyl Glucoside', 'Glicosídeo de Ascorbila'],
  ['Ascorbyl Glucoside', 'Ascorbil Glicosídeo'],
  ['Magnesium Ascorbyl Phosphate', 'Ascorbil Fosfato de Magnésio'],
  ['Sodium Ascorbyl Phosphate', 'Fosfato de Ascorbila e Sódio'],
  ['Tetrahexyldecyl Ascorbate', 'Ascorbato de Tetra-hexildecila'],
  ['3-O-Ethyl Ascorbic Acid', '3-O-Etil Ácido Ascórbico'],
  ['Ethyl Ascorbic Acid', 'Ácido Etil Ascórbico'],
  // Filtros solares com "salicilato": não são ácido salicílico, em nenhuma das grafias.
  ['Ethylhexyl Salicylate', 'Salicilato de Etil-hexila'],
  ['Ethylhexyl Salicylate', 'Salicilato de Etilexila'],
  ['Ethylhexyl Salicylate', 'Salicilato de Octila'],
  ['Ethylhexyl Salicylate', 'Etilhexil Salicilato'],
  ['Ethylhexyl Salicylate', 'Octissalato'],
  ['Homosalate', 'Homossalato'],
  ['Homosalate', 'Salicilato de Homomentila'],
  // Nada a detectar.
  ['Glycerin', 'Glicerina'],
  ['Citric Acid', 'Ácido Cítrico'],
  ['Hyaluronic Acid', 'Ácido Hialurônico'],
]

Deno.test('cada ingrediente: os mesmos ativos em inglês e em português', () => {
  for (const [en, pt] of PARES) mesmo(en, pt)
})

Deno.test('filtro solar em português não vira ácido salicílico; BHA de verdade sim', () => {
  for (const pt of ['Salicilato de Etil-hexila', 'Salicilato de Etilexila', 'Etilhexil Salicilato', 'Octissalato', 'Homossalato', 'Salicilato de Homomentila']) {
    assertEquals(detectarAtivos(pt).includes('salicilico'), false, pt)
  }
  assertEquals(detectarAtivos('Ácido Salicílico').includes('salicilico'), true)
  assertEquals(detectarAtivos('Salicilato de Betaína').includes('salicilico'), true)
})

Deno.test('vitamina C derivada em português não vira vitamina C pura', () => {
  for (const pt of ['Glicosídeo de Ascorbila', 'Ascorbato de Tetra-hexildecila', '3-O-Etil Ácido Ascórbico', 'Ascorbil Fosfato de Magnésio']) {
    assertEquals(detectarAtivos(pt), ['vitc_derivado'], pt)
  }
})

// Listas inteiras: as mesmas listas em inglês e em português (as três primeiras são as reais do
// piloto de 09/dez/2026, site oficial brasileiro × base de INCI).
const LISTAS: { nome: string; en: string[]; pt: string[] }[] = [
  {
    nome: 'Creme Hidratante',
    en: ['Water', 'Glycerin', 'Petrolatum', 'Dicaprylyl Ether', 'Dimethicone', 'Glyceryl Stearate', 'Cetyl Alcohol', 'Helianthus Annuus Seed Oil', 'PEG-30 Stearate', 'Tocopheryl Acetate', 'Phenoxyethanol', 'Benzyl Alcohol', 'Disodium EDTA'],
    pt: ['Água', 'Glicerol', 'Petrolato Amarelo', 'Éter Dicaprílico', 'Dimeticona', 'Monoestearato de Glicerila', 'Álcool Cetílico', 'Óleo da Semente de Girassol', 'Estearato de PEG-30', 'Acetato de Tocoferila', 'Fenoxietanol', 'Álcool Benzílico', 'EDTA Dissódico'],
  },
  {
    nome: 'Hidratante Creme Nutritivo',
    en: ['Aqua', 'Glycerin', 'Caprylic/Capric Triglyceride', 'Butyrospermum Parkii Butter', 'Niacinamide', 'Cetearyl Alcohol', 'Panthenol', 'Isohexadecane', 'Silica', 'Sodium Benzoate', 'Parfum (Fragrance)'],
    pt: ['Água', 'Glicerol', 'Triglicerídeo Caprílico/Cáprico', 'Manteiga De Butyrospermum Parkii', 'Nicotinamida', 'Álcool Cetoestearílico', 'Pantenol', 'Isoexadecano', 'Dióxido De Silício', 'Benzoato de Sódio', 'Fragrância (Perfume)'],
  },
  {
    nome: 'Protetor Solar Facial FPS 70',
    en: ['Water', 'Homosalate', 'Ethylhexyl Salicylate', 'Phenylbenzimidazole Sulfonic Acid', 'Octocrylene', 'Butyl Methoxydibenzoylmethane', 'Niacinamide', 'Alcohol Denat.', 'Ethylhexylglycerin', 'Parfum'],
    pt: ['Água', 'Homossalato', 'Octissalato', 'Ensulizol', 'Octocrileno', 'Avobenzona', 'Nicotinamida', 'Álcool Desnaturado', 'Etilexilglicerina', 'Fragrância'],
  },
  {
    nome: 'Sérum Renovador',
    en: ['Aqua', 'Glycolic Acid', 'Lactic Acid', 'Ascorbyl Glucoside', 'Retinol', 'Salicylic Acid', 'Potassium Sorbate', 'Mandelic Acid', 'Ethanol'],
    pt: ['Água', 'Ácido Glicólico', 'Ácido Lático', 'Glicosídeo de Ascorbila', 'Retinol', 'Ácido Salicílico', 'Sorbato de Potássio', 'Ácido Mandélico', 'Etanol'],
  },
]

Deno.test('lista inteira: mesma ficha (ativos, salicílico real, fragrância, álcool) em inglês e em português', () => {
  for (const l of LISTAS) {
    const f = (inci: string[]) => {
      const x = montarFicha({ indice: 1, nome: l.nome, marca: 'Marca', inci })
      return { seguranca: ord(x.seguranca), papel: ord(x.papel), fragrancia: x.fragrancia, alcool: x.alcool, salicilicoFraco: x.salicilicoFraco }
    }
    assertEquals(f(l.pt), f(l.en), l.nome)
  }
})

Deno.test('fragrância e álcool reconhecidos nas duas línguas', () => {
  const f = (inci: string[]) => montarFicha({ indice: 1, nome: 'Tônico', marca: 'Marca', inci })
  for (const frag of ['Parfum', 'Fragrance', 'Parfum (Fragrance)', 'Perfume', 'Fragrância', 'Fragrância (Perfume)', 'Aroma']) {
    assertEquals(f(['Aqua', 'Glycerin', frag]).fragrancia, true, frag)
  }
  for (const alc of ['Alcohol Denat.', 'Alcohol', 'Ethanol', 'Álcool Desnaturado', 'Álcool Etílico', 'Álcool', 'Etanol']) {
    assertEquals(f(['Aqua', alc, 'Glycerin']).alcool, true, alc)
  }
  // Álcoois graxos não são álcool secante.
  for (const graxo of ['Cetyl Alcohol', 'Álcool Cetílico', 'Álcool Cetoestearílico', 'Benzyl Alcohol', 'Álcool Benzílico']) {
    assertEquals(f(['Aqua', graxo, 'Glycerin']).alcool, false, graxo)
  }
})
