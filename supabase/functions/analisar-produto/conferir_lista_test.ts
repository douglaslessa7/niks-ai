// Lista inteira (09/dez/2026): gestação, isotretinoína e reação olham a lista conferida.
// A comparação com a v58 (sem lista = igual) fica no backup da publicação da v59.
import { assertEquals } from 'jsr:@std/assert@1'
import { conferirResultado as novo } from './conferir.ts'
const perfil = (p: any, scan: any = {}) => ({ profile: { allergy_type: 'none', pregnancy_status: 'no', ...p }, lastScan: { full_result: { barrier_status: 'integra', rosacea: { present: false }, ...scan } }, protocol: { rotina_am: [], rotina_pm: [] }, memories: [] }) as any
const ia = (ativos: string[], o: any = {}) => ({ status: 'ok', confianca: 'media', produto: { nome: 'Sérum X', marca: 'M', ativos_detectados: ativos }, veredito: 'pode_usar', compatibilidade: 90, ressalvas: [], resumo: 'ok', explicacao: 'ok', avisos: [], decisao_rotina: { tipo: 'manter_rotina' }, ...o })
// Listas reais (Principia Sérum MIX-01 e The Ordinary Caffeine Solution), da tabela de ingredientes.
const MIX01 = ['Aqua', 'Niacinamide', 'Glycerin', 'Tranexamic Acid', 'Propanediol', 'Sodium Hyaluronate', 'Pentylene Glycol', 'Phenoxyethanol', 'Zinc PCA', 'Xanthan Gum', 'Salicylic Acid', 'Ethylhexylglycerin', 'Disodium EDTA', 'Sodium Hydroxide', 'Citric Acid']
const CAFEINA = ['Aqua (Water)', 'Caffeine', 'Propanediol', 'Glycerin', 'Hyaluronic Acid', 'Urea', 'Hydroxyethylcellulose', 'Xanthan Gum', 'Lactic Acid', 'Citric Acid', 'Benzyl Alcohol']
const RETINOL = ['Aqua', 'Squalane', 'Glycerin', 'Retinol', 'Phenoxyethanol']
const GLICOLICO = ['Aqua', 'Glycolic Acid', 'Sodium Hydroxide', 'Glycerin', 'Phenoxyethanol']

Deno.test('gestante + salicílico só na lista → evitaria', () => {
  const r = novo(ia(['Niacinamida', 'Ácido Tranexâmico']), perfil({ pregnancy_status: 'pregnant' }), 'pt', MIX01)
  assertEquals([r.result.veredito, r.result.compatibilidade <= 35], ['evitaria', true])
  assertEquals(r.mudancas.some((m) => m.startsWith('lista:gravidez:salicilico')), true)
})
Deno.test('tentante e amamentando também', () => {
  for (const s of ['trying', 'breastfeeding']) assertEquals(novo(ia(['Niacinamida']), perfil({ pregnancy_status: s }), 'pt', MIX01).result.veredito, 'evitaria')
})
Deno.test('isotretinoína + retinol só na lista → evitaria', () => {
  assertEquals(novo(ia([]), perfil({ isotretinoina: true }), 'pt', RETINOL).result.veredito, 'evitaria')
})
Deno.test('isotretinoína + ácido lático de ajuste de pH → não bloqueia', () => {
  const r = novo(ia(['Cafeína']), perfil({ isotretinoina: true }), 'pt', CAFEINA)
  assertEquals(r.result.veredito, 'pode_usar')
})
Deno.test('reação a glicólico + glicólico só na lista → evitaria', () => {
  assertEquals(novo(ia([]), perfil({ allergy_type: 'reaction', allergy_description: 'ácido glicólico' }), 'pt', GLICOLICO).result.veredito, 'evitaria')
})
Deno.test('reação a glicólico + lático de pH → não bloqueia', () => {
  assertEquals(novo(ia(['Cafeína']), perfil({ allergy_type: 'reaction', allergy_description: 'ácido glicólico' }), 'pt', CAFEINA).result.veredito, 'pode_usar')
})
Deno.test('barreira comprometida + ativo só da lista → não muda (fica com a IA)', () => {
  const r = novo(ia(['Niacinamida']), perfil({}, { barrier_status: 'comprometida' }), 'pt', MIX01)
  assertEquals(r.result.veredito, 'pode_usar')
})
