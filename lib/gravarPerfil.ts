// ─────────────────────────────────────────────────────────────────────────────
// Grava respostas do perfil numa conta que JÁ tem linha em `users` (15/dez/2026, 1.71 (2)).
//
// Por que `update` e não `upsert`: `users.email` é NOT NULL. Um `upsert` só com `id` e as respostas
// vira `INSERT … ON CONFLICT DO UPDATE`, e o Postgres confere o NOT NULL da linha nova ANTES de
// resolver o conflito: "null value in column "email" … violates not-null constraint". Foi assim
// que o "Completar perfil" da 1.70 nunca gravou (12 tentativas de uma conta em 15/dez).
//
// Sem linha em `users` (0 linhas atualizadas) é erro: quem chama decide (o portão pergunta de novo).
// Sem dependência do app (recebe o cliente), para o teste rodar contra um Postgres de verdade.
// ─────────────────────────────────────────────────────────────────────────────

type Resultado = { data: unknown[] | null; error: unknown };
export type ClientePerfil = {
  from(tabela: 'users'): {
    update(campos: Record<string, unknown>): {
      eq(coluna: 'id', valor: string): { select(colunas: 'id'): PromiseLike<Resultado> };
    };
  };
};

export async function gravarCamposDoPerfil(
  cliente: ClientePerfil,
  uid: string,
  campos: Record<string, unknown>,
): Promise<void> {
  const { data, error } = await cliente.from('users').update(campos).eq('id', uid).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('conta sem linha em users');
}
