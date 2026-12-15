import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, InteractionManager, BackHandler, Platform } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { usePlacement, useSuperwallEvents } from 'expo-superwall';
import type { PaywallResult } from 'expo-superwall';
import Superwall from 'expo-superwall/compat';
import { syncSuperwallAttributes } from '@virex-tech/paywallo-sdk';
import { supabase } from '../../lib/supabase';
import { useAppStore } from '../../store/onboarding';
import { useMixpanel } from '../../lib/mixpanel/MixpanelProvider';
import { enviarCompraConfirmada } from '../../lib/mixpanel/compraConfirmada';
import {
  armSuppressReapresentar,
  consumeNextPlacement,
  decidirAbandonoDaCompra,
  decidirAoFechar,
  decidirPaywallNaoApareceu,
  ehDownsell,
  falhasAoApresentar,
  falhouAoCarregar,
  INICIO_DO_POS_COMPRA,
  MAX_FALHAS_SEGUIDAS,
  placementDeReferencia,
  registrarFalha,
  requestDownsell,
  subscribeDownsellRequest,
} from '../../lib/paywallFlow';
import { avisarTransferenciaFalhou, confirmarPremiumDetalhado, ensureAnonymousRevenueCat, type ResultadoPortao } from '../../lib/subscriptionGate';
import { pwDecisao } from '../../lib/paywallDebug';
import { forcarPaywallDev } from '../../lib/devReset';
import { PULAR_PAYWALL } from '../../lib/devPaywall';
import { attributeCouponIfAny } from '../../lib/couponAttribution';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { OB, ObPillButton } from '../../components/onboarding/kit';
import { iniciarAnaliseCompleta } from '../../lib/onboardingPrefetch';
import { atualizarCompraPendente, registrarCompraPendente } from '../../lib/compraPendente';
import { lerCodigoGrupo } from '../../lib/convidada';
import { assinaturaDoAppleId, compraRecenteNoServidor, conferirPortao } from '../../lib/assinaturaServidor';
import { deveriaPerguntar } from '../../lib/regraCompra';
import { marcarCompraNestaSessao } from '../../lib/sinalCompra';
import { registrarAceiteNaCompra } from '../../lib/aceiteTermos';
import { aoCompraAprovadaDepois } from '../../lib/compraFalhou';
import PerguntaAssinatura, { PERGUNTA_ASSINATURA_LIGADA } from '../../components/assinatura/PerguntaAssinatura';
import ConfirmandoPagamento from '../../components/assinatura/ConfirmandoPagamento';
import { deveEsperarServidor, esperarConfirmacao, type Confirmando } from '../../lib/esperaCompra';

// 1ª tela depois da compra confirmada: o pós-compra v2 (lib/posCompraV2.ts, 26/nov/2026). A
// mesma para todas, inclusive a convidada que paga (no paywall dela ou no downsell).
const inicioDasBoasVindas = (): string => INICIO_DO_POS_COMPRA;

// Compra confirmada (06/nov/2026): a análise completa e a rotina só rodam a partir daqui.
// Se há um scan do onboarding na memória, guarda a foto e o estado no aparelho (para o app
// poder fechar até a conta ficar pronta — `lib/compraPendente.ts`) e dispara a análise.
// Devolve se havia onboarding (→ a tela de espera salva tudo na conta).
async function liberarAnaliseCompleta(): Promise<boolean> {
  const s = useAppStore.getState();
  if (s.scanSource !== 'onboarding' || !s.skinImageBase64) return false;
  await registrarCompraPendente();
  iniciarAnaliseCompleta();
  return true;
}

// Compra que o aparelho não confirma (correção 2b, 26/nov/2026): regra e laço em
// lib/esperaCompra.ts (o mesmo do cadeado da convidada). Não confirmou em 30 s → "Restaurar
// compra" e "Voltar aos planos". Eventos: `compra_sem_confirmacao` (o portão não confirmou na
// hora) e `compra_confirmada` (de onde veio a confirmação).
type DadosDaCompra = { paywall: string | null; produto: string | null };

