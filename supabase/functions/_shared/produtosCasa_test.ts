// cd supabase/functions && deno test --no-lock --config deno.json _shared/produtosCasa_test.ts
import { assertEquals } from 'jsr:@std/assert@1'
import { decidirIdentificacao, distintosPontuaveis, idsDoCorpo, type LinhaProdutoCasa } from './produtosCasa.ts'

const ident = (marca: string | null, nome: string | null, categoria = 'protetor', corpo = false) => ({ marca, nome, categoria, corpo })
const anthelios = { marca: 'La Roche-Posay', nome: 'Anthelios Airlicium FPS 70' }

Deno.test('identificação: novo, repetido, não skincare, não reconhecido', () => {
  assertEquals(decidirIdentificacao(ident('La Roche-Posay', 'Anthelios Airlicium FPS 70'), []).status, 'ok')
  assertEquals(decidirIdentificacao(ident('LA ROCHE', 'anthelios airlicium fps 70'), [anthelios]).status, 'repetido')
  assertEquals(decidirIdentificacao(ident('Nivea', 'Body Milk', 'hidratante', true), []).status, 'nao_skincare')
  assertEquals(decidirIdentificacao(ident('Colgate', 'Total 12', 'outro'), []).status, 'nao_skincare')
  assertEquals(decidirIdentificacao(ident(null, null), []).status, 'nao_reconhecido')
  assertEquals(decidirIdentificacao(null, []).status, 'nao_reconhecido')
})

const agora = Date.parse('2026-11-30T12:00:00Z')
const linha = (id: string, marca: string, nome: string, extra: Partial<LinhaProdutoCasa> = {}): LinhaProdutoCasa => ({
  id, marca, nome, categoria: 'serum', corpo: false, criado_em: '2026-11-30T11:00:00Z', resgatado_por: null, ...extra,
})

Deno.test('crédito: o mesmo produto 10 vezes vale 1', () => {
  const linhas = Array.from({ length: 10 }, (_, i) => linha(`id${i}`, 'La Roche-Posay', 'Anthelios Airlicium FPS 70', { criado_em: `2026-11-30T11:0${i}:00Z` }))
  assertEquals(distintosPontuaveis(linhas, 'u1', agora), ['id0'])
})

Deno.test('crédito: teto de 7 produtos diferentes', () => {
  const linhas = Array.from({ length: 10 }, (_, i) => linha(`id${i}`, `Marca${i}`, `Produto numero ${i}`))
  assertEquals(distintosPontuaveis(linhas, 'u1', agora).length, 7)
})

Deno.test('crédito: id de outra conta, vencido, corpo ou "outro" não vale; da própria conta vale de novo', () => {
  const linhas = [
    linha('a', 'Creamy', 'Serum Vitamina C', { resgatado_por: 'outra' }),
    linha('b', 'Principia', 'Gel de Limpeza GL-01', { criado_em: '2026-11-20T11:00:00Z' }),
    linha('c', 'Nivea', 'Body Milk Nutritivo', { corpo: true }),
    linha('d', 'Colgate', 'Total 12 Clean', { categoria: 'outro' }),
    linha('e', 'CeraVe', 'Loção Hidratante Facial', { resgatado_por: 'u1' }),
  ]
  assertEquals(distintosPontuaveis(linhas, 'u1', agora), ['e'])
})

Deno.test('ids do corpo: só UUID, sem repetir, com teto', () => {
  const u = '3f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f'
  assertEquals(idsDoCorpo([u, u.toUpperCase(), 'x', 3, null]), [u])
  assertEquals(idsDoCorpo('nao'), null)
  assertEquals(idsDoCorpo(undefined), null)
  assertEquals(idsDoCorpo(Array.from({ length: 30 }, () => crypto.randomUUID()), 20)!.length, 20)
})
