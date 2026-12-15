// ─────────────────────────────────────────────────────────────────────────────
// "Por que essa rotina é sua" (1.72, 15/dez/2026, `app/(app)/por-que-rotina.tsx`): antes de ela
// usar a rotina, o app mostra como a montou. Tudo aqui é leitura; nenhuma escrita no banco.
//
//   · Hook: o primeiro nome, o tipo de pele (`users.tipo_pele`, senão o do último scan, como
//     `codigoTipoPele`) e as queixas do quiz (`users.concerns`).
//   · Um cartão por produto da Minha rotina (manhã e noite, sem repetir): textos da ficha
//     (`textosDoProduto`). Sem dado, o cartão mostra só o produto e o passo.
//   · Projeção: frases por queixa em 3 fases, sempre como expectativa ("costuma", "você pode
//     notar"), nunca promessa. Sem queixa reconhecida, as frases gerais.
//
// Quando aparece: `lib/tutorialHomeV2.ts` (`porQueVisto`, uma vez por pessoa) e a aba Rotina.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from './supabase';
import { getUserId, peekUserId } from './currentUser';
import { t } from './i18n';
import { codigoTipoPele } from './avisoProduto';
import { listarMinhaRotina, type Periodo } from './minhaRotina';
import { ROTULO_TIPO, tipoDoPasso } from './tipoPasso';
import { textosDoProduto, type LinhaPorque } from './fichaProduto';
import type { FaixaPreco } from './faixaPreco';
import { carregarBaseProdutos } from '../components/rotina/EscolherProdutoSheet';

export type CartaoProduto = {
  key: string;
  marca: string | null;
  nome: string | null;
  img: string | null;
  /** Nome do passo (ou o tipo dele); null = sem nome que não seja o do produto. */
  passo: string | null;
  periodos: Periodo[];
  paraQueServe: string | null;
  porque: LinhaPorque[];
  /** `produtos.faixa_preco` (só catálogo); null = sem selo. */
  faixa: FaixaPreco | null;
};

export type DadosPorQue = {
  /** Primeiro nome (`users.nome`), para o hook. */
  nome: string;
  tipoPele: string | null;
  queixas: string[];
  produtos: CartaoProduto[];
  amTime: number;
  pmTime: number;
};

const TIPO_ROTULO: Record<string, string> = {
  oleosa: 'Oleosa', seca: 'Seca', mista: 'Mista', normal: 'Normal',
};
export const rotuloTipoPele = (codigo: string | null) => (codigo && TIPO_ROTULO[codigo] ? t(TIPO_ROTULO[codigo]) : null);

const QUEIXAS_CONHECIDAS = new Set([
  'Acne/espinhas', 'Manchas', 'Cravos', 'Oleosidade', 'Rugas', 'Poros dilatados', 'Olheiras', 'Ressecamento', 'Textura irregular',
]);

const minutos = (v: unknown, padrao: number) => {
  const m = typeof v === 'string' ? v.match(/^(\d{1,2}):(\d{2})/) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : padrao;
};
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()) : []);

function nomeDoPassoSemProduto(nome: string | null, ingrediente: string | null): string | null {
  const n = (nome ?? '').trim();
  if (n) return n;
  const tipo = tipoDoPasso('', ingrediente ?? '');
  return tipo ? t(ROTULO_TIPO[tipo]) : null;
}

