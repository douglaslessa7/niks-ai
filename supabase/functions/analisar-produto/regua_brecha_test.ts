// cd supabase/functions && deno test --no-lock --allow-env --allow-read analisar-produto/regua_brecha_test.ts
// Brecha de 10/dez/2026: a foto não confirmou o produto, mas a lista da tabela tem ativo de risco.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { aplicarRegua, notaDoScan } from './regua.ts'
import { AVISO_GESTACAO_SEM_RESPOSTA } from '../_shared/motor/regua.ts'

const ctx = (profile: any, full_result: any = {}) => ({ profile, lastScan: { full_result }, protocol: null, memories: [] }) as any
const ia = (ativos: string[]) => ({
  status: 'ok', veredito: 'pode_usar', compatibilidade: 94, ressalvas: [], resumo: 'Combina com você.', explicacao: 'x',
  avisos: [], resultado_esperado_para_voce: 'y', produto: { nome: 'Mela B3 Sérum', categoria: 'sérum', ativos_detectados: ativos },
  decisao_rotina: { tipo: 'adicionar', passo: 'Sérum', periodo: 'pm', justificativa: 'z' },
})
// Lista pública do produto (retinyl palmitate perto do fim, LHA no meio).
const MELA = { nome: 'Mela B3 Serum', inci: ['Aqua/Water/Eau', 'Dimethicone', 'Niacinamide', 'Glycerin', 'Propylene Glycol', 'Polysilicone-11', 'Silica',
  'Cystoseira Tamariscifolia Extract', '2-Mercaptonicotinoyl Glycine', 'Sodium Hyaluronate', 'Carnosine', 'Capryloyl Salicylic Acid', 'Caprylyl Glycol',
  'Citric Acid', 'Xanthan Gum', 'Retinyl Palmitate', 'Tocopherol', 'Phenoxyethanol', 'Parfum'] }
const NIAC = { nome: 'Sérum Niacinamida', inci: ['Aqua', 'Niacinamide', 'Glycerin', 'Panthenol', 'Sodium Hyaluronate', 'Phenoxyethanol'] }

Deno.test('tentante + foto não confirmou + lista com retinoide: com ressalva, aviso de gestação, nota estimada', () => {
  const r = notaDoScan(ia(['Melasyl', 'niacinamida']), ctx({ pregnancy_status: 'trying', concerns: ['Manchas'] }), null, {}, 'pt', MELA)
  const { result, mudancas } = aplicarRegua(ia(['Melasyl', 'niacinamida']), r)
  assertEquals(result.veredito, 'com_ressalva'); assert(result.compatibilidade <= 70)
  assert(result.avisos.includes(AVISO_GESTACAO_SEM_RESPOSTA)); assertEquals(result.nota_estimada, true)
  assertEquals(result.regua.lista_nao_confirmada, 'gravidez'); assertEquals(result.regua.bloqueio, null)
  assert(mudancas.some((m) => m === 'regua:veredito:pode_usar->com_ressalva'))
})

Deno.test('gestante e lactante: mesmo resultado; benefício igual ao da nota estimada', () => {
  for (const st of ['pregnant', 'breastfeeding']) {
    const sem = notaDoScan(ia(['Melasyl', 'niacinamida']), ctx({ pregnancy_status: st, concerns: ['Manchas'] }), null, {})
    const com = notaDoScan(ia(['Melasyl', 'niacinamida']), ctx({ pregnancy_status: st, concerns: ['Manchas'] }), null, {}, 'pt', MELA)
    assertEquals(com.veredito, 'com_ressalva'); assertEquals(com.beneficio, sem.beneficio); assertEquals(com.estimada, true)
  }
})

Deno.test('em inglês: aviso em inglês', () => {
  const r = notaDoScan(ia(['niacinamide']), ctx({ pregnancy_status: 'pregnant' }), null, {}, 'en', MELA)
  assertEquals(r.veredito, 'com_ressalva'); assert(r.motivos.some((m) => /pregnant/.test(m.texto)))
})

Deno.test('isotretinoína + foto não confirmou + lista com retinoide: evitaria com texto de isotretinoína', () => {
  const r = notaDoScan(ia(['niacinamida']), ctx({ pregnancy_status: 'no', isotretinoina: true, concerns: ['Manchas'] }), null, {}, 'pt', MELA)
  const { result } = aplicarRegua(ia(['niacinamida']), r)
  assertEquals(result.veredito, 'evitaria'); assertEquals(result.regua.lista_nao_confirmada, 'isotretinoina')
  assert(/isotretino/i.test(result.resumo))
})

Deno.test('não gestante, sem isotretinoína: lista não confirmada não muda nada', () => {
  const a = notaDoScan(ia(['Melasyl', 'niacinamida']), ctx({ pregnancy_status: 'no', concerns: ['Manchas'] }), null, {})
  const b = notaDoScan(ia(['Melasyl', 'niacinamida']), ctx({ pregnancy_status: 'no', concerns: ['Manchas'] }), null, {}, 'pt', MELA)
  assertEquals(b, a)
})

Deno.test('lista sem ativo de risco: gestante segue como hoje', () => {
  const a = notaDoScan(ia(['niacinamida']), ctx({ pregnancy_status: 'pregnant' }), null, {})
  const b = notaDoScan(ia(['niacinamida']), ctx({ pregnancy_status: 'pregnant' }), null, {}, 'pt', NIAC)
  assertEquals(b, a)
})

Deno.test('foto confirmou (lista passada como confirmada): bloqueio normal, evitaria', () => {
  const r = notaDoScan(ia(['niacinamida']), ctx({ pregnancy_status: 'trying' }), MELA, {}, 'pt', null)
  assertEquals(r.veredito, 'evitaria'); assertEquals(r.listaNaoConfirmada, undefined)
})

Deno.test('lista curta (< 5 itens) não conta', () => {
  const curta = { nome: 'x', inci: ['Aqua', 'Retinol'] }
  const a = notaDoScan(ia(['niacinamida']), ctx({ pregnancy_status: 'pregnant' }), null, {})
  assertEquals(notaDoScan(ia(['niacinamida']), ctx({ pregnancy_status: 'pregnant' }), null, {}, 'pt', curta), a)
})
