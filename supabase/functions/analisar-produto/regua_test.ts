// cd supabase/functions && deno test --no-lock --allow-env --allow-read analisar-produto/regua_test.ts
// Régua no scan: aplicação no resultado e a chave (0% / config ilegível = desligado).
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { aplicarRegua, notaDoScan } from './regua.ts'
import { LISTAS } from '../_shared/motor/regua_casos.ts'
import { AVISO_GESTACAO_SEM_RESPOSTA } from '../_shared/motor/regua.ts'
import { _limparCacheRegua, usaRegua } from '../_shared/motor/regua-config.ts'

const ctx = (profile: any, full_result: any = {}) => ({ profile, lastScan: { full_result }, protocol: null, memories: [] }) as any
const iaPodeUsar = (ativos: string[]) => ({
  status: 'ok', veredito: 'pode_usar', compatibilidade: 94, ressalvas: [], resumo: 'Combina com você.', explicacao: 'x',
  avisos: [], resultado_esperado_para_voce: 'y', produto: { nome: 'Sérum', categoria: 'sérum', ativos_detectados: ativos },
  decisao_rotina: { tipo: 'adicionar', passo: 'Sérum', periodo: 'pm', justificativa: 'z' },
})

Deno.test('gestante + MIX-01 pela lista: evitaria, resumo de segurança, rotina mantida', () => {
  const l = LISTAS.mix01
  const r = notaDoScan(iaPodeUsar(['Niacinamida']), ctx({ pregnancy_status: 'pregnant', concerns: ['Manchas'] }), { inci: l.inci, nome: l.nome }, {})
  const { result, mudancas } = aplicarRegua(iaPodeUsar(['Niacinamida']), r)
  assertEquals(result.veredito, 'evitaria'); assert(result.compatibilidade <= 35)
  assert(/obstetra/.test(result.resumo)); assertEquals(result.decisao_rotina.tipo, 'manter_rotina')
  assertEquals(result.resultado_esperado_para_voce, null); assertEquals(result.nota_estimada, false)
  assert(mudancas.some((m) => m.startsWith('regua:veredito:pode_usar->evitaria')))
})

Deno.test('sem resposta de gestação + retinol lido pela IA: com ressalva, aviso aprovado, nota estimada', () => {
  const ia = iaPodeUsar(['Retinol'])
  const r = notaDoScan(ia, ctx({ concerns: ['Rugas'] }), null, {})
  const { result } = aplicarRegua(ia, r)
  assertEquals(result.veredito, 'com_ressalva'); assertEquals(result.nota_estimada, true)
  assert(result.avisos.includes(AVISO_GESTACAO_SEM_RESPOSTA))
})

Deno.test('a IA cortou e a régua libera: resumo deixa de dizer evitaria', () => {
  const ia = { ...iaPodeUsar(['Niacinamida']), veredito: 'evitaria', compatibilidade: 20, resumo: 'Eu evitaria.' }
  const r = notaDoScan(ia, ctx({ pregnancy_status: 'no', concerns: ['Oleosidade'] }), null, {})
  const { result } = aplicarRegua(ia, r)
  assertEquals(result.veredito, 'pode_usar'); assert(!/evitaria/i.test(result.resumo))
})

Deno.test('chave: 0% e config ilegível = ninguém usa a régua', async () => {
  Deno.env.set('SUPABASE_URL', 'http://banco.falso'); Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'x')
  const real = globalThis.fetch
  try {
    globalThis.fetch = (() => Promise.resolve(new Response(JSON.stringify([{ percentual: 0 }])))) as any
    _limparCacheRegua(); assertEquals(await usaRegua('u1'), false)
    globalThis.fetch = (() => Promise.resolve(new Response('{}', { status: 404 }))) as any
    _limparCacheRegua(); assertEquals(await usaRegua('u1'), false)
    globalThis.fetch = (() => Promise.resolve(new Response(JSON.stringify([{ percentual: 100 }])))) as any
    _limparCacheRegua(); assertEquals(await usaRegua('u1'), true)
    assertEquals(await usaRegua(null), false)
  } finally { globalThis.fetch = real; _limparCacheRegua() }
})
