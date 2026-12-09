import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View, Text, TouchableOpacity, Animated, Easing } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAppStore } from '../../store/onboarding';
import ProductAnalysis from '../../components/product/ProductAnalysis';
import { requestAppReview } from '../../lib/storeReview';
import { clearShareResume } from '../../lib/shareResume';
import { useColecaoToggle } from '../../hooks/useColecaoToggle';
import { supabase } from '../../lib/supabase';
import { getUserId } from '../../lib/currentUser';
import { addToColecao, trocarFotoDoItem } from '../../lib/colecao';
import { CORRIGIR_PRODUTO_NO_SERVIDOR, alternativasDoScan, type ProdutoAlternativo } from '../../lib/correcaoProduto';
import CorrigirProdutoSheet from '../../components/product/CorrigirProdutoSheet';
import { avaliarProduto } from '../../lib/avisoProduto';
import { definirProdutoDoPasso, garantirMinhaRotina } from '../../lib/minhaRotina';
import { adicionarDoScan, desfazerAdicao, type Desfazer } from '../../lib/adicionarDoScan';
import { invalidateCache } from '../../lib/cache';
import { haptics } from '../../lib/haptics';
import FolhaCompartilhar from '../../components/grupos/FolhaCompartilhar';
import { compartilharProduto, invalidarGrupos } from '../../lib/gruposServidor';
import { trackFora } from '../../lib/mixpanel/MixpanelProvider';
import { ganhouPontos } from '../../lib/pontosAnimacao';
import { encerrarGuia, irParaGuia, useGuia } from '../../lib/guia';
import { verificarDesafios } from '../../lib/missoes';
import VoltarPelaBorda from '../../components/VoltarPelaBorda';
import { t } from '../../lib/i18n';

// Tela de RESULTADO do scan de produto (fluxo da câmera → loading → aqui).
// O layout inteiro vive em `components/product/ProductAnalysis` — o MESMO componente que o
// detalhe da aba "Escaneados" (`recomendacao-produtos.tsx`) usa, pra que as duas telas nunca
// mais divirjam. Aqui só ligamos a fonte dos dados (store) e a navegação.

