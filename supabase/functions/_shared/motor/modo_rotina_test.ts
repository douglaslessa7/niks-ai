// Modo de montar a rotina (`users.modo_rotina`, 14/dez/2026): casa / misto / zero / null.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { decidirCasa, montarFicha, TEXTO_MODO_ZERO, TEXTO_NOTA_BAIXA, type ContextoCasa, type EntradaFicha, type ModoRotina, type PassoLote } from './casa.ts'
import type { Passo } from './conferencia.ts'
import type { PerfilMotor, Plano } from './plano.ts'
import type { FiltrosPele, ProdutoCatalogo } from './produtos.ts'
import type { AtivoId } from './ativos.ts'
import { resultadoDoLote } from './lote.ts'
import { motivoEn } from '../../montar-rotina-com-produtos/en.ts'

let n = 0
const prod = (categoria: string, ativos: string[], extra: Partial<ProdutoCatalogo> = {}): ProdutoCatalogo => ({
  id: `c${++n}`, marca: 'Catálogo', nome: `Produto ${n}`, categoria, ativos_principais: ativos, tipos_pele: null,
  concerns: [], alergenos: [], intensidade: null, indicado_pele_sensivel: false, seguro_gestante: true, faixa_preco: 1, ...extra,
})
const catalogo = [
  prod('limpeza', ['ceramidas']), prod('hidratante', ['ceramidas']), prod('protetor_solar', ['filtros_uv']),
  prod('serum', ['acido_salicilico'], { nome: 'Sérum Salicílico' }), prod('serum', ['acido_azelaico'], { nome: 'Azelaico 10' }),
]
const p = (name: string, ingredient = name): Passo => ({ name, ingredient, dias: null })
const rotina = (pm: { nome: string; ativo: AtivoId }[] = [{ nome: 'Sérum de Ácido Salicílico', ativo: 'salicilico' }]): PassoLote[] => [
  { passo: p('Gel de Limpeza Suave'), periodo: 'am', ativo: null },
  { passo: p('Hidratante'), periodo: 'am', ativo: null },
  { passo: p('Protetor Solar', 'Protetor Solar FPS 50'), periodo: 'am', ativo: null },
  { passo: p('Gel de Limpeza Suave'), periodo: 'pm', ativo: null },
  ...pm.map((x) => ({ passo: p(x.nome), periodo: 'pm' as const, ativo: x.ativo })),
  { passo: p('Hidratante'), periodo: 'pm', ativo: null },
]
const perfil = (x: Partial<PerfilMotor> = {}): PerfilMotor => ({
  marcadas: ['Cravos'], doScan: [], gravida: false, isotretinoina: false, barreiraComprometida: false, rosacea: false, alergiaCorta: [], ...x,
})
const plano = (ativos: AtivoId[] = ['salicilico'], x: Partial<Plano> = {}): Plano => ({
  ativos: ativos.map((a, i) => ({ ativo: a, dores: [i === 0 ? 'Cravos' : 'Manchas'], alternativas: [] })),
  avisos: [], marcadas: ['Cravos'], proibidos: {}, limiteFortes: 2, soBasicos: false, avisosGerais: [], ...x,
})
const filtros = (x: Partial<FiltrosPele> = {}): FiltrosPele => ({
  tipoPele: null, gravida: false, sensivel: false, alergenosCortados: [], alergiaAtivos: [], proibidos: [],
  fortesPermitidos: ['salicilico'], orcamento: null, concernsCodigos: ['cravos'], ...x,
})
const ctx = (modo: ModoRotina | null, x: Partial<ContextoCasa> = {}, ativos: AtivoId[] = ['salicilico']): ContextoCasa => ({
  perfil: perfil(), plano: plano(ativos), filtros: filtros(), alergiaDescricao: null, memorias: [],
  fortesPermitidos: ativos.filter((a) => ['salicilico', 'aha', 'retinoide', 'peroxido', 'vitc_pura'].includes(a)),
  ativosDoPlano: ativos, modo, ...x,
})
let k = 0
const casa = (nome: string, extra: Partial<EntradaFicha> = {}, nota?: number | null) => {
  const f = montarFicha({ indice: ++k, nome, marca: 'Marca', ...extra })
  if (nota !== undefined) f.nota = nota
  return f
}
const rodar = (fichas: ReturnType<typeof casa>[], c: ContextoCasa, rot = rotina(), cat = catalogo) => decidirCasa(rot, fichas, cat, c.filtros, c)
const onde = (r: ReturnType<typeof rodar>, i: number) => r.passos.filter((d) => d.casa?.indice === i).map((d) => `${d.periodo}:${d.passo.name}`)
const motivo = (r: ReturnType<typeof rodar>, i: number) => r.fora.find((x) => x.ficha.indice === i)?.motivo

