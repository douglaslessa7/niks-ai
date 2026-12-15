// ─────────────────────────────────────────────────────────────────────────────
// Tutorial da Home v2 (1.72, 15/dez/2026) — substitui o tour de 6 paradas (`HomeCoachMarks`)
// e a 2ª parada do tutorial da Rotina ("Quer usar o que já tem em casa?").
//
//   · Balão 1 — 1ª entrada na Home depois do pós-compra (conta nova, armado como o tour antigo:
//     `homeTutorialPending`): só o cartão da rotina de hoje aceso. "Começar minha rotina da
//     {manhã|noite}" abre a sessão guiada daquele período; "Fazer depois" fecha.
//   · Balão 2 — na volta à Home depois do balão 1 (rotina feita, com a comemoração de sempre,
//     ou "Fazer depois"): "Quer que eu te lembre da rotina da {próximo período} às {hora}?".
//     O horário e a permissão de notificação já são pedidos no onboarding, então o balão só
//     confirma o lembrete (ou pede a permissão de novo a quem recusou) e oferece outro horário.
//   · Passeio do app (`PasseioV2`, 5 paradas, na Home), uma vez por pessoa, qualquer que seja a
//     resposta aos balões — no `fazer`, depois do balão do lembrete; no `conhecer`, na primeira vez
//     na Home depois do balão 1 ("Fazer depois", voltar no meio, ou o balão 3, que volta para a
//     Home); os balões 2 e 3 e a "Por que" esperam a aba Rotina. Cartão do skincare, carta do dia e as abas
//     Rotina, Produtos e Grupos. No `fazer`, "Entendi" abre a dica do 1º desafio (como o tour
//     antigo); no `conhecer`, não. Os tutoriais próprios de Produtos e Grupos seguem iguais.
//
// Cada balão aparece uma vez por pessoa: a resposta fica AQUI, no aparelho, por conta (sem
// migration). O "visto" da conta no servidor continua sendo `users.home_tutorial_seen_at`
// (gravado ao responder o balão 1), que impede o balão 1 de voltar em outro aparelho.
// ─────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Periodo } from './periodoSkincare';
export { proximoLembrete } from './periodoSkincare';

export type RespostaBalao = 'concluido' | 'pulado';
export type ModoRotina = 'casa' | 'misto' | 'zero';
/** `fazer`: casa, misto ou sem modo — o balão 1 abre a sessão. `conhecer`: zero (sem produtos
 *  ainda) — o balão 1 abre a aba Rotina e os balões 2 e 3 apresentam a rotina lá. */
export type Caminho = 'fazer' | 'conhecer';
export const caminhoDoModo = (modo: ModoRotina | null | undefined): Caminho => (modo === 'zero' ? 'conhecer' : 'fazer');
export const paradasDoCaminho = (c: Caminho) => (c === 'conhecer' ? 3 : 2);
type DaConta = {
  /** `tutorial_visto` já saiu para o balão (uma vez por pessoa). */
  visto1?: boolean;
  visto2?: boolean;
  visto3?: boolean;
  b1?: RespostaBalao;
  b2?: RespostaBalao;
  b3?: RespostaBalao;
  /** Gravado ao responder o balão 1: decide onde ficam os balões 2 e 3. */
  caminho?: Caminho;
  /** A tela "Por que essa rotina é sua" já abriu sozinha (uma vez por pessoa). */
  porQueVisto?: boolean;
  /** Passeio do app (5 paradas) respondido: "Entendi" ou "Pular". */
  tour?: RespostaBalao;
};

/** O que a Home publica para o balão (o balão é desenhado no layout, por cima da barra). */
export type InfoHome = {
  /** Período do cartão agora (04:00–17:00 manhã, senão noite). */
  periodo: Periodo;
  passos: number;
  amTime: number;
  pmTime: number;
  /** Rotina de hoje já feita, por período. */
  feitaAm: boolean;
  feitaPm: boolean;
  /** `users.modo_rotina` (ou o modo escolhido no atalho de dev). */
  modo: ModoRotina | null;
};

type Estado = {
  porConta: Record<string, DaConta>;
  /** Não persistidos: o estado da Home neste momento. */
  info: InfoHome | null;
  /** Home sem nada por cima ou a caminho (carta pendente, aviso de sequência, carregando). */
  homeLivre: boolean;
  /** Só `__DEV__`, não persistido: ensaio da 1ª entrada sem tocar no banco (ver `zerarContaDev`). */
  ensaioDev: boolean;
  /** Só `__DEV__`, não persistido: modo da rotina escolhido no atalho (no lugar do da conta). */
  modoDev: ModoRotina | null;
  /** Aba Rotina sem nada por cima e com os alvos dos balões 2 e 3 na tela. Não persistido. */
  rotinaLivre: boolean;
};

export const useTutorialHomeV2 = create<Estado>()(
  persist(
    (): Estado => ({ porConta: {}, info: null, homeLivre: false, ensaioDev: false, modoDev: null, rotinaLivre: false }),
    {
      name: 'tutorial-home-v2',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ porConta: s.porConta }),
    },
  ),
);

export function daConta(uid: string | null | undefined): DaConta {
  return (uid && useTutorialHomeV2.getState().porConta[uid]) || {};
}

export function marcarConta(uid: string, parcial: DaConta): void {
  useTutorialHomeV2.setState((s) => ({ porConta: { ...s.porConta, [uid]: { ...s.porConta[uid], ...parcial } } }));
}

export function publicarInfoHome(info: InfoHome | null): void {
  const atual = useTutorialHomeV2.getState().info;
  if (atual && info && JSON.stringify(atual) === JSON.stringify(info)) return;
  useTutorialHomeV2.setState({ info });
}

export function publicarHomeLivre(livre: boolean): void {
  if (useTutorialHomeV2.getState().homeLivre !== livre) useTutorialHomeV2.setState({ homeLivre: livre });
}

/** Quem já passou pelo balão 1 não vê a pergunta do tutorial da Rotina (a 2ª parada dele). */
export function viuBalao1(uid: string | null | undefined): boolean {
  return !!daConta(uid).b1;
}

export function publicarRotinaLivre(livre: boolean): void {
  if (useTutorialHomeV2.getState().rotinaLivre !== livre) useTutorialHomeV2.setState({ rotinaLivre: livre });
}

// O balão 2 do caminho `conhecer` deixa tocar no 1º passo: o toque passa para a aba Rotina,
// que abre a ficha como de costume.
let abrirPasso1: (() => void) | null = null;
export function aoTocarPasso1(fn: () => void): () => void {
  abrirPasso1 = fn;
  return () => { if (abrirPasso1 === fn) abrirPasso1 = null; };
}
export function tocarPasso1(): void { abrirPasso1?.(); }

/**
 * Só `__DEV__` (Perfil → "Primeira entrada (tutorial v2)"): esquece as respostas desta conta e
 * liga o ensaio, em que a Home ignora o `home_tutorial_seen_at` do servidor e o fim do balão 1
 * não grava nada nele. Nenhuma escrita no banco; vale até fechar o app.
 */
export function zerarContaDev(uid: string, modo: ModoRotina | null = null): void {
  useTutorialHomeV2.setState((s) => {
    const { [uid]: _fora, ...resto } = s.porConta;
    return { porConta: resto, ensaioDev: __DEV__, modoDev: __DEV__ ? modo : null };
  });
}

export function emEnsaioDev(): boolean {
  return __DEV__ && useTutorialHomeV2.getState().ensaioDev;
}
