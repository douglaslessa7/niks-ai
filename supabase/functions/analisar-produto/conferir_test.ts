import { assertEquals } from 'jsr:@std/assert@1'
import { conferirResultado } from './conferir.ts'
const base = (over: any = {}) => ({ status: 'ok', produto: { nome: 'X', ativos_detectados: [] }, veredito: 'pode_usar', compatibilidade: 85,
  resumo: 'r', explicacao: 'e', resultado_esperado_para_voce: 'v', avisos: [],
  decisao_rotina: { tipo: 'adicionar', passo: 'Sérum', periodo: 'pm', dias: null, justificativa: 'j' }, ...over })
const passo = (id: string, name: string, ingredient: string, dias: string[] | null = null) => ({ _rowId: id, name, ingredient, dias })
// Perfil padrão COMPLETO e não gestante (01/dez/2026): desde a regra "perfil incompleto conta como
// gestante" (_shared/motor/perfil.ts, perfilIncompleto), um perfil vazio vira gestante. Os testes
// que querem gestante passam `pregnancy_status` e sobrescrevem este valor.
const ctx = (perfil: any = {}, am: any[] = [], pm: any[] = []) => ({ profile: { pregnancy_status: 'none', ...perfil }, lastScan: { full_result: { barrier_status: 'integra' } }, memories: [], protocol: { rotina_am: am, rotina_pm: pm } } as any)
const rotinaDono = [passo('p1', 'Gel de Limpeza Suave', 'Gel de Limpeza Suave'), passo('p2', 'Sérum de Ácido Salicílico', 'Sérum de Ácido Salicílico 2% (Seg/Qua/Sex)', ['Seg','Qua','Sex']), passo('p3', 'Hidratante Leve', 'Hidratante com Ceramidas')]

