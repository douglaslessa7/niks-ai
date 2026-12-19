// Motor da rotina v2 — monta o PerfilMotor a partir do scan + respostas do onboarding
// (ou da linha `users`, nas regenerações) + memórias do chat.

import type { AtivoId } from './ativos.ts'
import { doresDoScan, doresMarcadas } from './dores.ts'
import type { PerfilMotor } from './plano.ts'
import { ativosCortados, lerReacoes } from './reacoes.ts'

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export const GRAVIDEZ = ['pregnant', 'breastfeeding', 'trying']

// Mesmo vocabulário do ALLERGEN_KEYWORDS de recomendar-produtos (na dúvida, corta).
const ALERGIA_PARA_ATIVOS: [string[], AtivoId[]][] = [
  // Depois dos termos em português, os mesmos em inglês (descrição escrita em inglês).
  [['aha', 'bha', 'salicilico', 'glicolico', 'mandelico', 'lactico', 'latico', 'esfoliante', 'peeling', 'acido', 'salicylic', 'glycolic', 'mandelic', 'lactic', 'exfoliant', 'exfoliat', 'peel', 'acid'], ['aha', 'pha', 'salicilico']],
  [['retino', 'tretinoina', 'retinal', 'adapaleno', 'vitamina a', 'tretinoin', 'adapalene', 'vitamin a'], ['retinoide']],
  [['vitamina c', 'vit c', 'ascorbico', 'vitamin c', 'ascorbic'], ['vitc_pura', 'vitc_derivado']],
  [['niacinamida', 'niacin', 'vitamina b3', 'vitamin b3'], ['niacinamida']],
  [['peroxido', 'benzoila', 'peroxide', 'benzoyl'], ['peroxido']],
  [['azelaico', 'azelaic'], ['azelaico']],
]

// 23/nov/2026: a reação vale para o INGREDIENTE marcado; a família só sai em reação forte
// ou termo genérico ("ácidos"). Regra em reacoes.ts. O mapa acima ficou só como referência.
export function alergiaCorta(descricao: unknown): AtivoId[] {
  return ativosCortados(lerReacoes(descricao))
}

const ISOTRETINOINA = /(isotretino|roacutan|roaccutane|acnova|ciscutan|absorica|accutane)/

// 19/dez/2026: a memória que diz que ela PAROU ("parou de tomar isotretinoína", "não usa mais
// Roacutan") contava como "toma", só por citar o nome. Só sai a frase em que a parada é do
// PRÓPRIO remédio: "suspendeu o retinol por causa do Roacutan", "está terminando" e "parou de
// tomar todos os dias" seguem contando. Na dúvida, conta (só cuidados suaves).
const REMEDIO = String.raw`(?:isotretino\w*|roacutan|roaccutane|acnova|ciscutan|absorica|accutane)(?:\s+oral)?`
const NOME = String.raw`${REMEDIO}(?:\s*\(\s*${REMEDIO}\s*\))?`
const LIGACAO = String.raw`(?:\s+(?:de|do|da|o|a|com|ja|mais|usar|tomar|fazer|uso|tratamento|remedio|medicamento|taking|using|the|her|on|with|of|treatment|course))*\s+`
const PAROU = String.raw`(?:parou|parei|encerrou|encerrei|terminou|terminei|finalizou|finalizei|concluiu|conclui|interrompeu|interrompi|suspendeu|suspendi|deixou|deixei|largou|larguei|saiu|sai|stopped|finished|completed|quit)`
const NAO_USA = String.raw`(?:(?:nao(?:\s+(?:esta|estou|mais|ja))*\s+(?:usa|uso|usando|utiliza|utilizo|utilizando|toma|tomo|tomando|faz|faco|fazendo|em))|(?:(?:no longer|not|isn['’]?t)(?:\s+currently)?\s+(?:takes|taking|uses|using|on)))`
const FIM = String.raw`(?=\s*(?:$|[.;,)(])|\s+(?:no momento|atualmente|agora|hoje|mais|ha|faz|desde|recentemente|porque|e|em (?:\d|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)|anymore|currently|recently|right now|since|last|and|\d+ \w+ ago)(?![\w]))`
const SEM_NEGAR = String.raw`(?<!\b(?:nao|nunca|nem|se|quando|caso|not|never|if|when)\s)\b`
const PARADA = new RegExp([
  // "parou de tomar isotretinoína", "encerrou o tratamento com Roacutan"
  `${SEM_NEGAR}${PAROU}${LIGACAO}${NOME}${FIM}`,
  // "não usa mais isotretinoína", "não está tomando Roacutan no momento"
  String.raw`\b${NAO_USA}${LIGACAO}${NOME}${FIM}`,
  // "tratamento com isotretinoína encerrado"
  String.raw`\b${NOME}\s+(?:ja\s+)?(?:foi\s+)?(?:encerrad|finalizad|concluid|suspens|interrompid)[oa]\b`,
  // "usou isotretinoína e já parou", "tomava Roacutan, mas não toma mais"
  String.raw`\b(?:usou|usei|usava|tomou|tomei|tomava|fez|fiz|fazia)${LIGACAO}${NOME},?\s+(?:e|mas)\s+(?:ja\s+)?(?:${PAROU}(?:\s+o tratamento)?|nao (?:usa|toma|faz) mais)${FIM}`,
].join('|'), 'g')
const VOLTOU = /\b(voltou|voltei|retomou|retomei|recomec\w+|reinici\w+|temporari\w+|restarted|resumed)\b/

