// ─────────────────────────────────────────────────────────────────────────────
// Tutorial da Home v2 (1.72, 15/dez/2026): os balões. As regras e onde fica cada coisa estão
// em `lib/tutorialHomeV2.ts`; o desenho (véu, recorte, balão) é o `BalaoAcao`. Todos são
// renderizados no `(app)/_layout.tsx`, depois da barra de abas.
//
// Dois caminhos, pelo `users.modo_rotina` (`caminhoDoModo`):
//   · `fazer` (casa, misto ou sem modo): balão 1 na Home abre a sessão guiada; balão 2 na Home
//     confirma o lembrete.
//   · `conhecer` (zero, ainda sem produtos): balão 1 na Home abre a aba Rotina; balão 2 aponta
//     o 1º passo (tocar nele abre a ficha); balão 3 aponta o "Iniciar skincare" e oferece o
//     lembrete; depois dele, volta para a Home.
// Depois, o passeio do app (`PasseioV2`, 5 paradas, na Home), uma vez por pessoa: no `fazer`,
// depois do balão do lembrete; no `conhecer`, na primeira vez na Home depois do balão 1, sem
// esperar os balões da Rotina (que continuam pendentes para a aba).
//
// Mixpanel (`qual: 'home_v2'`, `caminho`, `parada` 1–3, `paradas` 2 ou 3): `tutorial_visto`
// uma vez por pessoa e por balão; `tutorial_concluido` no botão principal (e no toque no passo,
// no balão 2 do `conhecer`); `tutorial_pulado` em "Fazer depois" / "Agora não";
// `tutorial_interrompido` se o balão sai da tela sem resposta (ele volta na próxima vez).
// Passeio: `qual: 'tour_v2'`, `caminho`, `parada` 1–5, `paradas: 5`; `tutorial_visto` a cada
// parada mostrada, `tutorial_pulado` com a parada em que saiu, `tutorial_concluido` no
// "Entendi", `tutorial_interrompido` se sumir sem resposta.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import BalaoAcao from './BalaoAcao';
import type { TutSpec } from './TutorialOverlay';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { emIngles, horaEn, t } from '../../lib/i18n';
import { useUserId } from '../../lib/currentUser';
import { requestPushPermission, savePushToken } from '../../lib/notifications';
import { syncRoutineReminders } from '../../lib/routineReminders';
import { haptics } from '../../lib/haptics';
import { preCarregarPorQue } from '../../lib/porQueRotina';
import { requestCoachMeasure } from '../../lib/coachMarks';
import { useEstadoCartas } from '../../lib/cartasServidor';
import { comecarDesafios } from '../../lib/missoes';
import { irPara } from '../../lib/navegar';
import {
  caminhoDoModo, daConta, emEnsaioDev, marcarConta, paradasDoCaminho, proximoLembrete, tocarPasso1,
  useTutorialHomeV2, type Caminho, type InfoHome, type RespostaBalao,
} from '../../lib/tutorialHomeV2';

const ALVO_HOME: TutSpec = { u: ['home-hero'], pad: 8, r: 28 };
const ALVO_PASSO1: TutSpec = { u: ['rot-passo1'], pad: 6, r: 22 };
const ALVO_INICIAR: TutSpec = { u: ['rot-iniciar'], pad: 6, r: 'pill' };
const MIN_POR_PASSO = 3; // a mesma conta do cartão da Home

type Parada = 1 | 2 | 3;
const CHAVE_VISTO = { 1: 'visto1', 2: 'visto2', 3: 'visto3' } as const;

