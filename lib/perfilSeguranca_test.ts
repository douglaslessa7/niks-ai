// Regra única do perfil (14/dez/2026): portão "Completar perfil", gravação sem vazio (item 5b),
// respostas do aparelho → conta (item 5a).
// Rodar: deno test --no-lock --no-config lib/perfilSeguranca_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  camposDasRespostas, decidirUsoDasRespostas, diferencaDePassos, lerFaltam, perfilIncompleto, perguntasQueFaltam,
  precisaCompletarPerfil, proximoPasso, semRespostasVazias, VALIDADE_RESPOSTAS_MS,
} from './perfilSeguranca.ts';

Deno.test('perfilIncompleto = regra da trava (sem gravidez E sem queixas)', () => {
  assert(perfilIncompleto({ pregnancy_status: null, concerns: [] }));
  assert(perfilIncompleto(null));
  assert(!perfilIncompleto({ pregnancy_status: 'none', concerns: [] }));
  assert(!perfilIncompleto({ pregnancy_status: null, concerns: ['Rugas'] }));
});

Deno.test('portão: sem gravidez abre, mesmo com queixas (as 551 contas)', () => {
  assert(precisaCompletarPerfil({ pregnancy_status: null, concerns: ['Rugas'] }));
  assert(precisaCompletarPerfil({ pregnancy_status: '', concerns: [] }));
  assert(!precisaCompletarPerfil({ pregnancy_status: 'trying', concerns: [] }));
});

Deno.test('perguntas que faltam: gravidez sempre; as outras só sem resposta', () => {
  assertEquals(perguntasQueFaltam({}), ['gravidez', 'tipoPele', 'queixas', 'idade', 'alergia', 'isotretinoina']);
  assertEquals(
    perguntasQueFaltam({ concerns: ['Rugas'], tipo_pele: 'Mista', idade: 30, allergy_type: 'none', isotretinoina: false }),
    ['gravidez'],
  );
  // isotretinoína "não" (false) é resposta
  assert(!perguntasQueFaltam({ isotretinoina: false }).includes('isotretinoina'));
});

Deno.test('5b: o upsert não leva resposta vazia (nunca apaga o que a conta tem)', () => {
  const r = semRespostasVazias({ pregnancy_status: null, concerns: [], nome: '', tipo_pele: 'Oleosa', isotretinoina: false, idade: 0 });
  assertEquals(r, { tipo_pele: 'Oleosa', isotretinoina: false, idade: 0 });
});

Deno.test('navegação: reação abre "qual ativo"; fim depois da última', () => {
  const f = lerFaltam('alergia,isotretinoina');
  assertEquals(f, ['gravidez', 'alergia', 'isotretinoina']);
  assertEquals(proximoPasso(f, 'gravidez', 'none'), 'alergia');
  assertEquals(proximoPasso(f, 'alergia', 'reaction'), 'alergiaQual');
  assertEquals(proximoPasso(f, 'alergia', 'none'), 'isotretinoina');
  assertEquals(proximoPasso(f, 'alergiaQual', 'retinol'), 'isotretinoina');
  assertEquals(proximoPasso(f, 'isotretinoina', 'nao'), 'fim');
  assertEquals(lerFaltam('lixo,,'), ['gravidez']);
});

Deno.test('colunas: só as perguntas feitas; descrição da alergia só com reação', () => {
  const o = { pregnancy_status: 'none', concerns: ['Manchas'], birthday: '27', allergy_type: 'sensitive', allergy_description: 'x', isotretinoina: 'nao', skin_type: 'Seca' };
  assertEquals(camposDasRespostas(o, ['gravidez', 'idade', 'alergia', 'isotretinoina']), {
    pregnancy_status: 'none', idade: 27, birthday: '27', allergy_type: 'sensitive', allergy_description: null, isotretinoina: false,
  });
});

Deno.test('5a: respostas do aparelho só vão para conta criada depois delas', () => {
  const agora = Date.parse('2026-12-14T20:00:00Z');
  const base = { respostasDesde: '2026-12-14T19:00:00Z', gravidezNoAparelho: 'none', gravidezNaConta: null, agora };
  assertEquals(decidirUsoDasRespostas({ ...base, contaCriadaEm: '2026-12-14T19:10:00Z' }), 'gravar');
  // conta mais antiga: pode ser de outra pessoa no aparelho → pergunta de novo
  assertEquals(decidirUsoDasRespostas({ ...base, contaCriadaEm: '2026-11-01T10:00:00Z' }), 'conta_mais_antiga');
  assertEquals(decidirUsoDasRespostas({ ...base, contaCriadaEm: undefined }), 'conta_mais_antiga');
  assertEquals(decidirUsoDasRespostas({ ...base, gravidezNaConta: 'pregnant', contaCriadaEm: '2026-12-14T19:10:00Z' }), 'conta_ja_tem');
  assertEquals(decidirUsoDasRespostas({ ...base, gravidezNoAparelho: null, contaCriadaEm: '2026-12-14T19:10:00Z' }), 'sem_gravidez_no_aparelho');
  assertEquals(decidirUsoDasRespostas({ ...base, respostasDesde: null, contaCriadaEm: '2026-12-14T19:10:00Z' }), 'sem_respostas');
  assertEquals(decidirUsoDasRespostas({
    ...base, respostasDesde: new Date(agora - VALIDADE_RESPOSTAS_MS - 1).toISOString(), contaCriadaEm: '2026-12-14T19:10:00Z',
  }), 'vencidas');
});

Deno.test('proposta: o que entra e o que sai, sem acento nem repetição', () => {
  const { entram, saem } = diferencaDePassos(
    ['Limpeza', 'Sérum de Retinol', 'Hidratante', 'Protetor solar', 'Limpeza'],
    ['limpeza ', 'Serum de Niacinamida', 'Hidratante', 'Protetor Solar'],
  );
  assertEquals(entram, ['Serum de Niacinamida']);
  assertEquals(saem, ['Sérum de Retinol']);
  assertEquals(diferencaDePassos(['A'], ['a']), { entram: [], saem: [] });
});
