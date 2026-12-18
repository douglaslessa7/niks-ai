// deno test --no-lock --no-config lib/adaptyFalha_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { chaveAdaptyValida, criarAvisoFalha, descreverErro, limparMensagem, type PropsFalhaAdapty } from './adaptyFalha.ts';

function coletor() {
  const enviados: { evento: string; props: PropsFalhaAdapty }[] = [];
  const avisar = criarAvisoFalha((evento, props) => enviados.push({ evento, props }));
  return { enviados, avisar };
}

Deno.test('um evento por etapa por abertura', () => {
  const { enviados, avisar } = coletor();
  assertEquals(avisar('ativar', 'tempo', undefined, 15000), true);
  assertEquals(avisar('ativar', 'erro', new Error('de novo')), false);
  assertEquals(avisar('identificar', 'erro', new Error('x')), true);
  assertEquals(avisar('identificar', 'erro', new Error('y')), false);
  assertEquals(enviados.length, 2);
  assertEquals(enviados[0], {
    evento: 'adapty_falhou',
    props: { etapa: 'ativar', motivo: 'tempo', codigo: null, mensagem: null, ms: 15000 },
  });
});

Deno.test('erro da Adapty: código e mensagem com detalhe', () => {
  const erro = { adaptyCode: 2002, message: 'notActivated', detail: 'activate first' };
  assertEquals(descreverErro(erro), { codigo: 2002, mensagem: 'notActivated | activate first' });
});

Deno.test('mensagem sem e-mail, UUID nem id longo, cortada em 200', () => {
  const m = limparMensagem('falhou para ana@exemplo.com id 123e4567-e89b-12d3-a456-426614174000 tx 2000000123456789');
  assertEquals(m, 'falhou para [email] id [id] tx [id]');
  assertEquals(limparMensagem('erro '.repeat(100))?.length, 200);
  assertEquals(limparMensagem(''), null);
  assertEquals(limparMensagem(undefined), null);
});

Deno.test('erro que não é objeto e enviar que lança não derrubam', () => {
  assertEquals(descreverErro('texto solto'), { codigo: null, mensagem: 'texto solto' });
  assertEquals(descreverErro(null), { codigo: null, mensagem: null });
  const avisar = criarAvisoFalha(() => { throw new Error('mixpanel fora'); });
  assertEquals(avisar('sair', 'erro', new Error('z')), true);
});

Deno.test('chave no formato que o SDK aceita', () => {
  assertEquals(chaveAdaptyValida('public_live_' + 'x'.repeat(29)), true);
  assertEquals(chaveAdaptyValida('public_live_curta'), false);
  assertEquals(chaveAdaptyValida('public_chave_invalida_teste_local_com_tamanho'), false);
  assertEquals(chaveAdaptyValida(''), false);
});

Deno.test('chave_invalida sai sem código nem mensagem', () => {
  const { enviados, avisar } = coletor();
  avisar('ativar', 'chave_invalida');
  assertEquals(enviados[0].props, { etapa: 'ativar', motivo: 'chave_invalida', codigo: null, mensagem: null, ms: null });
});