/** "21h", "7h30" (pt) · "9:00 PM" (en). */
function fmtHora(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  if (emIngles) return horaEn(h, m);
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

const base = (caminho: Caminho, parada: Parada) => ({ qual: 'home_v2', caminho, parada, paradas: paradasDoCaminho(caminho) });

/** `tutorial_visto` uma vez por pessoa; `tutorial_interrompido` se sair sem resposta. */
function useMedicao(parada: Parada, caminho: Caminho, uid: string | null) {
  const respondeu = useRef(false);
  useEffect(() => {
    if (!uid) return;
    const chave = CHAVE_VISTO[parada];
    if (!daConta(uid)[chave]) {
      marcarConta(uid, { [chave]: true });
      trackFora('tutorial_visto', base(caminho, parada));
    }
  }, [uid, parada, caminho]);
  useEffect(() => () => {
    if (!respondeu.current) trackFora('tutorial_interrompido', base(caminho, parada));
  }, [parada, caminho]);
  return respondeu;
}

type Permissao = 'concedida' | 'negada' | 'ajustes';

/**
 * Garante a permissão de notificação: nunca pedida → pede; recusada e o iOS ainda deixa pedir →
 * pede de novo; o iOS não deixa mais → 'ajustes' (quem chama abre os Ajustes do app). `pedido`:
 * o pop-up do sistema apareceu agora. Não lança.
 */
async function permissaoDeLembrete(uid: string | null): Promise<{ permissao: Permissao; pedido: boolean }> {
  try {
    const atual = await Notifications.getPermissionsAsync();
    if (atual.status === 'granted') return { permissao: 'concedida', pedido: false };
    if (!atual.canAskAgain) return { permissao: 'ajustes', pedido: false };
    const token = await requestPushPermission('home_v2');
    if (token && uid) void savePushToken(uid, token);
    if (token) return { permissao: 'concedida', pedido: true };
    // Sem token (sem rede) a permissão pode ter sido dada mesmo assim.
    const ok = (await Notifications.getPermissionsAsync()).status === 'granted';
    return { permissao: ok ? 'concedida' : 'negada', pedido: true };
  } catch {
    return { permissao: 'negada', pedido: false };
  }
}

/**
 * Depois de responder "Sim, me lembra": com a permissão, agenda os lembretes diários da manhã e
 * da noite nos horários dela (`syncRoutineReminders`) — o de amanhã incluído; sem ela e sem como
 * pedir, abre os Ajustes do app.
 */
function aplicarLembrete(uid: string | null, permissao: Permissao) {
  if (permissao === 'ajustes') { void Linking.openSettings(); return; }
  if (permissao === 'negada') return;
  haptics.success();
  if (uid) void syncRoutineReminders(uid);
}

// ── Balão 1 (Home): "Sua pele dos sonhos começa hoje ✨" ────────────────────────
export function Balao1HomeV2({ info, onFim }: { info: InfoHome; onFim: () => void }) {
  const router = useRouter();
  const uid = useUserId();
  // O caminho fica fixo enquanto o balão está na tela.
  const [caminho] = useState<Caminho>(() => caminhoDoModo(info.modo));
  const respondeu = useMedicao(1, caminho, uid);
  const manha = info.periodo === 'am';
  const n = info.passos;
  const minutos = Math.max(n, 1) * MIN_POR_PASSO;
  const passos = n === 1 ? t('1 passo') : t('{{n}} passos', { n });
  const texto = caminho === 'conhecer'
    ? t('Montamos sua rotina com os produtos certos pra sua pele. Vem conhecer.')
    : n < 1
      ? (manha ? t('Sua rotina da manhã está pronta.') : t('Sua rotina da noite está pronta.'))
      : manha
        ? t('Sua rotina da manhã está pronta: {{passos}}, uns {{min}} minutos.', { passos, min: minutos })
        : t('Sua rotina da noite está pronta: {{passos}}, uns {{min}} minutos.', { passos, min: minutos });

  const responder = (r: 'concluido' | 'pulado') => {
    respondeu.current = true;
    if (uid) marcarConta(uid, { b1: r, caminho });
    trackFora(r === 'concluido' ? 'tutorial_concluido' : 'tutorial_pulado', { ...base(caminho, 1), periodo: info.periodo });
    onFim();
  };

  return (
    <BalaoAcao
      alvo={ALVO_HOME}
      titulo={t('Sua pele dos sonhos começa hoje ✨')}
      texto={texto}
      botao={caminho === 'conhecer'
        ? t('Conhecer minha rotina')
        : manha ? t('Começar minha rotina da manhã') : t('Começar minha rotina da noite')}
      onBotao={() => {
        responder('concluido');
        if (caminho === 'conhecer') {
          // A tela "Por que essa rotina é sua" vem logo em seguida: os dados já começam a vir.
          void preCarregarPorQue().catch(() => {});
          // A aba Rotina, sem iniciar a sessão: os balões 2 e 3 esperam por ela lá.
          router.push('/protocolo' as any);
          return;
        }
        // Direto na sessão guiada do período (`auto`: a lista de produtos já começa a sessão).
        router.push({
          pathname: '/skincare',
          params: { periodo: info.periodo, am: String(info.amTime), pm: String(info.pmTime), auto: '1' },
        } as any);
      }}
      links={[{ label: t('Fazer depois'), onPress: () => responder('pulado') }]}
    />
  );
}

// ── Balão 2 do caminho `fazer` (Home): "Quer que eu te lembre…?" ───────────────
// O horário e a permissão já vêm do onboarding: com a permissão dada, "Sim, me lembra" só
// confirma (reagenda os lembretes locais); sem ela, pede de novo — e, se o iOS não deixa mais
// pedir, abre os Ajustes. "Outro horário" leva ao Alarme.
export function Balao2HomeV2({ info }: { info: InfoHome }) {
  const router = useRouter();
  const uid = useUserId();
  const pronto = useRespiro();
  if (!pronto) return null;
  return <Balao2Conteudo info={info} uid={uid} irAlarme={() => router.push('/alarme' as any)} />;
}

/** Um respiro entre o balão anterior (ou a volta de outra tela) e o próximo. */
function useRespiro(ms = 700): boolean {
  const [pronto, setPronto] = useState(false);
  useEffect(() => { const id = setTimeout(() => setPronto(true), ms); return () => clearTimeout(id); }, [ms]);
  return pronto;
}

function Balao2Conteudo({ info, uid, irAlarme }: { info: InfoHome; uid: string | null; irAlarme: () => void }) {
  const respondeu = useMedicao(2, 'fazer', uid);
  // Congelado na abertura: o texto não muda com o relógio enquanto o balão está na tela.
  const [prox] = useState(() => proximoLembrete(info, new Date()));
  const hora = fmtHora(prox.minutos);

  const fechar = (evento: 'tutorial_concluido' | 'tutorial_pulado', extra: Record<string, unknown> = {}) => {
    respondeu.current = true;
    if (uid) marcarConta(uid, { b2: evento === 'tutorial_concluido' ? 'concluido' : 'pulado' });
    trackFora(evento, { ...base('fazer', 2), periodo: prox.periodo, ...extra });
  };

  return (
    <BalaoAcao
      alvo={ALVO_HOME}
      titulo={prox.periodo === 'am'
        ? t('Quer que eu te lembre da rotina da manhã às {{hora}}?', { hora })
        : t('Quer que eu te lembre da rotina da noite às {{hora}}?', { hora })}
      botao={t('Sim, me lembra')}
      onBotao={async () => {
        const { permissao, pedido } = await permissaoDeLembrete(uid);
        fechar('tutorial_concluido', { acao: 'lembrete', permissao, pedido });
        aplicarLembrete(uid, permissao);
      }}
      links={[
        { label: t('Outro horário'), onPress: () => { fechar('tutorial_concluido', { acao: 'outro_horario' }); irAlarme(); } },
        { label: t('Agora não'), onPress: () => fechar('tutorial_pulado') },
      ]}
    />
  );
}

// ── Balões 2 e 3 do caminho `conhecer` (aba Rotina) ─────────────────────────────
export function BalaoRotinaV2({ parada }: { parada: 2 | 3 }) {
  const pronto = useRespiro();
  if (!pronto) return null;
  return parada === 2 ? <BalaoPasso1 key="p2" /> : <BalaoIniciar key="p3" />;
}

function BalaoPasso1() {
  const uid = useUserId();
  const respondeu = useMedicao(2, 'conhecer', uid);
  const responder = (acao: 'proximo' | 'passo') => {
    respondeu.current = true;
    if (uid) marcarConta(uid, { b2: 'concluido' });
    trackFora('tutorial_concluido', { ...base('conhecer', 2), acao });
  };
  return (
    <BalaoAcao
      alvo={ALVO_PASSO1}
      texto={t('Cada passo tem um produto escolhido pra sua pele. Toque pra ver por que ele é ideal pra você.')}
      botao={t('Próximo')}
      onBotao={() => responder('proximo')}
      // Tocou no passo: abre a ficha como de costume; o balão 3 vem na volta à Rotina.
      onAlvo={() => { responder('passo'); tocarPasso1(); }}
    />
  );
}

function BalaoIniciar() {
  const uid = useUserId();
  const respondeu = useMedicao(3, 'conhecer', uid);
  const fechar = (evento: 'tutorial_concluido' | 'tutorial_pulado', extra: Record<string, unknown> = {}) => {
    respondeu.current = true;
    if (uid) marcarConta(uid, { b3: evento === 'tutorial_concluido' ? 'concluido' : 'pulado' });
    trackFora(evento, { ...base('conhecer', 3), ...extra });
    // O passeio do app acontece na Home (as duas primeiras paradas são dela): se ele ainda não
    // passou (ela veio direto do balão 1), volta para lá.
    if (!uid || !daConta(uid).tour) irPara('/home' as any);
  };
  return (
    <BalaoAcao
      alvo={ALVO_INICIAR}
      texto={t('Quando tiver seus produtos, é só tocar aqui pra começar. Quer que eu te lembre amanhã?')}
      botao={t('Sim, me lembra')}
      onBotao={async () => {
        const { permissao, pedido } = await permissaoDeLembrete(uid);
        fechar('tutorial_concluido', { acao: 'lembrete', permissao, pedido });
        aplicarLembrete(uid, permissao);
      }}
      links={[{ label: t('Agora não'), onPress: () => fechar('tutorial_pulado') }]}
    />
  );
}

// ── Passeio do app (Home, 5 paradas) ────────────────────────────────────────────
// Depois do balão do lembrete (`fazer`) ou do balão 3 (`conhecer`). Uma frase por parada,
// "Próximo" e "Pular" sempre, "Entendi" na última. Só apresenta: Produtos e Grupos continuam
// com o tutorial próprio na primeira visita.
type ParadaPasseio = { alvo: TutSpec; texto: string; textoPontos?: string };
const PASSEIO: ParadaPasseio[] = [
  { alvo: ALVO_HOME, texto: t('Aqui fica o seu skincare de hoje. Cada um vira NIKS Points e sobe o seu nível.') },
  {
    alvo: { u: ['home-carta'], pad: 4, r: 24 },
    texto: t('O primeiro skincare do dia libera uma carta pra raspar 🎁'),
    // Modo pontos (sem carta do dia).
    textoPontos: t('O primeiro skincare do dia vale até 50 NIKS Points.'),
  },
  { alvo: { u: ['nav-rotina'], pad: 2, r: 'pill' }, texto: t('Sua rotina da manhã e da noite, montada pra sua pele.') },
  { alvo: { u: ['nav-produtos'], pad: 2, r: 'pill' }, texto: t('Escaneie qualquer produto e veja se ele combina com a sua pele.') },
  { alvo: { u: ['nav-grupos'], pad: 2, r: 'pill' }, texto: t('Faça skincare junto com as amigas e veja quem já fez hoje.') },
];
const TOTAL_PASSEIO = PASSEIO.length;
const basePasseio = (caminho: Caminho, parada: number) => ({ qual: 'tour_v2', caminho, parada, paradas: TOTAL_PASSEIO });

export function PasseioV2() {
  const pronto = useRespiro();
  if (!pronto) return null;
  return <PasseioConteudo />;
}

function PasseioConteudo() {
  const uid = useUserId();
  const [caminho] = useState<Caminho>(() => daConta(uid).caminho ?? 'fazer');
  const { data: estado } = useEstadoCartas();
  const pontos = !!estado?.modo_pontos;
  const [i, setI] = useState(0);
  const parada = PASSEIO[i];
  const ultima = i === TOTAL_PASSEIO - 1;
  const respondeu = useRef(false);
  const atual = useRef(0);
  atual.current = i;

  // Mede todos os alvos já na abertura: o recorte desliza de um para o outro sem esperar.
  useEffect(() => { requestCoachMeasure(PASSEIO.flatMap((p) => p.alvo.u)); }, []);
  useEffect(() => { trackFora('tutorial_visto', basePasseio(caminho, i + 1)); }, [i, caminho]);
  useEffect(() => () => {
    if (!respondeu.current) trackFora('tutorial_interrompido', basePasseio(caminho, atual.current + 1));
  }, [caminho]);

  const terminar = (r: RespostaBalao) => {
    respondeu.current = true;
    trackFora(r === 'concluido' ? 'tutorial_concluido' : 'tutorial_pulado', basePasseio(caminho, atual.current + 1));
    if (uid) marcarConta(uid, { tour: r });
    // Caminho `fazer`: "Entendi" abre a dica do 1º desafio, como o tour antigo. `conhecer`: não.
    if (r === 'concluido' && caminho === 'fazer') void comecarDesafios({ ensaio: emEnsaioDev() });
  };

  const texto = useMemo(() => (pontos && parada.textoPontos) || parada.texto, [pontos, parada]);
  return (
    <BalaoAcao
      alvo={parada.alvo}
      contador={t('{{atual}} de {{total}}', { atual: i + 1, total: TOTAL_PASSEIO })}
      texto={texto}
      botao={ultima ? t('Entendi') : t('Próximo')}
      manterAberto={!ultima}
      onBotao={() => (ultima ? terminar('concluido') : setI((n) => Math.min(n + 1, TOTAL_PASSEIO - 1)))}
      links={[{ label: t('Pular'), onPress: () => terminar('pulado') }]}
    />
  );
}

/**
 * Para o layout: o que está pendente NA HOME para esta conta (assina o store). Depois de qualquer
 * resposta ao balão 1: no `fazer`, o balão do lembrete e depois o passeio; no `conhecer`, o
 * passeio direto — os balões 2 e 3 são da aba Rotina e esperam por ela (`useBalaoPendenteRotina`),
 * então "Fazer depois" ou voltar à Home no meio não seguram o passeio.
 */
export function useBalaoPendenteHome(uid: string | null): 'lembrete' | 'tour' | null {
  return useTutorialHomeV2((s) => {
    const c = (uid && s.porConta[uid]) || {};
    if (!c.b1) return null;
    if (c.caminho !== 'conhecer' && !c.b2) return 'lembrete';
    return !c.tour ? 'tour' : null;
  });
}

/** Para o layout: o balão do caminho `conhecer` que espera a aba Rotina (2 ou 3), ou nada. */
export function useBalaoPendenteRotina(uid: string | null): 2 | 3 | null {
  return useTutorialHomeV2((s) => {
    const c = (uid && s.porConta[uid]) || {};
    if (!c.b1 || c.caminho !== 'conhecer') return null;
    return !c.b2 ? 2 : !c.b3 ? 3 : null;
  });
}