// Azelaico 5% (abaixo do piso de 10%): o "tratamento com pouco ativo".
const azelaico = (nota?: number | null) => casa('Sérum Ácido Azelaico 5%', { categoria: 'serum' }, nota)
const ctxAz = (modo: ModoRotina | null) => ctx(modo, {
  plano: plano(['azelaico'], { ativos: [{ ativo: 'azelaico', dores: ['Manchas'], alternativas: [] }] }), fortesPermitidos: [],
}, ['azelaico'])
const rotAz = rotina([{ nome: 'Sérum de Ácido Azelaico', ativo: 'azelaico' }])

Deno.test('null (sem modo): como antes, o tratamento com pouco ativo é trocado', () => {
  const az = azelaico()
  const r = rodar([az], ctxAz(null), rotAz)
  assertEquals(onde(r, az.indice), [])
  assertEquals(motivo(r, az.indice)?.texto, 'Tem pouco ácido azelaico; para manchas, o ideal é a partir de 10%.')
})

Deno.test("'casa': o tratamento com pouco ativo fica como dela", () => {
  const az = azelaico()
  const r = rodar([az], ctxAz('casa'), rotAz)
  assertEquals(onde(r, az.indice), ['pm:Sérum de Ácido Azelaico'])
  assertEquals(r.passos.find((d) => d.ativo === 'azelaico')!.principal, null)
})

Deno.test("'casa': o dela ganha mesmo com nota baixa", () => {
  const h = casa('Creme Hidratante', { categoria: 'hidratante' }, 20)
  assertEquals(onde(rodar([h], ctx('casa')), h.indice), ['am:Hidratante', 'pm:Hidratante'])
})

Deno.test("'casa' e 'misto': protetor abaixo do FPS mínimo continua sendo trocado", () => {
  for (const modo of ['casa', 'misto'] as const) {
    const fps = casa('Protetor Facial FPS 15', { categoria: 'protetor' }, 90)
    const r = rodar([fps], ctx(modo))
    assertEquals(onde(r, fps.indice), [])
    assertEquals(motivo(r, fps.indice)?.texto, 'FPS 15 protege pouco; o rosto precisa de FPS 30 ou mais.')
    assert(r.passos.find((d) => d.passo.name === 'Protetor Solar')!.principal)
  }
})

Deno.test("'misto': nota abaixo de 40 → entra o da NIKS e o dela sai com o motivo", () => {
  const h = casa('Creme Hidratante', { categoria: 'hidratante' }, 39)
  const r = rodar([h], ctx('misto'))
  assertEquals(onde(r, h.indice), [])
  assertEquals(motivo(r, h.indice)?.texto, TEXTO_NOTA_BAIXA)
  assert(r.passos.filter((d) => d.passo.name === 'Hidratante').every((d) => d.principal))
})

