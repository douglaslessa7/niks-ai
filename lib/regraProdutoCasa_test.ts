// Testes da regra de pontos dos produtos de casa (Deno):
//   deno test --no-lock --no-config --unstable-sloppy-imports lib/regraProdutoCasa_test.ts
// (`--unstable-sloppy-imports` porque o app importa './productMatch' sem extensão.)
import { assertEquals } from 'jsr:@std/assert@1';
import { avaliarProdutoCasa, ehSkincare, pontosDosProdutos, type RespostaIdentCasa } from './regraProdutoCasa.ts';

const ok = (marca: string, nome: string, extra: Partial<RespostaIdentCasa> = {}): RespostaIdentCasa =>
  ({ status: 'ok', id: crypto.randomUUID(), marca, nome, categoria: 'protetor', corpo: false, ...extra });

const anthelios = { marca: 'La Roche-Posay', nome: 'Anthelios Airlicium FPS 70' };

Deno.test('produto novo de skincare → aceito', () => {
  assertEquals(avaliarProdutoCasa(ok('La Roche-Posay', 'Anthelios Airlicium FPS 70'), []), 'aceito');
});

Deno.test('o mesmo protetor fotografado de novo → repetido (10 fotos não viram 200 pontos)', () => {
  const aceitos = [anthelios];
  for (let i = 0; i < 10; i++) {
    assertEquals(avaliarProdutoCasa(ok('La Roche-Posay', 'Anthelios Airlicium FPS 70'), aceitos), 'repetido');
  }
});

Deno.test('mesmo produto com leitura um pouco diferente (marca abreviada, caixa, acento) → repetido', () => {
  assertEquals(avaliarProdutoCasa(ok('LA ROCHE', 'anthelios airlicium fps 70'), [anthelios]), 'repetido');
  assertEquals(avaliarProdutoCasa(ok('Créamy', 'Sérum Vitamina C'), [{ marca: 'Creamy', nome: 'Serum Vitamina C' }]), 'repetido');
});

Deno.test('produtos diferentes da mesma marca → os dois valem', () => {
  assertEquals(avaliarProdutoCasa(ok('La Roche-Posay', 'Effaclar Gel de Limpeza', { categoria: 'limpeza' }), [anthelios]), 'aceito');
});

Deno.test('servidor disse repetido → repetido, mesmo sem nada local', () => {
  assertEquals(avaliarProdutoCasa({ status: 'repetido', marca: 'X', nome: 'Y Z' }, []), 'repetido');
});

Deno.test('não reconhecido: sem marca, sem nome ou status do servidor', () => {
  assertEquals(avaliarProdutoCasa(null, []), 'nao_reconhecido');
  assertEquals(avaliarProdutoCasa({ status: 'nao_reconhecido' }, []), 'nao_reconhecido');
  assertEquals(avaliarProdutoCasa(ok('', 'Anthelios'), []), 'nao_reconhecido');
  assertEquals(avaliarProdutoCasa(ok('La Roche-Posay', '  '), []), 'nao_reconhecido');
});

Deno.test('ok sem id do servidor → sem ponto (não valeria no cadastro)', () => {
  assertEquals(avaliarProdutoCasa(ok('Principia', 'Gel de Limpeza GL-01', { id: null }), []), 'nao_reconhecido');
});

Deno.test('corpo ou categoria "outro" → não é skincare, sem ponto', () => {
  assertEquals(avaliarProdutoCasa(ok('Nivea', 'Loção Hidratante Corporal', { categoria: 'hidratante', corpo: true }), []), 'nao_skincare');
  assertEquals(avaliarProdutoCasa(ok('Colgate', 'Total 12', { categoria: 'outro' }), []), 'nao_skincare');
  assertEquals(avaliarProdutoCasa({ status: 'nao_skincare', marca: 'Nivea', nome: 'Body Milk', categoria: 'outro', corpo: true }, []), 'nao_skincare');
  assertEquals(ehSkincare({ categoria: null }), false);
});

Deno.test('repetido ganha de "não é skincare" (o aviso certo é "já escaneou")', () => {
  assertEquals(avaliarProdutoCasa(ok('La Roche-Posay', 'Anthelios Airlicium FPS 70', { categoria: 'outro' }), [anthelios]), 'repetido');
});

Deno.test('pontos: +20 por produto, teto de 7 (+140)', () => {
  assertEquals(pontosDosProdutos(0), 0);
  assertEquals(pontosDosProdutos(1), 20);
  assertEquals(pontosDosProdutos(7), 140);
  assertEquals(pontosDosProdutos(10), 140);
  assertEquals(pontosDosProdutos(-3), 0);
});