export default function ProductResult() {
  const router = useRouter();

  // Chegar aqui encerra o fluxo do "Compartilhar com o NIKS": descarta a retomada
  // guardada em `lib/shareResume` (que existe só para a tela de carregamento
  // sobreviver a um remount). Inofensivo no fluxo da câmera, que não usa retomada.
  useEffect(() => { clearShareResume(); }, []);
  const { productScanResult, productImageBase64, productImageMimeType } = useAppStore();
  // Mixpanel: 1× por resultado (o scan_id muda a cada scan).
  const vistoRef = useRef<string | null>(null);
  useEffect(() => {
    const rr = productScanResult as any;
    if (!rr) return;
    const chave = rr.scan_id ?? 'sem_id';
    if (vistoRef.current === chave) return;
    vistoRef.current = chave;
    trackFora('product_resultado_visto', {
      status: rr.status ?? null,
      compatibilidade: typeof rr.compatibilidade === 'number' ? rr.compatibilidade : null,
      veredito: rr.veredito ?? null,
      decisao_rotina: rr.decisao_rotina?.tipo ?? null,
      do_passo: Boolean(useAppStore.getState().rotinaPassoAlvo),
    });
  }, [productScanResult]);

  const photoUri = productImageBase64
    ? `data:${productImageMimeType ?? 'image/jpeg'};base64,${productImageBase64}`
    : null;

  // "Tenho em casa" — só para análise ok que foi salva (tem scan_id).
  const r = productScanResult as any;
  const colecaoSrc = useMemo(() => (r?.status === 'ok' && r?.scan_id ? {
    origem: 'scan' as const, productScanId: r.scan_id,
    nome: r.produto?.nome ?? null, marca: r.produto?.marca ?? null,
    categoria: r.produto?.categoria ?? null, compat: r.compatibilidade ?? null,
  } : null), [r]);
  const col = useColecaoToggle(colecaoSrc);

  // Desafios do primeiro acesso: o scan salvo conclui o 1; "Adicionar à estante", o 2.
  const passoGuia = useGuia()?.passo;
  const statusOk = r?.status === 'ok';
  useEffect(() => {
    if (statusOk) void verificarDesafios();
    else if (r) encerrarGuia(); // pediu outra foto: o card retoma o desafio
  }, [r?.scan_id, statusOk]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (passoGuia !== 'd2-adicionar' || col.owned !== true) return;
    irParaGuia('d2-pronto');
    void verificarDesafios();
  }, [passoGuia, col.owned]);

  // ── Item 7 (build 1.68): "Analisar de novo" e "Não é esse" ───────────────────
  // Os dois refazem a análise com a MESMA foto (está no store) pela tela de carregamento;
  // o pedido vai pelo store (`produtoReanalise`), lido uma vez pelo useProductAnalysis.
  const reanalisar = (pedido: NonNullable<ReturnType<typeof useAppStore.getState>['produtoReanalise']>) => {
    if (!productImageBase64) return;
    useAppStore.getState().setProdutoReanalise(pedido);
    trackFora('product_reanalise', { tipo: pedido.produtoCorrigido ? 'corrigido' : 'de_novo', catalogo: !!pedido.produtoCorrigido?.produto_id });
    router.replace('/(scan)/product-loading' as any);
  };
  const [corrigindo, setCorrigindo] = useState(false);
  const corrigirPara = (p: ProdutoAlternativo) => {
    setCorrigindo(false);
    // Modal fechando: espera a animação antes de trocar de tela (dois Modais falham no iOS).
    setTimeout(() => reanalisar({
      novaAnalise: true, corrigeScanId: r?.scan_id ?? null,
      produtoCorrigido: { produto_id: p.produto_id, marca: p.marca, nome: p.nome },
    }), 350);
  };
  const podeReanalisar = r?.status === 'ok' && !!r?.scan_id && !!productImageBase64;

  // ── "Trocar foto" do Editar produto da estante (item 7) ─────────────────────
  // O scan novo troca a foto (e o scan) do item que pediu, em vez de criar outro.
  const itemAlvo = useAppStore((st) => st.estanteItemAlvo);
  const trocouRef = useRef(false);
  useEffect(() => {
    if (trocouRef.current || !itemAlvo || r?.status !== 'ok' || !r?.scan_id) return;
    useAppStore.getState().setEstanteItemAlvo(null);
    if (Date.now() - itemAlvo.em > 15 * 60_000) return;
    trocouRef.current = true;
    void trocarFotoDoItem(itemAlvo.colecaoId, r.scan_id, typeof r.compatibilidade === 'number' ? r.compatibilidade : null)
      .then(() => { haptics.success(); col.recheck(); Alert.alert(t('Foto trocada'), t('A foto nova já está na sua estante.')); })
      .catch(() => { haptics.error(); Alert.alert(t('Não deu para trocar a foto'), t('Tente de novo em instantes.')); });
  }, [itemAlvo, r?.status, r?.scan_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── "Escanear produto" da folha "Escolher produto" (Rotina, Fase 2) ──────────
  // Se a usuária veio da folha (`rotinaPassoAlvo`, válido por 15 min), o produto
  // analisado entra na ESTANTE e no PASSO que pediu. Aviso forte (risco real) pede
  // confirmação; escolher outro deixa o produto só na estante. Uma vez por resultado.
  const alvo = useAppStore((st) => st.rotinaPassoAlvo);
  const setRotinaPassoAlvo = useAppStore((st) => st.setRotinaPassoAlvo);
  const aplicouRef = useRef(false);
  const [veioDaRotina, setVeioDaRotina] = useState(false);
  useEffect(() => {
    if (aplicouRef.current || !alvo || r?.status !== 'ok' || !r?.scan_id || !colecaoSrc) return;
    if (Date.now() - alvo.em > 15 * 60_000) { setRotinaPassoAlvo(null); return; }
    aplicouRef.current = true;
    setVeioDaRotina(true);
    setRotinaPassoAlvo(null);
    (async () => {
      const uid = await getUserId();
      if (!uid) return;
      const colecaoId = await addToColecao(uid, colecaoSrc);
      col.recheck();
      if (!colecaoId) return;
      const { data: u } = await supabase.from('users').select('pregnancy_status, tipo_pele').eq('id', uid).maybeSingle();
      const aviso = avaliarProduto({
        nome: r.produto?.nome ?? null, categoria: r.produto?.categoria ?? null,
        ativos: Array.isArray(r.produto?.ativos_detectados) ? r.produto.ativos_detectados : null,
        veredito: r.veredito ?? null, compat: typeof r.compatibilidade === 'number' ? r.compatibilidade : null,
        avisosAnalise: Array.isArray(r.avisos) ? r.avisos : null,
      }, { pregnancyStatus: u?.pregnancy_status ?? null, tipoPele: u?.tipo_pele ?? null });
      const usar = async () => {
        await definirProdutoDoPasso(alvo.passoId, { origem: 'estante', id: colecaoId }, aviso);
        trackFora('product_add_rotina', { origem: 'passo_da_rotina', aviso: aviso.nivel });
        invalidateCache(`minharotina:${uid}`);
        haptics.success();
        Alert.alert(t('Adicionado à sua rotina'), t('Entrou no passo "{{passo}}" e na sua estante.', { passo: alvo.nome }), [
          { text: t('OK'), style: 'cancel' },
          { text: t('Ver rotina'), onPress: () => router.replace('/(app)/protocolo' as any) },
        ]);
      };
      if (aviso.nivel === 'forte') {
        haptics.warning();
        Alert.alert(t('Atenção'), t('{{aviso}}\n\nEle já está na sua estante.', { aviso: aviso.texto ? t(aviso.texto) : t('Esse produto pede cuidado na sua pele.') }), [
          { text: t('Escolher outro'), style: 'cancel' },
          { text: t('Usar mesmo assim'), style: 'destructive', onPress: () => { void usar().catch(() => {}); } },
        ]);
      } else {
        await usar();
      }
    })().catch((e) => {
      console.warn('[rotina] produto escaneado não entrou no passo:', e);
      haptics.error();
      Alert.alert(t('Não deu pra pôr no passo'), t('Abra a Rotina e escolha o produto de novo.'));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvo, r?.status, r?.scan_id, colecaoSrc]);

  // ── "Adicionar à minha rotina" (Rotina, Fase 8 — decisão 9) ──────────────────
  // Entra onde a análise sugeriu (decisao_rotina: período, depois de qual passo, dias)
  // e na estante. Aviso no rodapé com "Desfazer". Não aparece quando o scan veio da
  // folha "Escolher produto" (aí o produto já foi para o passo pedido).
  const insets = useSafeAreaInsets();
  const [rotinaEstado, setRotinaEstado] = useState<'livre' | 'fazendo' | 'feito'>('livre');
  const [aviso, setAviso] = useState<{ texto: string; desfazer: Desfazer } | null>(null);
  const avisoAnim = useRef(new Animated.Value(0)).current;
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mostrarAviso = (a: { texto: string; desfazer: Desfazer } | null) => {
    if (avisoTimer.current) clearTimeout(avisoTimer.current);
    setAviso(a);
    Animated.timing(avisoAnim, { toValue: a ? 1 : 0, duration: a ? 320 : 200, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
    if (a) avisoTimer.current = setTimeout(() => mostrarAviso(null), 8000);
  };
  useEffect(() => () => { if (avisoTimer.current) clearTimeout(avisoTimer.current); }, []);

  const adicionarNaRotina = async () => {
    const decisao = r?.decisao_rotina;
    if (!r?.scan_id || !decisao || rotinaEstado !== 'livre') return;
    const uid = await getUserId();
    if (!uid) return;
    const fazer = async () => {
      setRotinaEstado('fazendo');
      try {
        // Sem Minha rotina ainda (nunca abriu a Rotina na build nova): cria a cópia antes.
        await garantirMinhaRotina(uid);
        const res = await adicionarDoScan(uid, r.scan_id, decisao);
        trackFora('product_add_rotina', { origem: 'resultado_scan', periodo: decisao?.periodo ?? null, tipo_decisao: decisao?.tipo ?? null });
        invalidateCache(`minharotina:${uid}`);
        col.recheck();
        haptics.success();
        setRotinaEstado('feito');
        mostrarAviso({ texto: res.aviso, desfazer: res.desfazer });
      } catch (e) {
        console.warn('[rotina] adicionar do scan falhou:', e);
        haptics.error();
        setRotinaEstado('livre');
        Alert.alert(t('Não deu para adicionar'), t('Verifique sua conexão e tente de novo.'));
      }
    };
    // Aviso forte (risco real, ex.: retinoide na gravidez) pede confirmação, como na folha.
    const { data: u } = await supabase.from('users').select('pregnancy_status, tipo_pele').eq('id', uid).maybeSingle();
    const av = avaliarProduto({
      nome: r.produto?.nome ?? null, categoria: r.produto?.categoria ?? null,
      ativos: Array.isArray(r.produto?.ativos_detectados) ? r.produto.ativos_detectados : null,
      veredito: r.veredito ?? null, compat: typeof r.compatibilidade === 'number' ? r.compatibilidade : null,
      avisosAnalise: Array.isArray(r.avisos) ? r.avisos : null,
    }, { pregnancyStatus: u?.pregnancy_status ?? null, tipoPele: u?.tipo_pele ?? null });
    if (av.nivel === 'forte') {
      haptics.warning();
      Alert.alert(t('Atenção'), av.texto ? t(av.texto) : t('Esse produto pede cuidado na sua pele.'), [
        { text: t('Cancelar'), style: 'cancel' },
        { text: t('Adicionar mesmo assim'), style: 'destructive', onPress: () => { void fazer(); } },
      ]);
    } else {
      await fazer();
    }
  };

  const desfazer = async () => {
    if (!aviso) return;
    const d = aviso.desfazer;
    haptics.tap();
    mostrarAviso(null);
    try {
      const uid = await getUserId();
      if (!uid) return;
      await desfazerAdicao(uid, d);
      invalidateCache(`minharotina:${uid}`);
      col.recheck();
      setRotinaEstado('livre');
    } catch {
      Alert.alert(t('Não deu para desfazer'), t('Abra a Rotina e remova o passo por lá.'));
    }
  };

  // Recorte sem fundo (Fase 3): o servidor faz em segundo plano depois da análise e ele é
  // usado na estante e nos "Escaneados". AQUI NÃO (18/nov/2026, pedido do produto): o
  // resultado logo depois do scan mostra a foto que ela tirou, com a mão — antes a tela
  // esperava o recorte e trocava a foto (ficava em branco no meio da troca).

  // 81t/81u · "Compartilhar com o grupo?" no FIM do scan: abre quando ela fecha o
  // resultado (aberta por cima da análise, cobriria o que ela acabou de escanear). Uma
  // vez por resultado; não abre no fluxo "Escolher produto" da Rotina. Compartilhar põe
  // o produto no mural ("Escaneou …", foto do scan) e dá a carta produto_grupo (1/dia).
  // `pedirAvaliacao: false` depois de compartilhar: o pedido da App Store cairia em cima da carta.
  const fechar = (pedirAvaliacao = true) => { if (pedirAvaliacao) requestAppReview(); router.replace((veioDaRotina ? '/(app)/protocolo' : '/(app)/recomendacao-produtos') as any); };
  const folhaVista = useRef(false);
  const [folhaGrupo, setFolhaGrupo] = useState(false);
  const [compartilhando, setCompartilhando] = useState(false);
  const podeCompartilhar = !veioDaRotina && !alvo && r?.status === 'ok' && !!r?.scan_id;
  const aoFechar = () => {
    if (podeCompartilhar && !folhaVista.current) { folhaVista.current = true; setFolhaGrupo(true); return; }
    fechar();
  };
  // Pop-up "Compartilhar com o grupo?": os grupos ATIVADOS (05/nov/2026, ativar/desativar por grupo).
  const compartilhar = async (grupos: string[]) => {
    if (!grupos.length) return;
    setCompartilhando(true);
    try {
      const res = await compartilharProduto(r.scan_id, grupos);
      if (!res.ok) { Alert.alert(res.motivo === 'filtro' ? t('Essa foto não pode ser publicada no grupo. Tente outra.') : t('Não deu para compartilhar agora'), res.motivo === 'filtro' ? undefined : t('Tente de novo em instantes.')); return; }
      trackFora('compartilhado', { origem: 'produto', grupos: res.grupos.length, carta: Boolean(res.carta_id) });
      await Promise.all(res.grupos.map((g) => invalidarGrupos(g)));
      haptics.success();
      setFolhaGrupo(false);
      fechar(false);
      if (res.carta_id) setTimeout(() => router.push(`/(carta)/carta?id=${res.carta_id}` as any), 350);
      // Regras novas das cartas: produto no grupo dá pontos sem carta (1/dia) — a barra sobe já.
      else ganhouPontos(res.pontos ?? null);
    } catch {
      Alert.alert(t('Não deu para compartilhar agora'), t('Confira a internet e tente de novo.'));
    } finally {
      setCompartilhando(false);
    }
  };

  return (
    <VoltarPelaBorda onVoltar={aoFechar}>
    <View style={{ flex: 1 }}>
    <ProductAnalysis
      result={productScanResult}
      photoUri={photoUri}
      // Veio da folha "Escolher produto" → fecha de volta na Rotina.
      onClose={aoFechar}
      onRescan={() => router.replace('/(scan)/product-camera' as any)}
      rescanLabel={productScanResult?.status === 'precisa_foto' ? t('Tirar outra foto') : t('Escanear outro produto')}
      colecao={colecaoSrc && col.owned !== null ? { owned: col.owned, busy: col.busy, onToggle: col.toggle } : undefined}
      rotina={!veioDaRotina && !alvo && r?.status === 'ok' && r?.scan_id ? { estado: rotinaEstado, onAdd: () => { void adicionarNaRotina(); } } : undefined}
      identificacao={podeReanalisar ? {
        onCorrigir: CORRIGIR_PRODUTO_NO_SERVIDOR ? () => setCorrigindo(true) : undefined,
        onAnalisarDeNovo: () => reanalisar({ novaAnalise: true }),
      } : undefined}
    />
    <CorrigirProdutoSheet
      aberta={corrigindo}
      alternativas={alternativasDoScan(r)}
      onEscolher={corrigirPara}
      onFechar={() => setCorrigindo(false)}
    />
    {/* "Adicionado à sua rotina da manhã, depois do sérum · Desfazer" */}
    {!!aviso && (
      <Animated.View
        style={{
          position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 88, // acima do botão fixo da estante
          opacity: avisoAnim, transform: [{ translateY: avisoAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
          flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16,
          backgroundColor: '#1F1A1C', shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.2, shadowRadius: 12,
        }}
      >
        <Text style={{ flex: 1, fontSize: 15, lineHeight: 20, color: '#FFFFFF' }}>{aviso.texto}</Text>
        <TouchableOpacity onPress={desfazer} hitSlop={10}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: '#FF8AC0' }}>{t('Desfazer')}</Text>
        </TouchableOpacity>
      </Animated.View>
    )}
    <FolhaCompartilhar
      aberta={folhaGrupo}
      ocupado={compartilhando}
      onCompartilhar={(grupos) => { void compartilhar(grupos); }}
      onCriarGrupo={() => { setFolhaGrupo(false); router.replace('/(app)/seus-grupos?criar=1' as any); }}
      onFechar={() => { setFolhaGrupo(false); fechar(); }}
    />
    </View>
    </VoltarPelaBorda>
  );
}
