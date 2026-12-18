// ─────────────────────────────────────────────────────────────────────────────
// Falha da Adapty (modo observador) → evento `adapty_falhou` no Mixpanel (1.72).
//
// Sem React Native de propósito (testado em lib/adaptyFalha_test.ts). Quem liga ao Mixpanel
// é lib/adapty.ts, passando o `trackFora`.
//
// - No máximo UM evento por etapa por abertura do app (o Set vive enquanto o JS vive).
// - Só metadados: etapa, motivo, código da Adapty, começo da mensagem sem e-mail nem id.
//   Plataforma e versão do app já vão em todo evento (super properties `platform` e
//   `app_version`, lib/mixpanel/mixpanelClient.ts).
// - Nunca lança: falhar ao avisar não pode virar outra falha.
// ─────────────────────────────────────────────────────────────────────────────

export type EtapaAdapty = 'carregar' | 'ativar' | 'identificar' | 'sair' | 'reportar_compra';
export type MotivoFalha = 'erro' | 'tempo' | 'modulo_ausente' | 'chave_invalida';

export type PropsFalhaAdapty = {
  etapa: EtapaAdapty;
  motivo: MotivoFalha;
  codigo: number | string | null;
  mensagem: string | null;
  ms: number | null;
};

type Enviar = (evento: string, props: PropsFalhaAdapty) => void;

const MAX_MENSAGEM = 200;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
// Id longo de transação/perfil (só dígitos ou hex com 16+ caracteres).
const ID_LONGO = /\b[0-9a-f]{16,}\b|\b\d{10,}\b/gi;

/** Começo da mensagem do erro, sem e-mail, UUID nem id longo. */
export function limparMensagem(texto: unknown): string | null {
  if (typeof texto !== 'string' || !texto.trim()) return null;
  const limpo = texto
    .replace(EMAIL, '[email]')
    .replace(UUID, '[id]')
    .replace(ID_LONGO, '[id]')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.slice(0, MAX_MENSAGEM);
}

/** Código e mensagem de um erro da Adapty (`adaptyCode`, `message`, `detail`) ou de um Error comum. */
export function descreverErro(erro: unknown): { codigo: number | string | null; mensagem: string | null } {
  if (erro && typeof erro === 'object') {
    const e = erro as { adaptyCode?: unknown; code?: unknown; message?: unknown; detail?: unknown };
    const bruto = e.adaptyCode ?? e.code;
    const codigo = typeof bruto === 'number' || typeof bruto === 'string' ? bruto : null;
    const texto = [e.message, e.detail].filter((x) => typeof x === 'string' && x).join(' | ');
    return { codigo, mensagem: limparMensagem(texto) };
  }
  return { codigo: null, mensagem: limparMensagem(typeof erro === 'string' ? erro : null) };
}

/**
 * A chave pública do SDK tem o formato que o próprio SDK confere com `assert` (começa com
 * `public_live` e tem 41+ caracteres). Em build Debug, chave fora disso DERRUBA o app no
 * nativo (visto no simulador em 18/dez/2026); por isso conferimos antes de chamar.
 */
export function chaveAdaptyValida(chave: string): boolean {
  const c = chave.trim();
  return c.startsWith('public_live') && c.length >= 41;
}

/** Cria o "avisar" com a trava de uma vez por etapa. */
export function criarAvisoFalha(enviar: Enviar) {
  const avisadas = new Set<EtapaAdapty>();
  return function avisar(etapa: EtapaAdapty, motivo: MotivoFalha, erro?: unknown, ms?: number): boolean {
    if (avisadas.has(etapa)) return false;
    avisadas.add(etapa);
    try {
      const { codigo, mensagem } = motivo === 'erro' ? descreverErro(erro) : { codigo: null, mensagem: null };
      enviar('adapty_falhou', { etapa, motivo, codigo, mensagem, ms: typeof ms === 'number' ? Math.round(ms) : null });
    } catch {
      // avisar nunca derruba nada
    }
    return true;
  };
}