Deno.test("'misto': nota 40 ou mais fica (não pega o maior); sem nota também fica", () => {
  for (const nota of [40, 80, null]) {
    const h = casa('Creme Hidratante', { categoria: 'hidratante' }, nota)
    assertEquals(onde(rodar([h], ctx('misto')), h.indice), ['am:Hidratante', 'pm:Hidratante'])
  }
})

Deno.test("'misto': tratamento com pouco ativo e nota boa fica como dela", () => {
  const az = azelaico(70)
  assertEquals(onde(rodar([az], ctxAz('misto'), rotAz), az.indice), ['pm:Sérum de Ácido Azelaico'])
})

Deno.test("'misto': nota baixa sem opção do catálogo para o passo → o dela fica", () => {
  const h = casa('Creme Hidratante', { categoria: 'hidratante' }, 20)
  const semHidratante = catalogo.filter((x) => x.categoria !== 'hidratante')
  assertEquals(onde(rodar([h], ctx('misto'), rotina(), semHidratante), h.indice), ['am:Hidratante', 'pm:Hidratante'])
})

Deno.test("'zero': o motor ignora a estante; os passos ficam com o catálogo", () => {
  const h = casa('Creme Hidratante', { categoria: 'hidratante' }, 95)
  const l = casa('Gel de Limpeza', { categoria: 'limpeza' }, 95)
  const r = rodar([h, l], ctx('zero'))
  assertEquals(onde(r, h.indice), [])
  assertEquals(onde(r, l.indice), [])
  assert(r.passos.filter((d) => ['Hidratante', 'Gel de Limpeza Suave'].includes(d.passo.name)).every((d) => !d.casa && d.principal))
  // Motivo do modo, não "Sua rotina ainda não tem um passo..." (achado no teste de ponta a ponta).
  assertEquals(motivo(r, h.indice)?.texto, TEXTO_MODO_ZERO)
  assertEquals(motivo(r, l.indice)?.texto, TEXTO_MODO_ZERO)
})

Deno.test("'zero' no caminho do lote: a foto fica de fora com o motivo do modo, em português e em inglês", () => {
  const h = casa('Creme Hidratante', { categoria: 'hidratante' }, 95)
  const r = rodar([h], ctx('zero'))
  const p = resultadoDoLote(r, [h], h.indice).produtos.find((x: any) => x.indice === h.indice) as any
  assertEquals(p.motivo, TEXTO_MODO_ZERO)
  assertEquals(p.veredito, 'pode_usar')
  assertEquals(p.nivel_aviso, 'nenhum')
  assertEquals(motivoEn(p.motivo), 'You chose to build your routine from scratch, so this product stays on your shelf only.')
})

Deno.test("'zero': o corte de segurança vem antes do motivo do modo", () => {
  const sal = casa('Sérum Salicílico 2%', { categoria: 'serum' }, 95)
  const r = rodar([sal], ctx('zero', { perfil: perfil({ gravida: true }), filtros: filtros({ gravida: true }) }))
  assertEquals(motivo(r, sal.indice)?.tipo, 'gravidez')
})

Deno.test('sem modo, casa e misto: sem passo continua com o texto de antes', () => {
  for (const modo of [null, 'casa', 'misto'] as const) {
    const o = casa('Creme para os Olhos', { categoria: 'olhos' }, 90)
    const t = motivo(rodar([o], ctx(modo)), o.indice)?.texto ?? ''
    assert(t !== TEXTO_MODO_ZERO, `modo ${modo}: ${t}`)
  }
})

Deno.test('segurança antes do modo: gestante + salicílico dela nunca entra, nem no casa', () => {
  for (const modo of ['casa', 'misto', null] as const) {
    const sal = casa('Sérum Salicílico 2%', { categoria: 'serum' }, 95)
    const c = ctx(modo, { perfil: perfil({ gravida: true }), filtros: filtros({ gravida: true }) })
    const r = rodar([sal], c)
    assertEquals(onde(r, sal.indice), [])
    assertEquals(motivo(r, sal.indice)?.tipo, 'gravidez')
  }
})