async function buscarPorQue(): Promise<DadosPorQue> {
  const uid = await getUserId();
  if (!uid) throw new Error('sem sessão');
  const [{ data: u }, { data: sc }, rotina, base] = await Promise.all([
    supabase.from('users').select('nome, concerns, tipo_pele, rotina_manha_horario, rotina_noite_horario').eq('id', uid).maybeSingle(),
    supabase.from('skin_scans').select('full_result').eq('user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    listarMinhaRotina(uid),
    carregarBaseProdutos(uid),
  ]);
  const r: any = sc?.full_result ?? null;
  const tipoPele = codigoTipoPele(u?.tipo_pele, r ? { sebaceo: r.skin_type_sebaceous ?? null, detectado: r.skin_type_detected ?? null } : null);
  const queixas = textos(u?.concerns).filter((c) => QUEIXAS_CONHECIDAS.has(c));

  // Um cartão por produto (o mesmo produto de manhã e de noite vira um cartão só).
  const porChave = new Map<string, CartaoProduto>();
  for (const periodo of ['am', 'pm'] as const) {
    for (const passo of rotina[periodo]) {
      const p = passo.produto;
      if (!p) continue;
      const key = `${p.origem}:${p.id}`;
      const ja = porChave.get(key);
      if (ja) { if (!ja.periodos.includes(periodo)) ja.periodos.push(periodo); continue; }
      let txt: { paraQueServe: string | null; porque: LinhaPorque[]; faixa: FaixaPreco | null } = { paraQueServe: null, porque: [], faixa: null };
      try { txt = textosDoProduto(base, passo, p); } catch { /* sem textos: só o produto */ }
      porChave.set(key, {
        key, marca: p.marca, nome: p.nome, img: p.recorteUrl ?? p.imagemUrl ?? null,
        passo: nomeDoPassoSemProduto(passo.nome, passo.ingrediente), periodos: [periodo], ...txt,
      });
    }
  }

  return {
    nome: String(u?.nome ?? '').trim().split(/\s+/)[0] ?? '',
    tipoPele, queixas, produtos: [...porChave.values()],
    amTime: minutos(u?.rotina_manha_horario, 7 * 60),
    pmTime: minutos(u?.rotina_noite_horario, 21 * 60),
  };
}

// ── Cache e pré-carga ───────────────────────────────────────────────────────────
// A tela abre já animando: quem vai abri-la (balão 1 do "conhecer", a aba Rotina com a tela
// pendente, o link) chama `preCarregarPorQue()` antes, e a tela lê o resultado na hora com
// `porQueNaMao()`. Vale 2 min por conta; uma falha não fica guardada.
const VALE_MS = 2 * 60 * 1000;
let cache: { uid: string; at: number; p: Promise<DadosPorQue>; v: DadosPorQue | null } | null = null;

export function preCarregarPorQue(): Promise<DadosPorQue> {
  const uid = peekUserId();
  if (cache && cache.uid === uid && Date.now() - cache.at < VALE_MS) return cache.p;
  const entrada = { uid: uid ?? '', at: Date.now(), p: null as unknown as Promise<DadosPorQue>, v: null as DadosPorQue | null };
  entrada.p = buscarPorQue().then(
    (v) => { entrada.v = v; return v; },
    (e) => { if (cache === entrada) cache = null; throw e; },
  );
  cache = entrada;
  return entrada.p;
}

export const carregarPorQue = preCarregarPorQue;

/** O resultado já carregado desta conta (sem esperar), ou null. */
export function porQueNaMao(): DadosPorQue | null {
  const uid = peekUserId();
  return cache && cache.uid === (uid ?? '') && Date.now() - cache.at < VALE_MS ? cache.v : null;
}

// ── Projeção: "O que esperar com uso diário" ────────────────────────────────────
export type Fase = 'semanas' | 'mes' | 'meses';
export const FASES: { fase: Fase; titulo: () => string }[] = [
  { fase: 'semanas', titulo: () => t('Primeiras semanas') },
  { fase: 'mes', titulo: () => t('Em 1 mês') },
  { fase: 'meses', titulo: () => t('De 2 a 3 meses') },
];

const PROJECAO: Record<string, Record<Fase, () => string>> = {
  'Acne/espinhas': {
    semanas: () => t('Você pode notar as espinhas menos vermelhas e inflamadas.'),
    mes: () => t('Espinhas novas costumam aparecer com menos frequência.'),
    meses: () => t('A pele tende a ficar mais calma, e as marcas, mais leves.'),
  },
  Manchas: {
    semanas: () => t('A pele costuma ganhar viço e ficar mais uniforme.'),
    mes: () => t('Você pode notar o tom da pele mais uniforme.'),
    meses: () => t('Com protetor todo dia, as manchas costumam ficar mais claras.'),
  },
  Cravos: {
    semanas: () => t('A pele costuma ficar mais limpa ao toque.'),
    mes: () => t('Você pode notar menos cravos novos.'),
    meses: () => t('Os poros tendem a ficar mais livres.'),
  },
  Oleosidade: {
    semanas: () => t('O brilho ao longo do dia costuma diminuir.'),
    mes: () => t('Você pode notar a pele mais equilibrada.'),
    meses: () => t('O brilho tende a ficar sob controle, sem ressecar.'),
  },
  Rugas: {
    semanas: () => t('A pele costuma ficar mais hidratada e macia.'),
    mes: () => t('Você pode notar a pele com mais viço.'),
    meses: () => t('As linhas finas tendem a ficar mais suaves.'),
  },
  'Poros dilatados': {
    semanas: () => t('A pele costuma ficar mais lisa ao toque.'),
    mes: () => t('Você pode notar os poros menos aparentes.'),
    meses: () => t('A textura tende a ficar mais uniforme.'),
  },
  Olheiras: {
    semanas: () => t('A área dos olhos costuma ficar mais hidratada.'),
    mes: () => t('Você pode notar o olhar mais descansado.'),
    meses: () => t('As olheiras tendem a ficar mais suaves.'),
  },
  Ressecamento: {
    semanas: () => t('A pele costuma parar de repuxar.'),
    mes: () => t('Você pode notar menos descamação.'),
    meses: () => t('A pele tende a ficar hidratada por mais tempo.'),
  },
  'Textura irregular': {
    semanas: () => t('A pele costuma ficar mais macia ao toque.'),
    mes: () => t('Você pode notar a superfície mais lisa.'),
    meses: () => t('A textura tende a ficar mais uniforme.'),
  },
};
const PROJECAO_GERAL: Record<Fase, () => string> = {
  semanas: () => t('A pele costuma se adaptar à rotina e ficar mais confortável.'),
  mes: () => t('Você pode notar a pele mais equilibrada e com mais viço.'),
  meses: () => t('Com constância, a pele tende a ficar mais saudável e uniforme.'),
};

/** Até 2 frases por fase: as das 2 primeiras queixas dela; sem queixa, a geral. */
export function projecao(queixas: string[]): Record<Fase, string[]> {
  const delas = queixas.filter((q) => PROJECAO[q]).slice(0, 2);
  const de = (f: Fase) => (delas.length ? delas.map((q) => PROJECAO[q][f]()) : [PROJECAO_GERAL[f]()]);
  return { semanas: de('semanas'), mes: de('mes'), meses: de('meses') };
}
