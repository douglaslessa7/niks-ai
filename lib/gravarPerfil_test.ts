import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { gravarCamposDoPerfil, type ClientePerfil } from './gravarPerfil.ts';

// Cliente falso: registra o que foi pedido e devolve o resultado escolhido.
function clienteFalso(resultado: { data: unknown[] | null; error: unknown }) {
  const chamadas: unknown[] = [];
  const cliente: ClientePerfil = {
    from: (t) => ({
      update: (campos) => ({
        eq: (c, v) => ({
          select: (s) => {
            chamadas.push({ t, campos, c, v, s });
            return Promise.resolve(resultado);
          },
        }),
      }),
    }),
  };
  return { cliente, chamadas };
}

Deno.test('grava com update no id (nunca upsert) só as colunas pedidas', async () => {
  const { cliente, chamadas } = clienteFalso({ data: [{ id: 'u1' }], error: null });
  await gravarCamposDoPerfil(cliente, 'u1', { pregnancy_status: 'none' });
  assertEquals(chamadas, [{ t: 'users', campos: { pregnancy_status: 'none' }, c: 'id', v: 'u1', s: 'id' }]);
});

Deno.test('conta sem linha em users (0 linhas) é erro', async () => {
  const { cliente } = clienteFalso({ data: [], error: null });
  await assertRejects(() => gravarCamposDoPerfil(cliente, 'u1', { pregnancy_status: 'none' }), Error, 'sem linha');
});

Deno.test('erro do banco é repassado', async () => {
  const { cliente } = clienteFalso({ data: null, error: new Error('rede') });
  await assertRejects(() => gravarCamposDoPerfil(cliente, 'u1', { pregnancy_status: 'none' }), Error, 'rede');
});