/** A memória diz que ela toma? Cita o remédio e não é só para contar que parou. */
export function memoriaDeIsotretinoina(valor: unknown): boolean {
  const v = norm(String(valor ?? ''))
  if (!ISOTRETINOINA.test(v)) return false
  return VOLTOU.test(v) || ISOTRETINOINA.test(v.replace(PARADA, ' '))
}

export function tomaIsotretinoina(onboarding: any, memorias: { type?: string; value?: string }[] = []): boolean {
  // Do app vem 'sim'/'nao' (pergunta do onboarding); da linha `users`, true/false.
  if (onboarding?.isotretinoina === true || onboarding?.isotretinoina === 'sim') return true
  return memorias.some((m) => memoriaDeIsotretinoina(m?.value))
}

/**
 * 01/dez/2026 (caso de suporte de 30/nov/2026): a rotina foi gerada com a linha `users` ainda SEM as respostas do
 * onboarding (a conclusão da compra tinha ficado para depois) e saiu retinol para quem estava
 * "tentando engravidar". Perfil incompleto = vale a opção mais segura (conta como gestante).
 * 14/dez/2026: incompleto = SEM RESPOSTA DE GRAVIDEZ (null ou vazio), mesmo com queixas — a mesma
 * regra do banco desde a migration 20261231310000 (`perfil_seguranca`) e do app
 * (`lib/perfilSeguranca.ts`). Antes: sem gravidez E sem queixas.
 */
export function perfilIncompleto(onboarding: any): boolean {
  return String(onboarding?.pregnancy_status ?? '').trim() === ''
}

export function perfilMotor(scan: any, onboarding: any, memorias: { type?: string; value?: string }[] = []): PerfilMotor {
  const barreira = String(scan?.barrier_status ?? '')
  return {
    marcadas: doresMarcadas(onboarding?.concerns, onboarding?.dor_principal),
    doScan: doresDoScan(scan),
    gravida: GRAVIDEZ.includes(String(onboarding?.pregnancy_status ?? '')) || perfilIncompleto(onboarding),
    isotretinoina: tomaIsotretinoina(onboarding, memorias),
    barreiraComprometida: barreira === 'comprometida' || barreira === 'severamente_comprometida',
    rosacea: scan?.rosacea?.present === true,
    alergiaCorta: alergiaCorta(onboarding?.allergy_description),
    amamentando: String(onboarding?.pregnancy_status ?? '') === 'breastfeeding',
  }
}
