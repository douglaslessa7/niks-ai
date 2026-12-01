// deno test --no-lock --no-config lib/garantirNavegacao_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { garantirNavegacao } from './garantirNavegacao.ts';

const semEspera = async () => {};

// Simula o expo-router: cada `navegar()` vai ao destino, a menos que algo "engula" a navegação
// (o que aconteceu no teste: depois da compra pelo cadeado, a pré-carga das abas / o paywall
// fechando devolveu a tela a /grupos).
function roteador(engolidas: number) {
  let rota = '/grupos';
  let chamadas = 0;
  return {
    navegar: () => { chamadas++; rota = chamadas <= engolidas ? '/grupos' : '/pc-boas-vindas'; },
    rotaAtual: () => rota,
    get chamadas() { return chamadas; },
  };
}

Deno.test('navegação que funciona de primeira: uma chamada só', async () => {
  const r = roteador(0);
  const res = await garantirNavegacao({ ...r, destino: 'pc-boas-vindas', viva: () => true, dormir: semEspera });
  assertEquals(res, { ok: true, tentativas: 1 });
  assertEquals(r.chamadas, 1);
});

Deno.test('1.67 (3): compra pelo cadeado com a 1ª navegação engolida → refaz e abre o pc-boas-vindas', async () => {
  const r = roteador(1);
  const res = await garantirNavegacao({ ...r, destino: 'pc-boas-vindas', viva: () => true, dormir: semEspera });
  assertEquals(res, { ok: true, tentativas: 2 });
  assertEquals(r.rotaAtual(), '/pc-boas-vindas');
});

Deno.test('engolida 2 vezes: a 3ª tentativa chega', async () => {
  const r = roteador(2);
  const res = await garantirNavegacao({ ...r, destino: 'pc-boas-vindas', viva: () => true, dormir: semEspera });
  assertEquals(res, { ok: true, tentativas: 3 });
});

Deno.test('nunca chega: para depois das 3 tentativas e avisa (ok false)', async () => {
  const r = roteador(99);
  const res = await garantirNavegacao({ ...r, destino: 'pc-boas-vindas', viva: () => true, dormir: semEspera });
  assertEquals(res, { ok: false, tentativas: 3 });
  assertEquals(r.chamadas, 3);
});

Deno.test('a tela que navegou desmontou (a navegação andou): não navega de novo', async () => {
  let viva = true;
  let chamadas = 0;
  const res = await garantirNavegacao({
    navegar: () => { chamadas++; viva = false; }, // o replace tirou o (app) da pilha
    rotaAtual: () => '/grupos',
    destino: 'pc-boas-vindas',
    viva: () => viva,
    dormir: semEspera,
  });
  assertEquals(res, { ok: true, tentativas: 1 });
  assertEquals(chamadas, 1);
});

Deno.test('rota com grupo no caminho também conta como chegada', async () => {
  const res = await garantirNavegacao({
    navegar: () => {},
    rotaAtual: () => '/(onboarding)/pc-boas-vindas',
    destino: 'pc-boas-vindas',
    viva: () => true,
    dormir: semEspera,
  });
  assertEquals(res, { ok: true, tentativas: 1 });
});

Deno.test('espera entre as conferências na ordem pedida', async () => {
  const esperas: number[] = [];
  const r = roteador(99);
  await garantirNavegacao({ ...r, destino: 'pc-boas-vindas', viva: () => true, esperasMs: [10, 20, 30], dormir: async (ms) => { esperas.push(ms); } });
  assertEquals(esperas, [10, 20, 30]);
});
