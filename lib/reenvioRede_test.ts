// deno test --no-lock --no-config lib/reenvioRede_test.ts
import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { ehFalhaPassageira, ehJaExiste, enviarComReenvio } from './reenvioRede.ts';

const semEspera = () => Promise.resolve();
const rede = Object.assign(new Error('Network request failed'), { name: 'StorageUnknownError' });
const http = (status: number, msg = 'x', statusCode = String(status)) =>
  Object.assign(new Error(msg), { name: 'StorageApiError', status, statusCode });

Deno.test('o que é passageiro', () => {
  assertEquals(ehFalhaPassageira(rede), true);
  assertEquals(ehFalhaPassageira(new TypeError('Network request failed')), true);
  assertEquals(ehFalhaPassageira(http(503)), true);
  assertEquals(ehFalhaPassageira(http(429)), true);
  assertEquals(ehFalhaPassageira(http(400)), false);
  assertEquals(ehFalhaPassageira(http(403)), false);
  assertEquals(ehFalhaPassageira(new Error('imagem ilegível')), false);
});

Deno.test('já existe', () => {
  assertEquals(ehJaExiste(http(400, 'The resource already exists', '409')), true);
  assertEquals(ehJaExiste(http(409, 'Duplicate')), true);
  assertEquals(ehJaExiste(http(400, 'Invalid key')), false);
});

Deno.test('rede cai uma vez e volta: envia na 2ª', async () => {
  let n = 0;
  const t = await enviarComReenvio(async () => { if (n++ === 0) throw rede; }, [1, 1], semEspera);
  assertEquals(t, 2);
});

Deno.test('rede caída nas 3: lança o erro', async () => {
  let n = 0;
  await assertRejects(() => enviarComReenvio(async () => { n++; throw rede; }, [1, 1], semEspera));
  assertEquals(n, 3);
});

Deno.test('erro de pedido não repete', async () => {
  let n = 0;
  await assertRejects(() => enviarComReenvio(async () => { n++; throw http(403); }, [1, 1], semEspera));
  assertEquals(n, 1);
});

Deno.test('na repetição, "já existe" conta como enviado (a 1ª chegou, a resposta não)', async () => {
  let n = 0;
  const t = await enviarComReenvio(async () => {
    if (n++ === 0) throw rede;
    throw http(400, 'The resource already exists', '409');
  }, [1, 1], semEspera);
  assertEquals(t, 2);
});

Deno.test('"já existe" na 1ª tentativa é erro (outro lote no mesmo caminho)', async () => {
  await assertRejects(() => enviarComReenvio(async () => { throw http(400, 'The resource already exists', '409'); }, [1, 1], semEspera));
});
