import { assertEquals } from 'jsr:@std/assert'
import { notaSalva } from './produtos.ts'

Deno.test('notaSalva: sem a régua não grava nada', () => {
  assertEquals(notaSalva('a'), {})
  assertEquals(notaSalva('a', new Map()), {})
})

Deno.test('notaSalva: apto grava a nota que a tela mostra (com o teto), sem reserva', () => {
  const notas = new Map([['a', { nota: 90, notaParaOrdem: 96 }], ['b', { nota: 75 }]])
  assertEquals(notaSalva('a', notas), { compatibilidade: 90 })
  assertEquals(notaSalva('b', notas), { compatibilidade: 75 })
})

Deno.test('notaSalva: abaixo de 75 é reserva', () => {
  const notas = new Map([['a', { nota: 60 }], ['b', { nota: 74, notaParaOrdem: 74 }]])
  assertEquals(notaSalva('a', notas), { compatibilidade: 60, reserva: true })
  assertEquals(notaSalva('b', notas), { compatibilidade: 74, reserva: true })
})