Deno.test('gestante + retinol pode_usar 85 → evitaria ≤35, rotina manter', () => {
  const r = conferirResultado(base({ produto: { nome: 'Retinol 0.5% in Squalane', ativos_detectados: ['Retinol 0,5%'] } }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals([r.veredito, r.compatibilidade <= 35, r.decisao_rotina.tipo], ['evitaria', true, 'manter_rotina'])
})
Deno.test('rotina NÃO mexe na nota: com_ressalva 60 fica 60', () => {
  const r = conferirResultado(base({ veredito: 'com_ressalva', compatibilidade: 60, ressalvas: [{ codigo: 'tipo_pele', texto: 'x' }], decisao_rotina: { tipo: 'manter_rotina' } }), ctx({ tipo_pele: 'oleosa' }, [], rotinaDono)).result
  assertEquals([r.veredito, r.compatibilidade], ['com_ressalva', 60])
})
Deno.test('nota fora da faixa é presa', () => {
  assertEquals(conferirResultado(base({ compatibilidade: 60 }), ctx()).result.compatibilidade, 75)
})
Deno.test('máscara com BHA numa rotina com salicílico → manter (repetido)', () => {
  const c = conferirResultado(base({ produto: { nome: 'Zero Pore Blackhead Mud Mask', ativos_detectados: ['AHA', 'BHA', 'PHA', 'Argila'] } }), ctx({}, [], rotinaDono))
  assertEquals([c.result.decisao_rotina.tipo, c.mudancas[0].includes('repetido')], ['manter_rotina', true])
})
Deno.test('AHA numa rotina com salicílico Seg/Qua/Sex → dias fora deles, máx 3', () => {
  const c = conferirResultado(base({ produto: { nome: 'Glycolic', ativos_detectados: ['Ácido glicólico 7%'] }, decisao_rotina: { tipo: 'adicionar', periodo: 'pm', dias: ['Seg','Ter','Qua','Qui','Sex'], justificativa: 'j' } }), ctx({}, [], rotinaDono))
  assertEquals(c.result.decisao_rotina.dias, ['Ter', 'Qui', 'Sáb'])
})
Deno.test('3º ativo forte → manter (limite)', () => {
  const pm = [passo('a', 'Sérum de Ácido Salicílico', 'Sérum de Ácido Salicílico 2% (Seg/Qua/Sex)', ['Seg','Qua','Sex']), passo('b', 'Retinol', 'Retinol 0,3% (Ter/Sáb)', ['Ter','Sáb'])]
  const c = conferirResultado(base({ produto: { nome: 'Glycolic', ativos_detectados: ['Ácido glicólico'] } }), ctx({}, [], pm))
  assertEquals(c.result.decisao_rotina.tipo, 'manter_rotina')
})
Deno.test('substituir hidratante por sérum de azelaico → manter (não bate com o passo)', () => {
  const pm = [passo('h', 'Sérum de Niacinamida', 'Niacinamida 5%')]
  const c = conferirResultado(base({ produto: { nome: 'Azelaic Acid 10%', ativos_detectados: ['Ácido azelaico'] }, decisao_rotina: { tipo: 'substituir', periodo: 'pm', substitui_passo_id: 'h', justificativa: 'j' } }), ctx({}, [], pm))
  assertEquals(c.result.decisao_rotina.tipo, 'manter_rotina')
})
Deno.test('isotretinoína: niacinamida não derruba a nota, mas não entra na rotina', () => {
  const c = conferirResultado(base({ produto: { nome: 'Niacinamide 10%', ativos_detectados: ['Niacinamida 10%'] } }), ctx({ isotretinoina: true }))
  assertEquals([c.result.veredito, c.result.decisao_rotina.tipo], ['pode_usar', 'manter_rotina'])
})
Deno.test('com_ressalva sem motivo sustentado → pode_usar (Zero Pore Pads na conta do dono)', () => {
  const c = conferirResultado(base({ veredito: 'com_ressalva', compatibilidade: 70, ressalvas: [{ codigo: 'sensibilidade', texto: 'x' }], decisao_rotina: { tipo: 'manter_rotina' } }), ctx({ allergy_type: 'none' }))
  assertEquals([c.result.veredito, c.result.compatibilidade, c.result.ressalvas.length], ['pode_usar', 95, 0])
})
Deno.test('com_ressalva com sensibilidade na memória → fica', () => {
  const k = ctx({}); k.memories = [{ type: 'skin_observation', value: 'pele sensível a novos ativos' }]
  const c = conferirResultado(base({ veredito: 'com_ressalva', compatibilidade: 65, ressalvas: [{ codigo: 'sensibilidade', texto: 'x' }], decisao_rotina: { tipo: 'manter_rotina' } }), k)
  assertEquals([c.result.veredito, c.result.compatibilidade], ['com_ressalva', 65])
})
Deno.test('pode_usar com motivo sustentado → com_ressalva', () => {
  const k = ctx({}); k.lastScan.full_result.skin_phototype = 'V'
  const c = conferirResultado(base({ veredito: 'pode_usar', compatibilidade: 90, ressalvas: [{ codigo: 'fototipo', texto: 'x' }], decisao_rotina: { tipo: 'manter_rotina' } }), k)
  assertEquals([c.result.veredito, c.result.compatibilidade], ['com_ressalva', 66])
})
Deno.test('fragrância sem lista de ingredientes lida não sustenta ressalva', () => {
  const k = ctx({}); k.lastScan.full_result.contraindicacoes = ['produtos_com_alta_fragrancia']
  const c = conferirResultado(base({ veredito: 'com_ressalva', compatibilidade: 65, confianca: 'media', ressalvas: [{ codigo: 'contraindicacao_scan', texto: 'pode ter fragrância' }], decisao_rotina: { tipo: 'manter_rotina' } }), k)
  assertEquals(c.result.veredito, 'pode_usar')
})
Deno.test('texto de segurança usa o nome escrito no produto', () => {
  const r = conferirResultado(base({ produto: { nome: 'Retinol 0.5% in Squalane', ativos_detectados: ['Retinol 0,5%', 'Esqualano'] } }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals(r.resumo, 'Com gestação, amamentação ou tentativa de engravidar, eu evitaria: ele tem retinol 0,5%. Confirme com seu obstetra antes de usar.')
})
Deno.test('vermelhidão: sem a palavra rosácea, sigla mantida', () => {
  const k = ctx({}); k.lastScan.full_result.rosacea = { present: true }
  const r = conferirResultado(base({ produto: { nome: 'Peeling', ativos_detectados: ['AHA 10% (ácido glicólico)'] } }), k).result
  assertEquals(r.resumo, 'Seu scan mostrou vermelhidão e sensibilidade, e AHA 10% tende a irritar. Eu evitaria por enquanto.')
})
Deno.test('rotina usa nome curto fixo', () => {
  const c = conferirResultado(base({ produto: { nome: 'Mask', ativos_detectados: ['BHA 2%'] } }), ctx({}, [], rotinaDono))
  assertEquals(c.result.decisao_rotina.justificativa.startsWith('Sua rotina já tem ácido salicílico no passo "Sérum de Ácido Salicílico"'), true)
})

// Segurança sem base no motor (08/dez/2026).
const nc10 = (over: any = {}) => base({
  produto: { nome: 'Sérum NC-10 Principia', ativos_detectados: ['Niacinamida 10%', 'Zinco PCA'] },
  veredito: 'evitaria', compatibilidade: 35, resultado_esperado_para_voce: null,
  resumo: 'Por causa da tentativa de engravidar, eu evitaria este sérum.', explicacao: 'Na gravidez é melhor evitar ativos em alta concentração.',
  avisos: ['Com tentativa de engravidar, confirme com seu obstetra antes de usar.', 'Use protetor solar durante o dia.'],
  decisao_rotina: { tipo: 'manter_rotina', passo: null, periodo: null, dias: null, justificativa: null }, ...over })
Deno.test('tentante + niacinamida 10% "evitaria" por gravidez → pode_usar 80 (caso de 06/12)', () => {
  const c = conferirResultado(nc10(), ctx({ pregnancy_status: 'trying' }))
  assertEquals([c.result.veredito, c.result.compatibilidade, c.result.explicacao, c.result.avisos, c.result.decisao_rotina.tipo],
    ['pode_usar', 80, null, ['Use protetor solar durante o dia.'], 'manter_rotina'])
  assertEquals(c.result.resumo, 'Pela composição, niacinamida 10% não está entre os ativos que eu evitaria na gestação, na amamentação ou para quem está tentando engravidar. Na dúvida, confirme com seu obstetra.')
  assertEquals(c.mudancas.includes('seguranca_sem_base:gravidez:evitaria->pode_usar'), true)
})
Deno.test('tentante + niacinamida com_ressalva 65 por gravidez → texto trocado, sem ressalva', () => {
  const c = conferirResultado(nc10({ veredito: 'com_ressalva', compatibilidade: 65, ressalvas: [{ codigo: 'sensibilidade', texto: 'Na gravidez, eu evitaria por cautela.' }] }), ctx({ pregnancy_status: 'trying' }))
  assertEquals([c.result.veredito, c.result.resumo.startsWith('Pela composição, niacinamida 10%'), c.result.avisos.length], ['pode_usar', true, 1])
})
Deno.test('en: tentante + niacinamida → texto em inglês', () => {
  const r = conferirResultado(nc10({ resumo: "I'd skip it because you're trying to conceive.", avisos: [] }), ctx({ pregnancy_status: 'trying' }), 'en').result
  assertEquals(r.resumo, "Based on its ingredients, niacinamida 10% isn't one of the actives I'd avoid during pregnancy, breastfeeding or while trying to conceive. If in doubt, check with your OB-GYN.")
})
Deno.test('"evitaria" por tipo de pele não muda', () => {
  const r = conferirResultado(nc10({ resumo: 'Eu evitaria: é oleoso demais para sua pele.', explicacao: 'Textura pesada.', avisos: [] }), ctx({ pregnancy_status: 'trying' })).result
  assertEquals([r.veredito, r.compatibilidade], ['evitaria', 35])
})
Deno.test('tentante + retinol continua evitaria', () => {
  const r = conferirResultado(nc10({ produto: { nome: 'Retinol 0.3%', ativos_detectados: ['Retinol 0,3%'] } }), ctx({ pregnancy_status: 'trying' })).result
  assertEquals(r.veredito, 'evitaria')
})
Deno.test('niacinamida com fragrância ou óleo essencial: não desfaz', () => {
  for (const ing of ['Parfum', 'Óleo essencial de lavanda']) {
    const r = conferirResultado(nc10({ produto: { nome: 'Sérum', ativos_detectados: ['Niacinamida 10%'], ingredientes: ['Aqua', ing] } }), ctx({ pregnancy_status: 'trying' })).result
    assertEquals(r.veredito, 'evitaria')
  }
})
Deno.test('barreira comprometida + niacinamida 10%: mantém o corte por concentração', () => {
  const k = ctx({}); k.lastScan.full_result.barrier_status = 'comprometida'
  const r = conferirResultado(nc10({ resumo: 'Sua barreira está comprometida, eu evitaria agora.', explicacao: 'x', avisos: [] }), k).result
  assertEquals(r.veredito, 'evitaria')
})
Deno.test('barreira comprometida + niacinamida 4%: desfaz', () => {
  const k = ctx({}); k.lastScan.full_result.barrier_status = 'comprometida'
  const r = conferirResultado(nc10({ produto: { nome: 'Sérum', ativos_detectados: ['Niacinamida 4%'] }, resumo: 'Sua barreira está comprometida, eu evitaria agora.', explicacao: 'x', avisos: [] }), k).result
  assertEquals([r.veredito, r.resumo], ['pode_usar', 'Pela composição, niacinamida 4% não é um ativo que agrida a barreira da pele.'])
})
Deno.test('aviso positivo de gravidez fica', () => {
  const r = conferirResultado(base({ produto: { nome: 'Sérum', ativos_detectados: ['Niacinamida 5%'] }, avisos: ['Niacinamida é segura na gravidez, mas confirme com seu obstetra.'] }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals([r.veredito, r.avisos.length], ['pode_usar', 1])
})

// Filtro solar e remédio de receita (09/dez/2026, regras do PR #12 levadas ao scan).
Deno.test('gestante + protetor com ethylhexyl salicylate e homosalate → não bloqueia', () => {
  const r = conferirResultado(base({ produto: { nome: 'Sunscreen FPS 50', ativos_detectados: ['Ethylhexyl Salicylate', 'Homosalate', 'Octisalate'] } }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals(r.veredito, 'pode_usar')
})
Deno.test('gestante + ácido salicílico de verdade → evitaria', () => {
  const r = conferirResultado(base({ produto: { nome: 'BHA Liquid', ativos_detectados: ['Salicylic Acid 2%', 'Ethylhexyl Salicylate'] } }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals(r.veredito, 'evitaria')
})
Deno.test('gestante + Vitacid só pelo nome → evitaria, aviso de obstetra', () => {
  const r = conferirResultado(base({ produto: { nome: 'Vitacid Gel 0,025%', ativos_detectados: [] } }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals([r.veredito, r.compatibilidade <= 35, /retinoide/.test(r.resumo), /obstetra/.test(r.avisos[0])], ['evitaria', true, true, true])
})
Deno.test('gestante + hidroquinona → evitaria', () => {
  const r = conferirResultado(base({ produto: { nome: 'Clareador Hidroquinona 4%', ativos_detectados: [] } }), ctx({ pregnancy_status: 'pregnant' })).result
  assertEquals([r.veredito, /hidroquinona/.test(r.resumo)], ['evitaria', true])
})
Deno.test('isotretinoína + Epiduo pelo nome → evitaria', () => {
  const r = conferirResultado(base({ produto: { nome: 'Epiduo Gel', ativos_detectados: [] } }), ctx({ isotretinoina: true })).result
  assertEquals([r.veredito, /isotretino/.test(r.resumo)], ['evitaria', true])
})
Deno.test('isotretinoína + hidroquinona (não é retinoide nem peróxido) → não vira evitaria pelo remédio', () => {
  const c = conferirResultado(base({ produto: { nome: 'Hidroquinona 4%', ativos_detectados: [] } }), ctx({ isotretinoina: true }))
  assertEquals([c.result.veredito, c.mudancas.some((m) => m.startsWith('remedio:'))], ['com_ressalva', false])
})
Deno.test('remédio sem contraindicação: pode_usar 90 → com_ressalva com a orientação do dermatologista', () => {
  const r = conferirResultado(base({ produto: { nome: 'Differin Gel', ativos_detectados: ['Adapaleno 0,1%'] }, compatibilidade: 90, decisao_rotina: { tipo: 'manter_rotina' } }), ctx()).result
  assertEquals([r.veredito, r.ressalvas.map((x: any) => x.codigo), r.compatibilidade], ['com_ressalva', ['medicamento'], 66])
})
Deno.test('remédio: IA dá evitaria por gravidez sem base (perfil não gestante) → nunca pode_usar', () => {
  const r = conferirResultado(base({ produto: { nome: 'Differin Gel', ativos_detectados: ['Adapaleno 0,1%'] }, veredito: 'evitaria', compatibilidade: 30, avisos: ['Evite na gravidez, fale com seu obstetra.'] }), ctx()).result
  assertEquals(r.veredito !== 'pode_usar', true)
})
Deno.test('Pró-Adapaleno (cosmético) não é remédio', () => {
  const c = conferirResultado(base({ produto: { nome: 'Creamy Pró-Adapaleno', ativos_detectados: [] }, decisao_rotina: { tipo: 'manter_rotina' } }), ctx())
  assertEquals([c.result.veredito, c.result.ressalvas.length], ['pode_usar', 0])
})
Deno.test('remédio em inglês: ressalva traduzida', () => {
  const r = conferirResultado(base({ produto: { nome: 'Differin Gel', ativos_detectados: [] }, decisao_rotina: { tipo: 'manter_rotina' } }), ctx(), 'en').result
  assertEquals(r.ressalvas[0].texto, 'Use it as your dermatologist prescribed.')
})
