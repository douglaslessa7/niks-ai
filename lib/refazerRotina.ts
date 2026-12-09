// ─────────────────────────────────────────────────────────────────────────────
// Refazer a Minha rotina a partir da estante (pedidos S1, S2 e S3 da build 1.68 para o
// servidor, `docs/em-aberto.md`). Usado pelo "Editar perfil" (item 5) e pelos botões
// "Montar minha rotina com o que eu tenho" / "Refazer minha rotina" (item 2).
//
// ⚠️ `REFAZER_NO_SERVIDOR` fica `false` até o servidor publicar S2 e S3. Desligado:
//   · `refazerRotina` nem chama a função e devolve `{ suportado: false }`;
//   · quem chama usa o caminho de reserva (lote com fotos; aviso de conferência no perfil).
// Ligado, mas o servidor responde sem `status` (versão antiga ignora `refazer_rotina` e
// devolve a recomendação de sempre): também `{ suportado: false }`, nunca um erro na tela.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from './supabase';
import { getAccessToken } from './sessionToken';
import { idioma } from './i18n';

export const REFAZER_NO_SERVIDOR = false;

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

export type MotivoRefazer = 'botao_rotina' | 'botao_estante' | 'perfil_menos_restritivo' | 'perfil';

export type PassoRefeito = {
  periodo: 'manha' | 'noite';
  ordem: number;
  nome: string;
  dias: string[] | null;
  produto: { colecao_id: string | null; produto_id: string | null; marca: string | null; nome: string | null } | null;
  da_estante: boolean;
  aviso_nivel: string | null;
  aviso_texto: string | null;
};
export type ItemSaiu = {
  nome: string;
  produto: { marca: string | null; nome: string | null } | null;
  motivo_codigo: string;
  motivo: string;
};
export type ResultadoRefazer = {
  status: 'proposta' | 'aplicada' | 'igual' | 'vazia';
  versao_id: string | null;
  usados: number;
  total: number;
  passos: PassoRefeito[];
  fora: { colecao_id: string; marca: string | null; nome: string | null; motivo: string }[];
  saiu: ItemSaiu[];
};

export type RespostaRefazer =
  | { suportado: false }
  | { suportado: true; ok: true; resultado: ResultadoRefazer }
  | { suportado: true; ok: false; erro: 'fora_do_gravador' | 'teto_do_dia' | 'sem_rotina_ideal' | 'rede'; proximoEm?: string | null };

const STATUS = new Set(['proposta', 'aplicada', 'igual', 'vazia']);
const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** S1: esta conta está no gravador único? Erro ou função que ainda não existe = não. */
export async function contaNoGravador(): Promise<boolean> {
  const { data, error } = await supabase.rpc('minha_conta_no_gravador');
  return !error && data === true;
}

/** S2/S3: monta a rotina pela estante. `modo: 'propor'` guarda como proposta; `'aplicar'` troca já. */
export async function refazerRotina(opts: {
  modo: 'propor' | 'aplicar';
  motivo: MotivoRefazer;
  baseEm?: string | null;
}): Promise<RespostaRefazer> {
  if (!REFAZER_NO_SERVIDOR) return { suportado: false };
  const token = await getAccessToken().catch(() => null);
  if (!token) return { suportado: true, ok: false, erro: 'rede' };
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/recomendar-produtos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        refazer_rotina: true, modo: opts.modo, motivo: opts.motivo, idioma,
        ...(opts.baseEm ? { base_em: opts.baseEm } : {}),
      }),
    });
  } catch {
    return { suportado: true, ok: false, erro: 'rede' };
  }
  const corpo = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!res.ok) {
    const erro = corpo?.erro;
    if (erro === 'fora_do_gravador' || erro === 'teto_do_dia' || erro === 'sem_rotina_ideal') {
      return { suportado: true, ok: false, erro, proximoEm: typeof corpo?.proximo_em === 'string' ? corpo.proximo_em : null };
    }
    return { suportado: true, ok: false, erro: 'rede' };
  }
  // Servidor antigo: devolve a recomendação de sempre, sem `status`.
  if (!corpo || typeof corpo.status !== 'string' || !STATUS.has(corpo.status)) return { suportado: false };
  return {
    suportado: true, ok: true,
    resultado: {
      status: corpo.status as ResultadoRefazer['status'],
      versao_id: typeof corpo.versao_id === 'string' ? corpo.versao_id : null,
      usados: typeof corpo.usados === 'number' ? corpo.usados : 0,
      total: typeof corpo.total === 'number' ? corpo.total : 0,
      passos: lista<PassoRefeito>(corpo.passos),
      fora: lista(corpo.fora),
      saiu: lista<ItemSaiu>(corpo.saiu),
    },
  };
}
