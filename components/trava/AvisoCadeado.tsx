// Aviso do cadeado da convidada e paywall `paywall_convidada` (igual ao normal, com X).
// Fechar volta para a tela em que ela estava, sem downsell.
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { usePlacement } from 'expo-superwall';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { definirAbridorPaywall, fecharTrava, pularProximoPaywallDaMedalha, useTrava } from '../../lib/trava';
import { definirAcesso, useAcesso } from '../../lib/acesso';
import { avisarTransferenciaFalhou, confirmarPremiumDetalhado } from '../../lib/subscriptionGate';
import { compraRecenteNoServidor, conferirPortao } from '../../lib/assinaturaServidor';
import { deveEsperarServidor, esperarConfirmacao, type Confirmando } from '../../lib/esperaCompra';
import ConfirmandoPagamento from '../assinatura/ConfirmandoPagamento';
import { marcarCompraNestaSessao } from '../../lib/sinalCompra';
import { useAppStore } from '../../store/onboarding';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { getUserId } from '../../lib/currentUser';
import { registrarAceiteNaCompra } from '../../lib/aceiteTermos';
import { garantirNavegacao } from '../../lib/garantirNavegacao';

const COR_CARTA = '#FFE3EF';

export default function AvisoCadeado() {
  const frase = useTrava((s) => s.frase);
  const funcao = useTrava((s) => s.funcao);
  const setSubscriptionVerified = useAppStore((s) => s.setSubscriptionVerified);
  const origem = useRef('perfil');

  const router = useRouter();
  // Subiu de nível na carta: a caminhada abre só depois de o paywall sair.
  const irParaCaminhada = () => {
    if (!useTrava.getState().caminhadaDepois) return;
    useTrava.setState({ caminhadaDepois: false });
    pularProximoPaywallDaMedalha();
    router.push('/(app)/caminhada?de=home' as any);
  };

  // Cobre a tela entre a carta fechar e o paywall aparecer, para o grupo não surgir no meio.
  const [cobrindo, setCobrindo] = useState(false);
  const { registerPlacement } = usePlacement({
    onPresent: () => setCobrindo(false),
    onSkip: () => { setCobrindo(false); irParaCaminhada(); },
    onError: () => { setCobrindo(false); irParaCaminhada(); },
    onDismiss: async (_info, result) => {
      setCobrindo(false);
      if (result?.type !== 'purchased' && result?.type !== 'restored') {
        irParaCaminhada();
        trackFora('convidada_paywall_fechado', { origem: origem.current });
        return;
      }
      useTrava.setState({ caminhadaDepois: false });
      await confirmarCompra(result.type);
    },
  });

  // 1.67 (3): a compra que o aparelho não confirma tem o MESMO tratamento do paywall do
  // onboarding (lib/esperaCompra.ts): "Estamos confirmando seu pagamento" com o servidor por até
  // 30 s; não confirmou → "Restaurar compra" e "Tentar de novo". Antes ela pagava e nada acontecia.
  const [confirmando, setConfirmando] = useState<Confirmando>(null);
  const montado = useRef(true);
  useEffect(() => () => { montado.current = false; }, []);
  // Caminho atual para o `liberar()` conferir se o pós-compra abriu (o hook fica mais abaixo).
  const rotaRef = useRef<string | null>(null);

  // Confirmado: o mesmo fim de antes (pós-compra v2 da ex-convidada).
  const liberar = async (origemCompra: 'compra' | 'restaurar', fonte: string | null) => {
    setConfirmando(null);
    trackFora('compra_confirmada', { origem: 'cadeado', tipo: origemCompra, fonte });
    await marcarCompraNestaSessao(origemCompra);
    // 1.64: o paywall mostra a frase dos Termos — registra o aceite (conta logada).
    if (origemCompra === 'compra') await registrarAceiteNaCompra();
    const uid = await getUserId();
    definirAcesso('assinante', uid ?? undefined);
    setSubscriptionVerified(true);
    trackFora('convidada_assinou', { origem: origem.current });
    useAcesso.setState({ boasVindasEx: true });
    // Pós-compra v2 (lib/posCompraV2.ts): o mesmo fluxo de quem comprou no onboarding.
    // 1.67 (3): navega e CONFERE. No teste de 30/nov o `replace` feito logo depois da compra
    // foi engolido (ela ficou na aba Grupos, sem cadeado e sem pós-compra); refeito depois,
    // funcionava. `garantirNavegacao` refaz até 3 vezes (lib/garantirNavegacao.ts).
    const nav = await garantirNavegacao({
      navegar: () => router.replace('/(onboarding)/pc-boas-vindas' as any),
      rotaAtual: () => rotaRef.current,
      destino: 'pc-boas-vindas',
      viva: () => montado.current,
    });
    if (nav.tentativas > 1 || !nav.ok) trackFora('pos_compra_navegacao_refeita', { origem: 'cadeado', tentativas: nav.tentativas, ok: nav.ok });
  };

  // Comprou ou restaurou agora (dentro do paywall): só aqui a compra pode vir de outra conta.
  const confirmarCompra = async (tipo: 'purchased' | 'restored') => {
    const origemCompra = tipo === 'restored' ? 'restaurar' as const : 'compra' as const;
    let transferenciaFalhou = false;
    const transferencia = { transferir: origemCompra, onTransferenciaFalhou: () => { transferenciaFalhou = true; } };
    let r = await confirmarPremiumDetalhado({ source: 'sync', attempts: 3, label: `convidada:${tipo}`, ...transferencia });
    // "Restaurar compra" que o sync não resolveu: o restore do RevenueCat (foi ela quem pediu).
    if (!r.ok && tipo === 'restored' && !transferenciaFalhou) {
      r = await confirmarPremiumDetalhado({ source: 'restore', label: 'convidada:restored', ...transferencia });
    }
    if (r.ok) { await liberar(origemCompra, r.fonte); return; }
    trackFora('compra_sem_confirmacao', { origem: 'cadeado', tipo, tentativas: r.tentativas.length, ms_total: r.ms_total });
    if (transferenciaFalhou) { setConfirmando(null); await avisarTransferenciaFalhou(); return; }
    const outraConta = r.tentativas.some((x) => x.outra_conta);
    if (!deveEsperarServidor({ tipo, transferenciaFalhou, outraConta })) {
      // Restaurar sem confirmação (ou compra de outra conta): a tela "falhou" com as saídas.
      if (montado.current) setConfirmando('falhou');
      return;
    }
    await esperarServidor();
  };

  const esperarServidor = async () => {
    setConfirmando('esperando');
    const espera = await esperarConfirmacao({
      servidor: () => compraRecenteNoServidor('compra'),
      portao: () => conferirPortao(),
      viva: () => montado.current,
    });
    if (!montado.current) return;
    if (espera.ok) { await liberar('compra', espera.fonte); return; }
    trackFora('compra_confirmacao_esgotada', { origem: 'cadeado', ms_espera: espera.ms, consultas: espera.consultas, servidor_respondeu: espera.servidorRespondeu });
    setConfirmando('falhou');
  };

  const restaurar = () => {
    haptics.action();
    trackFora('compra_confirmacao_restaurar', { origem: 'cadeado' });
    setConfirmando('esperando');
    void confirmarCompra('restored');
  };
  const tentarDeNovo = () => {
    haptics.action();
    trackFora('compra_confirmacao_tentou_de_novo', { origem: 'cadeado' });
    void esperarServidor();
  };
  const agoraNao = () => {
    haptics.tap();
    trackFora('compra_confirmacao_voltou', { origem: 'cadeado' });
    setConfirmando(null);
  };

  const abrir = (de: string) => {
    origem.current = de;
    trackFora('convidada_paywall_aberto', { origem: de });
    void registerPlacement({ placement: 'paywall_convidada' }).catch((e) => console.warn('[paywall_convidada]', e));
  };

  const abrirRef = useRef(abrir);
  abrirRef.current = abrir;
  useEffect(() => {
    definirAbridorPaywall((origem) => abrirRef.current(origem));
    return () => definirAbridorPaywall(null);
  }, []);

  // Carta fechou: espera a saída terminar e abre. Antes disso o paywall fica preso na tela.
  const pathname = usePathname();
  rotaRef.current = pathname;
  const aposCarta = useTrava((s) => s.aposCarta);
  useEffect(() => {
    if (!aposCarta) return;
    setCobrindo(true);
    const fim = setTimeout(() => setCobrindo(false), 5000);
    return () => clearTimeout(fim);
  }, [aposCarta]);
  useEffect(() => {
    if (!aposCarta || pathname === '/carta') return;
    const t = setTimeout(() => {
      useTrava.setState({ aposCarta: null });
      abrirRef.current(aposCarta);
    }, 250);
    return () => clearTimeout(t);
  }, [aposCarta, pathname]);

  useEffect(() => {
    if (funcao) trackFora('convidada_cadeado_tocado', { funcao });
  }, [funcao]);

  return (
    <>
    {cobrindo && <View pointerEvents="auto" style={[StyleSheet.absoluteFill, { zIndex: 9999, backgroundColor: COR_CARTA }]} />}
    <Modal visible={!!confirmando} animationType="fade" onRequestClose={confirmando === 'falhou' ? agoraNao : undefined}>
      <View style={styles.confirmando}>
        {confirmando && (
          <ConfirmandoPagamento
            estado={confirmando}
            onRestaurar={restaurar}
            secundario={{ label: t('Tentar de novo'), onPress: tentarDeNovo }}
            terciario={{ label: t('Agora não'), onPress: agoraNao }}
          />
        )}
      </View>
    </Modal>
    <Modal visible={!!frase} transparent animationType="fade" onRequestClose={fecharTrava}>
      <Pressable style={styles.veu} onPress={fecharTrava}>
        <Pressable style={styles.card}>
          <Text style={styles.frase}>{frase}</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.botao}
            onPress={() => { haptics.action(); const f = funcao ?? 'cadeado'; fecharTrava(); setTimeout(() => abrir(f), 350); }}
          >
            <Text style={styles.botaoT}>{t('Ver planos')}</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.6} style={styles.agora} onPress={() => { haptics.tap(); fecharTrava(); }}>
            <Text style={styles.agoraT}>{t('Agora não')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  confirmando: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  veu: { flex: 1, backgroundColor: 'rgba(0,0,0,0.42)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { width: '100%', maxWidth: 340, borderRadius: 24, backgroundColor: '#fff', padding: 24, alignItems: 'center' },
  frase: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4, color: '#121212', textAlign: 'center' },
  botao: { marginTop: 20, alignSelf: 'stretch', height: 52, borderRadius: 26, backgroundColor: '#FF5EA8', alignItems: 'center', justifyContent: 'center' },
  botaoT: { color: '#fff', fontSize: 17, fontWeight: '600' },
  agora: { marginTop: 8, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  agoraT: { color: '#7A7076', fontSize: 15, fontWeight: '500' },
});