/** Propriedades dos eventos de compra a partir do resultado do portão. */
function propsDoPortao(r: ResultadoPortao) {
  const ult = r.tentativas[r.tentativas.length - 1];
  return {
    com_sessao: r.com_sessao,
    tentativas: r.tentativas.length,
    ms_total: r.ms_total,
    ms_por_tentativa: r.tentativas.map((x) => x.ms),
    superwall_status: r.tentativas.map((x) => x.superwall ?? 'sem_resposta'),
    servidor: ult?.servidor ?? null,
    rc_assinante: ult?.rc_assinante ?? null,
    rc_ambiente: ult?.rc_ambiente ?? null,
    rc_produto: ult?.rc_produto ?? null,
    outra_conta: r.tentativas.some((x) => x.outra_conta),
    transferencia_falhou: r.tentativas.some((x) => x.transferencia_falhou),
  };
}

// Paywall sem resposta (onSkip / onError / register que lança / página que não carregou)
// MAX_FALHAS_SEGUIDAS vezes seguidas (lib/paywallFlow.ts): para de pedir em ciclo e mostra
// "Tentar de novo". Nunca o cadastro.

export default function PaywallSoft() {
  const router = useRouter();
  // Android: o voltar do sistema não faz nada nesta tela, como no iPhone (o onboarding não tem o
  // gesto de voltar). Sem isso, o voltar tirava o paywall de cima e podia levar para fora dele.
  // Só vale com a tela em foco. O paywall do Superwall abre por cima, numa tela nativa própria, e
  // trata o próprio voltar; a ideia é que ele conte como fechar (o caminho do X: downsell e depois
  // o paywall de novo). Conferir na primeira build do Android.
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []));
  const hasRegistered = useRef(false);
  const { track } = useMixpanel();
  const setSubscriptionVerified = useAppStore((s) => s.setSubscriptionVerified);
  const falhasRef = useRef(0);
  // A última abertura fechou porque a página não carregou (`webViewFailedToLoad`): o próximo
  // `onPresent` não zera `falhasRef` (senão o limite nunca chega — loop de 01/dez/2026).
  const falhouAoCarregarRef = useRef(false);
  const [semPaywall, setSemPaywall] = useState(false);
  // Assinatura no Apple ID que não é desta conta: pergunta antes de usar (lib/regraCompra.ts).
  const [pergunta, setPergunta] = useState(false);
  // Convite válido no onboarding, ainda sem conta: paywall da convidada, com X e sem downsell.
  const grupoConvite = useRef<string | null>(null);
  // 28/nov/2026: o downsell que a convidada já pediu nesta tela. Daí em diante ele é a base
  // dela (fechar → cadastro de convidada; nunca volta ao `paywall_convidada`).
  const downsellDaConvidada = useRef<string | null>(null);
  const ehConvidada = () => grupoConvite.current !== null;
  const placementBase = () => placementDeReferencia({ convidada: ehConvidada(), downsellDaConvidada: downsellDaConvidada.current });
  // Último placement pedido (vai nos eventos de compra).
  const ultimoPlacement = useRef<string | null>(null);
  const [confirmando, setConfirmando] = useState<Confirmando>(null);
  const telaViva = useRef(true);
  useEffect(() => () => { telaViva.current = false; }, []);

  // `paywall_viewed` saiu daqui (disparava a CADA render desta tela): agora sai uma vez por
  // abertura real do paywall, com placement e paywall_id, em lib/mixpanel/superwallBridge.tsx.

  // Pede um placement ao Superwall. Paywallo: atributos de anúncio ANTES de todo
  // registerPlacement (nunca lança, segura no máx. 1,5 s — ver "Paywallo" no README).
  // `isCancelled`: o blur da tela não alcança um sync já em voo.
  const present = async (placement: string, motivo: string, isCancelled?: () => boolean) => {
    // Marca ANTES da espera do Paywallo: um fechamento nesse meio-tempo já vê o downsell pedido.
    if (ehConvidada() && ehDownsell(placement)) downsellDaConvidada.current = placement;
    await syncSuperwallAttributes({ timeoutMs: 1500 });
    if (isCancelled?.()) return;
    try {
      if (placement === 'paywall_convidada') track('convidada_paywall_aberto', { origem: 'onboarding' });
      ultimoPlacement.current = placement;
      await registerPlacement({ placement });
    } catch (e) {
      void paywallNaoApareceu(placementBase(), `registerPlacement(${placement}) lançou`);
    }
  };

  // Fail closed para "o paywall não apareceu": pede de novo; depois de
  // MAX_FALHAS_SEGUIDAS para e mostra "Tentar de novo". NUNCA consulta o RevenueCat
  // para liberar — o cadastro só abre por compra/restauração confirmada.
  const paywallNaoApareceu = async (placement: string, motivo: string) => {
    if (await convidadaSemDownsell(motivo)) return;
    const f = registrarFalha(falhasRef.current);
    falhasRef.current = f.falhas;
    if (f.parar) {
      await pwDecisao(motivo, 'PARADO em "Não conseguimos carregar agora"', 'parado',
        `O paywall não apareceu ${MAX_FALHAS_SEGUIDAS}x seguidas. Nunca libera o cadastro.`);
      setSemPaywall(true);
      return;
    }
    await pwDecisao(motivo, `PAYWALL de novo (${placement})`, 'paywall',
      motivo.includes('NoAudienceMatch')
        ? 'O Superwall não mostrou este paywall porque a campanha só aparece para quem ele vê SEM assinatura no Apple ID (downsell e cupom). Confira "Superwall vê".'
        : undefined);
    setTimeout(() => { void present(placement, motivo); }, 600);
  };

  // Convidada (28/nov/2026): o downsell não apareceu (sem público no Superwall, erro). Ela já
  // recusou o paywall dela, então segue como antes do downsell existir: cadastro de convidada.
  // Nunca reabre o `paywall_convidada` em ciclo. Fora desse caso, devolve false.
  const convidadaSemDownsell = async (motivo: string): Promise<boolean> => {
    const convidadaViuDownsell = downsellDaConvidada.current !== null;
    if (decidirPaywallNaoApareceu({ convidada: ehConvidada(), convidadaViuDownsell }) !== 'cadastro_convidada') return false;
    // `motivo` (ex.: `onSkip(NoAudienceMatch)`): o Superwall só mostra os downsells para quem ele
    // vê SEM assinatura no Apple ID — no TestFlight, uma compra sandbox antiga basta para pular.
    track('convidada_paywall_fechado', { origem: 'onboarding', etapa: 'downsell_nao_apareceu', motivo, placement: downsellDaConvidada.current });
    await pwDecisao(motivo, 'CADASTRO da convidada (o downsell não apareceu)', 'cadastro',
      `Placement pedido: ${downsellDaConvidada.current}. Ela já tinha recusado o paywall_convidada.`);
    irAoCadastroDaConvidada();
    return true;
  };

  // Cadastro de convidada, uma vez só (dois callbacks seguidos não empilham a tela).
  const foiAoCadastro = useRef(false);
  const irAoCadastroDaConvidada = () => {
    if (foiAoCadastro.current || !telaViva.current) return;
    foiAoCadastro.current = true;
    router.replace('/(onboarding)/signup');
  };

  // Compra ou restauração dentro do paywall: SÓ aqui o RevenueCat é consultado
  // para liberar. Confirmou o `premium` → cadastro (nova usuária) ou home (já tem
  // conta). Não confirmou → paywall de novo (ela pode tocar em "Restaurar compra").
  // `naTelaDeFalha`: veio do "Restaurar compra" da tela "Ainda não recebemos a confirmação".
  const confirmarESeguir = async (tipo: 'purchased' | 'restored', compra: DadosDaCompra = { paywall: null, produto: null }, naTelaDeFalha = false) => {
    // Comprou ou restaurou neste aparelho: a compra que estiver em outra conta vem para esta.
    let transferenciaFalhou = false;
    const transferencia = {
      transferir: tipo === 'restored' ? 'restaurar' as const : 'compra' as const,
      onTransferenciaFalhou: () => { transferenciaFalhou = true; },
    };
    const dadosEvento = { tipo, paywall: compra.paywall, placement: ultimoPlacement.current, produto: compra.produto };
    let r = await confirmarPremiumDetalhado({ source: 'sync', attempts: 3, label: `paywall:${tipo}`, ...transferencia });
    // "Restaurar compra" que o sync não resolveu: aí sim o restore do RevenueCat
    // (foi ela quem pediu para restaurar).
    if (!r.ok && tipo === 'restored' && !transferenciaFalhou) {
      r = await confirmarPremiumDetalhado({ source: 'restore', label: 'paywall:restored', ...transferencia });
    }
    let ok = r.ok;
    let fonte: string | null = r.fonte;
    if (!ok) track('compra_sem_confirmacao', { ...dadosEvento, ...propsDoPortao(r) });
    // 2b: comprou, o aparelho não confirmou e a compra não é de outra conta → espera o servidor.
    if (!ok && deveEsperarServidor({ tipo, transferenciaFalhou, outraConta: r.tentativas.some((x) => x.outra_conta) })) {
      const espera = await esperarConfirmacaoDoServidor();
      if (espera.ok) {
        ok = true;
        fonte = espera.fonte;
      } else {
        if (!telaViva.current) return;
        track('compra_confirmacao_esgotada', { ...dadosEvento, ms_espera: espera.ms, consultas: espera.consultas, servidor_respondeu: espera.servidorRespondeu });
        await pwDecisao(`onDismiss(${tipo})`, 'CONFIRMANDO — sem confirmação em 30 s', 'parado',
          'O Superwall disse "comprou", mas nem o aparelho nem o servidor confirmaram. Mostra "Restaurar compra" e "Voltar aos planos".');
        setConfirmando('falhou');
        return;
      }
    }
    if (ok) enviarCompraConfirmada({ ...dadosEvento, fonte, tentativas: r.tentativas.length, ms_total: r.ms_total }, track);
    // "Restaurar compra" da tela de falha que não confirmou (1.68 (2), 10/dez/2026): volta para
    // ela. Abrir o paywall aqui não mostrava nada — o Superwall não mostra paywall para quem já
    // assina no Apple ID — e o botão parecia não fazer nada.
    if (!ok && naTelaDeFalha) {
      track('compra_confirmacao_restaurar_falhou', { ...propsDoPortao(r) });
      if (transferenciaFalhou) await avisarTransferenciaFalhou();
      if (telaViva.current) setConfirmando('falhou');
      return;
    }
    if (!ok) {
      await pwDecisao(`onDismiss(${tipo})`, 'PAYWALL de novo (paywall_onboarding)', 'paywall',
        'O Superwall disse que houve compra/restauração, mas o RevenueCat não confirmou o premium.');
      if (transferenciaFalhou) await avisarTransferenciaFalhou();
      void present(placementBase(), `${tipo}_sem_premium`);
      return;
    }
    setConfirmando(null);
    // Sinal explícito para o cadastro e as boas-vindas: SÓ aqui (purchased/restored confirmado).
    await marcarCompraNestaSessao(tipo === 'restored' ? 'restaurar' : 'compra');
    // 1.64: o paywall mostra a frase dos Termos — compra com conta logada registra o aceite.
    if (tipo === 'purchased') await registrarAceiteNaCompra();
    const comOnboarding = await liberarAnaliseCompleta();
    const { data: { session } } = await supabase.auth.getSession();
    await pwDecisao(`onDismiss(${tipo})`, session?.user ? 'HOME (já tinha conta)' : 'CADASTRO', session?.user ? 'home' : 'cadastro',
      tipo === 'restored'
        ? 'Ela tocou em "Restaurar compra" e o RevenueCat confirmou o premium.'
        : 'O Superwall devolveu "comprou" e o RevenueCat confirmou o premium.');
    if (session?.user) {
      // Já tem conta (reengajamento): o RevenueCat já está logado nesta conta (o
      // guard do (app)/_layout fez o loginRevenueCat antes de mandar para cá), então
      // a confirmação vale para ela. Não passa pelo signup → atribui o cupom aqui.
      setSubscriptionVerified(true);
      attributeCouponIfAny(session.user.id);
      if (comOnboarding) {
        // 1.64: fez o onboarding já logada (conta do "Entrar", `lib/onboardingObrigatorio.ts`):
        // as boas-vindas, como quem começou do zero; no fim, em vez do cadastro, a tela de
        // espera grava perfil, scan e rotina NESTA conta (`concluirComContaLogada`, bv-nivel).
        // O registro da compra já leva o user_id: se o app fechar nas boas-vindas, a retomada
        // (app/index.tsx) reconhece a compra desta conta (criada ANTES da compra).
        await atualizarCompraPendente({ userId: session.user.id });
        router.replace(inicioDasBoasVindas() as any);
        return;
      }
      router.replace('/(app)/home');
    } else {
      // Nova usuária. O `subscriptionVerified` NÃO é marcado aqui: a identidade
      // muda no cadastro (Purchases.logIn), e é o signup que confere de novo e marca.
      // 07/nov/2026: antes do cadastro, as boas-vindas pós-pagamento (`bv-*`, telas 1–8 do
      // design NiksBoasVindas); a última leva ao cadastro (que confere o premium de novo).
      router.replace(inicioDasBoasVindas() as any);
    }
  };

  // 2b: "Estamos confirmando seu pagamento". A cada 3 s, por até 30 s: o servidor (webhook da
  // loja com o id deste aparelho; com conta, ele também liga a compra) e o portão de sempre
  // (o Superwall pode ficar ativo nesse meio-tempo). Nunca libera por tempo: só por confirmação.
  const esperarConfirmacaoDoServidor = () => {
    setConfirmando('esperando');
    return esperarConfirmacao({
      servidor: () => compraRecenteNoServidor('compra'),
      portao: () => conferirPortao(),
      viva: () => telaViva.current,
    });
  };

  // Depois dos 30 s sem confirmação.
  const restaurarDepoisDaEspera = () => {
    haptics.action();
    track('compra_confirmacao_restaurar');
    setConfirmando('esperando');
    void confirmarESeguir('restored', undefined, true).finally(() => {
      // `restored` sem confirmação volta ao paywall (o caminho de sempre).
      if (telaViva.current) setConfirmando((c) => (c === 'esperando' ? null : c));
    });
  };
  const voltarAosPlanos = () => {
    haptics.tap();
    track('compra_confirmacao_voltou');
    setConfirmando(null);
    void present(placementBase(), 'confirmacao_voltou');
  };

  // Compra "falhou" que a Apple aprovou depois (1.69, lib/compraFalhou.ts): libera como uma compra
  // normal. Se o paywall ainda está na tela, fecha sem reapresentar (supressão de uso único).
  const paywallAberto = useRef(false);
  const confirmarRef = useRef(confirmarESeguir);
  confirmarRef.current = confirmarESeguir;
  useEffect(() => aoCompraAprovadaDepois(async (c) => {
    if (!telaViva.current) return;
    await pwDecisao(`compra aprovada depois do falhou (${c.origem})`, 'CONFIRMAR a compra', 'paywall',
      `Fonte: ${c.fonte}, ${Math.round(c.msDesdeFalha / 1000)} s depois da falha.`);
    if (paywallAberto.current) {
      armSuppressReapresentar();
      try { await Superwall.shared.dismiss(); } catch {}
    }
    await confirmarRef.current('purchased');
  }), []);

  const { registerPlacement } = usePlacement({
    onPresent: () => {
      paywallAberto.current = true;
      falhasRef.current = falhasAoApresentar(falhasRef.current, falhouAoCarregarRef.current);
      setSemPaywall(false);
    },
    onDismiss: async (info, result?: PaywallResult) => {
      paywallAberto.current = false;
      // A decisão é pura (`decidirAoFechar`, lib/paywallFlow.ts — testada), nesta ordem:
      // 1. supressão (cupom / folha da Apple pedindo o downsell): ignora, uso único;
      // 2. compra ou restauração: pós-compra — nunca downsell, nem para a convidada;
      // 3. convidada (28/nov/2026): 1º fechamento sem pagar → o downsell do paywall que ela
      //    viu ("Novo Convidada" → `paywall_downsell_149`); fechar o downsell de qualquer
      //    jeito → cadastro de convidada (o cadastro só abre com o downsell já fechado);
      // 4. usuária normal: na 1ª saída da sessão o downsell, depois o `paywall_onboarding`.
      //    Qual downsell sai do paywall visto: "Paywall OG 149" → paywall_downsell_149;
      //    senão, paywall_downsell. Nada de RevenueCat nem restore automático.
      // 0. a página não carregou (`webViewFailedToLoad`, 01/dez/2026): conta como "não
      //    apareceu" — 3 seguidas → "Tentar de novo". Antes virava um "X" e reabria em loop.
      const convidada = ehConvidada();
      const closeReason = info?.closeReason ?? null;
      falhouAoCarregarRef.current = falhouAoCarregar(closeReason);
      const acao = decidirAoFechar({
        resultado: result?.type ?? null,
        closeReason,
        paywallVisto: info?.identifier ?? null,
        convidada,
        convidadaViuDownsell: downsellDaConvidada.current !== null,
      });
      const gatilho = `onDismiss(${result?.type ?? 'sem resultado'})${convidada ? ' — convidada' : ''}`;
      // Fechou de verdade (carregou e ela fechou, comprou…): a sequência de falhas acabou.
      if (acao.tipo !== 'nao_apareceu') falhasRef.current = 0;
      switch (acao.tipo) {
        case 'ignorar':
          return;
        case 'nao_apareceu':
          void paywallNaoApareceu(ultimoPlacement.current ?? placementBase(), `onDismiss(webViewFailedToLoad: ${info?.identifier ?? '?'})`);
          return;
        case 'pos_compra':
          await confirmarESeguir(acao.compra, {
            paywall: info?.identifier ?? null,
            produto: result?.type === 'purchased' ? result.productId ?? null : null,
          });
          return;
        case 'cadastro_convidada':
          track('convidada_paywall_fechado', { origem: 'onboarding', etapa: acao.etapa });
          await pwDecisao(gatilho, 'CADASTRO da convidada', 'cadastro', `Fechou ${acao.etapa === 'downsell' ? 'o downsell' : 'o paywall'} sem pagar: entra só no grupo.`);
          irAoCadastroDaConvidada();
          return;
        case 'apresentar':
          if (convidada && ehDownsell(acao.placement)) {
            track('convidada_paywall_fechado', { origem: 'onboarding', etapa: 'paywall', proximo: acao.placement });
          }
          await pwDecisao(gatilho, `PAYWALL de novo (${acao.placement})`, 'paywall', `Paywall que ela viu: ${info?.identifier ?? '?'}`);
          void present(acao.placement, convidada ? 'dismiss_convidada' : 'dismiss_recusou');
          return;
      }
    },
    onSkip: (reason) => {
      // Superwall não apresentou (holdout, sem público — ex.: o downsell para quem o
      // Superwall vê com assinatura no Apple ID). Antes liberava se o RevenueCat
      // dissesse premium; agora é sempre paywall (restaurar é pelo botão). Convidada que
      // pediu o downsell: cadastro de convidada (`convidadaSemDownsell`).
      // 1.67 (3): "não apareceu" NUNCA vira downsell, também para a usuária comum: pede de novo o
      // paywall de referência. Antes era `nextPaywallPlacement()` sem o identifier, que gastava o
      // downsell e pedia o antigo (`paywall_downsell`, 99/129) até no braço do OG 149.
      void paywallNaoApareceu(placementBase(), `onSkip(${reason?.type ?? '?'})`);
    },
    onError: (error) => {
      void paywallNaoApareceu(placementBase(), `onError(${String(error)})`);
    },
  });

  // Botão "TENHO CUPOM" do paywall → custom action `showPromoRedeem`. Fecha o paywall
  // (suprimindo a reapresentação, uso único) e abre a tela própria de cupom. Ela não
  // tem nenhuma navegação para dentro do app: só volta para cá (com ou sem desconto).
  const handlingCoupon = useRef(false);
  useSuperwallEvents({
    onCustomPaywallAction: async (name) => {
      // Android: ação `apagarConta` (link nos paywalls do Android no Superwall, exigência do Google
      // Play para quem tem conta e não assina). Mesma sequência do cupom: suprime a reapresentação,
      // fecha e abre a tela. Voltando de lá, o paywall aparece de novo. No iPhone, ignorada.
      if (name === 'apagarConta' && Platform.OS === 'android') {
        if (handlingCoupon.current) return;
        handlingCoupon.current = true;
        try {
          armSuppressReapresentar();
          try { await Superwall.shared.dismiss(); } catch {}
          router.push('/(onboarding)/apagar-conta' as any);
        } finally {
          handlingCoupon.current = false;
        }
        return;
      }
      if (name !== 'showPromoRedeem' || handlingCoupon.current) return;
      handlingCoupon.current = true;
      try {
        track('coupon_button_tapped');
        armSuppressReapresentar();
        try { await Superwall.shared.dismiss(); } catch {}
        router.push('/(onboarding)/promo-cupom');
      } finally {
        handlingCoupon.current = false;
      }
    },
    // Cancelamento da folha de pagamento da Apple → downsell. Quem compra hoje é o
    // PRÓPRIO Superwall (o CustomPurchaseController não está ativo — ver o bloco
    // `userCancelled` em app/_layout.tsx), então o cancelamento só é visível por
    // este evento do delegate. É o EVENTO `transactionAbandon`, gratuito — não o
    // placement `transaction_abandon`, que exige o plano Scale do Superwall.
    // Mesma sequência do botão de cupom: marca o flag, arma a supressão (senão o
    // onDismiss reapresentaria o paywall normal por cima), fecha e pede o downsell.
    // Cancelar DENTRO do downsell dispara o evento de novo, mas o flag já está
    // marcado e nada acontece — ela segue no paywall.
    onSuperwallEvent: async (eventInfo) => {
      if (eventInfo?.event?.event !== 'transactionAbandon') return;
      // Convidada (28/nov/2026): também ganha o downsell ("Novo Convidada" →
      // `paywall_downsell_149`). Os cadeados de dentro do app (AvisoCadeado) não passam
      // por aqui: esta tela já saiu da pilha (`router.replace`) quando ela entra no app.
      // Qual downsell: o do paywall em que ela desistiu ("Paywall OG 149" e "Novo Convidada"
      // → paywall_downsell_149; qualquer outro → paywall_downsell). Lido ANTES do dismiss.
      // `null` = downsell já usado (inclusive cancelar DENTRO dele): segue no paywall aberto.
      const ev = eventInfo.event as { paywallInfo?: { identifier?: string } };
      const paywallVisto = ev.paywallInfo?.identifier;
      const placement = decidirAbandonoDaCompra(paywallVisto);
      if (placement === null) return;
      try { await Superwall.shared.dismiss(); } catch {}
      await pwDecisao('transactionAbandon — desistiu na folha da Apple', `DOWNSELL (${placement})`, 'paywall',
        `Paywall que ela viu: ${paywallVisto ?? '?'}`);
      requestDownsell(placement);
    },
  });

  // Pedido de downsell (vindo do `transactionAbandon` acima): aqui só registramos
  // o placement — é este registro, e não um `Superwall.shared.register` solto, que
  // carrega os callbacks de fail closed acima (onSkip/onError → paywall).
  useEffect(() => {
    if (PULAR_PAYWALL) return;
    return subscribeDownsellRequest((placement) => {
      void present(placement, 'transactionAbandon');
    });
  }, []);

  // Ao VOLTAR da tela de cupom, reapresenta o paywall certo: com desconto (cupom
  // válido) ou o normal (voltar/descartar). O primeiro foco é ignorado — o registro
  // inicial continua sendo feito pelo useEffect abaixo, sem alteração.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (PULAR_PAYWALL) return;
      if (firstFocus.current) { firstFocus.current = false; return; }
      const placement = consumeNextPlacement() ?? placementBase();
      let cancelled = false;
      const task = InteractionManager.runAfterInteractions(() => {
        void present(placement, 'volta_do_cupom', () => cancelled);
      });
      return () => { cancelled = true; task.cancel(); };
    }, [])
  );

  // Destino da abertura = paywall (não-assinante): a splash pode revelar.
  useEffect(() => {
    useAppStore.getState().markSplashDestinationReady();
  }, []);

  useEffect(() => {
    if (PULAR_PAYWALL) {
      // Atalho de dev: pula o paywall. Mas NÃO pode mandar todo mundo pro signup —
      // quem já tem sessão (login pela tela "Entrar") já tem conta e deve ir pra home.
      // Sem esse check, logar numa conta existente em dev caía na tela de criar conta.
      // ⚠️ Só existe no Metro e sem EXPO_PUBLIC_PAYWALL_REAL=1 (`lib/devPaywall.ts`). Em
      // Release/TestFlight/App Store é sempre false e este bloco não roda.
      liberarAnaliseCompleta().then((comOnboarding) => supabase.auth.getSession().then(({ data: { session } }) => {
        setSubscriptionVerified(true);
        router.replace(session?.user ? (comOnboarding ? '/(onboarding)/loading-rotina' as any : '/(app)/home') : inicioDasBoasVindas() as any);
      }));
      return;
    }

    if (hasRegistered.current) return;
    hasRegistered.current = true;

    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(async () => {
      // Sem sessão, o RevenueCat precisa estar anônimo antes de qualquer compra ou
      // confirmação — senão valeria o premium de uma conta anterior do aparelho.
      await ensureAnonymousRevenueCat('paywall');
      if (cancelled) return;
      const { data: { session } } = await supabase.auth.getSession();
      const convite = session ? null : await lerCodigoGrupo();
      if (cancelled) return;
      grupoConvite.current = convite?.grupo ?? null;
      // Assinatura ativa no Apple ID que não é desta conta, sem compra nem restauração agora:
      // pergunta antes. A convidada nunca é perguntada (entra como convidada).
      // `forcarPaywallDev()`: SÓ __DEV__ (menu "NIKS: forçar paywall"); em Release é sempre false.
      if (PERGUNTA_ASSINATURA_LIGADA && grupoConvite.current === null && !forcarPaywallDev()) {
        const a = await assinaturaDoAppleId();
        if (cancelled) return;
        if (deveriaPerguntar({ convite: false, sinal: null, ...a })) {
          setPergunta(true);
          track('assinatura_pergunta_vista', { com_sessao: a.temSessao, outra_conta: a.outraConta });
          return;
        }
      }
      void present(placementBase(), 'inicial', () => cancelled);
    });

    return () => { cancelled = true; task.cancel(); };
  }, []);

  // "Usar nesta conta" = o mesmo que tocar em "Restaurar compra" (origem `restaurar`).
  const usarAssinatura = async () => {
    track('assinatura_pergunta_usou');
    setPergunta(false);
    await confirmarESeguir('restored');
  };
  // "Agora não" (1.68, decisão de 09/dez/2026): o paywall não serve aqui — o Superwall não o
  // mostra para quem já assina no Apple ID (`userIsSubscribed`), e ela caía em "Não conseguimos
  // carregar agora", sem saída (por isso, de 1.64 (2) a 1.67, o botão só vibrava e ela tocava
  // até 12 vezes). Agora: volta para a tela anterior; sem tela atrás (veio do app, por
  // `replace`), abre o login, para ela entrar na conta dona da assinatura.
  const recusarAssinatura = () => {
    const destino = router.canGoBack() ? 'voltar' : 'login';
    track('assinatura_pergunta_recusou', { destino });
    if (destino === 'voltar') router.back();
    else router.push('/(onboarding)/login' as any);
  };

  const tentarDeNovo = () => {
    haptics.action();
    falhasRef.current = 0;
    falhouAoCarregarRef.current = false;
    setSemPaywall(false);
    void present(placementBase(), 'tentar_de_novo');
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
      {confirmando ? (
        <ConfirmandoPagamento
          estado={confirmando}
          onRestaurar={restaurarDepoisDaEspera}
          secundario={{ label: t('Voltar aos planos'), onPress: voltarAosPlanos }}
        />
      ) : pergunta ? (
        <PerguntaAssinatura onUsar={() => { void usarAssinatura(); }} onAgoraNao={recusarAssinatura} />
      ) : semPaywall ? (
        <>
          <Text style={{ fontSize: 20, lineHeight: 26, fontWeight: '700', color: OB.ink, textAlign: 'center' }}>
            {t('Não conseguimos carregar agora')}
          </Text>
          <Text style={{ marginTop: 8, marginBottom: 28, fontSize: 16, lineHeight: 22, color: OB.sub, textAlign: 'center' }}>
            {t('Confira sua conexão e tente de novo.')}
          </Text>
          <ObPillButton label={t('Tentar de novo')} onPress={tentarDeNovo} />
        </>
      ) : (
        <ActivityIndicator color={OB.pink} />
      )}
    </View>
  );
}
