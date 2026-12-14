import { assertEquals } from 'jsr:@std/assert@1'
import { confirmacaoAplicada } from './confirmacao.ts'

Deno.test('I1: sem barrados, a confirmação de sempre, com o período certo', () => {
  assertEquals(confirmacaoAplicada('am', {}), 'Pronto, sua rotina da manhã foi atualizada ✓')
  assertEquals(confirmacaoAplicada('pm', {}, true), 'Done, your evening routine has been updated ✓')
})

Deno.test('I1: um passo barrado (parcial)', () => {
  assertEquals(confirmacaoAplicada('pm', { passos_barrados: [{ nome: 'Retinol' }] }),
    'Atualizei sua rotina da noite, mas o passo "Retinol" não entrou: por segurança para o seu momento, ele não pode entrar agora.')
})

Deno.test('I1: dois passos barrados, plural', () => {
  assertEquals(confirmacaoAplicada('am', { passos_barrados: [{ nome: 'A' }, { nome: 'B' }] }),
    'Atualizei sua rotina da manhã, mas os passos "A" e "B" não entraram: por segurança para o seu momento, eles não podem entrar agora.')
})

Deno.test('I1: nada aplicado', () => {
  assertEquals(confirmacaoAplicada('pm', { passos_barrados: [{ nome: 'Retinol' }], nada_aplicado: true }),
    'Não consegui aplicar essa mudança: por segurança para o seu momento, o passo "Retinol" não pode entrar na sua rotina agora.')
})

Deno.test('I1: sem produto', () => {
  assertEquals(confirmacaoAplicada('am', { passos_sem_produto: [{ nome: 'Sérum' }] }),
    'Atualizei sua rotina da manhã. O passo "Sérum" entrou sem produto: por segurança para o seu momento, o produto escolhido não pode ser usado agora. Toque em "Ver sugestões" no passo para ver outras opções.')
})

Deno.test('I1: nada_aplicado sem barrados não mente', () => {
  assertEquals(confirmacaoAplicada('am', { nada_aplicado: true }), 'Pronto, sua rotina da manhã foi atualizada ✓')
})
