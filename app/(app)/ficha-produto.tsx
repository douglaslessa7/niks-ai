// ─────────────────────────────────────────────────────────────────────────────
// Ficha do produto da Rotina (14/dez/2026). Abre ao tocar no produto de um passo da aba Rotina,
// no lugar do card que expandia. Estrutura da referência docs/design/ficha-produto/ (.html, .png);
// fonte, tamanhos e cores são os do app (Home e Rotina: SF Pro do sistema, título 28/700, seção
// 20/600, rosa #FF5EA8, texto #121212, fundo #F9F2F5, cards brancos de canto 22, botão de 48).
// Duas variações, pelo status do produto no passo:
//   · "Sugestão" (ainda não tem): "Por que é bom pra sua pele"; botões "Fechar" e "Já tenho esse".
//   · "Na sua estante" (já tem): "Por que entrou na sua rotina"; botão "Fechar".
// Mesmo formato do detalhe do check-in: foto de ponta a ponta, zoom saindo da miniatura do passo,
// puxar para baixo para sair (casca `components/ui/TelaZoom`).
// Dados: a Rotina entrega o passo e o produto (`lib/fichaProduto.abrirFicha`); nota, motivos,
// avisos e opções são lidos aqui (`carregarFicha`). Bloco sem dado some — nenhum texto de saúde é
// escrito pelo app.
// "Já tenho esse": estante como "tenho", o passo usa esse item, a ficha vira "Na sua estante".
// Opção parecida (ou da lista "Ver todas as opções"): confirma e troca o produto do passo; a
// ficha passa a mostrar o produto novo na hora.
// Modo produto (aberta da aba Produtos, `passo: null`): cabeçalho com a categoria (ou o passo em
// que o produto já está), o veredito embaixo da nota, "Na sua rotina" no lugar das opções (com
// "Usar no passo" quando vale trocar ou o passo está vazio) e, no escaneado, "Ver análise
// completa". "Já tenho esse" aqui só põe na estante, sem mexer na rotina.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CascaZoom, Rolagem, useTelaZoom } from '../../components/ui/TelaZoom';
import { origemDe } from '../../lib/origemZoom';
import { voltar as voltarOu } from '../../lib/navegar';
import { useAppStore } from '../../store/onboarding';
import { haptics } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { DIAS_SEMANA, type PassoRotina, type ProdutoDoPasso } from '../../lib/minhaRotina';
import { diaCurto, diasDoPasso } from '../../lib/frequencia';
import { STATUS_COLECAO } from '../../lib/colecao';
import { invalidarEscolherProduto } from '../../components/rotina/EscolherProdutoSheet';
import { peekUserId } from '../../lib/currentUser';
import { invalidateCache } from '../../lib/cache';
import {
  DADOS_VAZIOS, carregarFicha, ehSugestao, fichaAberta, fichaNaMao, guardarQueJaTem, marcarQueJaTem, trocarPorOpcao, usarNoPasso,
  type DadosFicha, type FichaAberta, type LinhaRotina, type Parecida, type Veredito,
} from '../../lib/fichaProduto';

// Cores do app (Home / Rotina / estante).
const BG = '#F9F2F5';
const INK = '#121212';
const MUTED = '#8A8387';
const PINK = '#FF5EA8';
const PINK_TEXT = '#E8468F';
const PINK_DEEP = '#C0206A';
const PINK_SOFT = 'rgba(232,70,143,0.14)';
const AMBER = '#C67C1E';                     // "Use com ressalva" da análise do produto
const AMBER_SOFT = 'rgba(232,161,60,0.15)';
const RED = '#B42318';
const FIO = 'rgba(18,18,18,0.06)';

/** Cor da porcentagem (pedido do Felipe, 14/dez/2026): verde quando combina (75+), âmbar de 40 a
 *  74, vermelho abaixo de 40 — as cores da referência da ficha. */
const corDaNota = (n: number) => (n >= 75 ? '#1E7A4E' : n >= 40 ? '#8A5A00' : RED);
/** Veredito (modo produto): os rótulos da análise do produto, nas cores da nota. */
const VEREDITO: Record<Veredito, { txt: string; cor: string }> = {
  pode_usar: { txt: 'Pode usar', cor: '#1E7A4E' },
  com_ressalva: { txt: 'Use com ressalva', cor: '#8A5A00' },
  evitaria: { txt: 'Eu evitaria', cor: RED },
};

/** "2 minutos" → "Espere 2 minutos"; texto que já diz para esperar fica como está. */
function legendaEspera(tempo: string): string {
  return /^(espere|aguarde|wait)\b/i.test(tempo) ? tempo : t('Espere {{tempo}}', { tempo });
}

type Params = { passo?: string };

export default function FichaProdutoTela() {
  const params = useLocalSearchParams<Params>();
  const f = fichaAberta(params.passo ?? '');
  // Sem a ficha na memória (o app recarregou com a rota aberta): volta para a Rotina.
  useEffect(() => { if (!f) voltarOu('/protocolo' as any); }, [f]);
  if (!f) return null;
  return <Tela key={f.chave} f={f} />;
}

function Tela({ f }: { f: FichaAberta }) {
  const insets = useSafeAreaInsets();
  const setTabBarVisible = useAppStore((s) => s.setTabBarVisible);
  useFocusEffect(useCallback(() => {
    setTabBarVisible(false);
    return () => setTabBarVisible(true);
  }, [setTabBarVisible]));

  // Foto: 390 × 500 na referência, na largura da tela.
  const { width: W } = useWindowDimensions();
  const heroH = Math.round(W * 500 / 390);
  // "Ver análise completa": a ficha sai e, já fora, quem abriu mostra a análise do scan.
  const analiseDepois = useRef(false);
  const z = useTelaZoom({
    origem: origemDe(`ficha:${f.chave}`), fotoH: heroH,
    onSair: () => {
      voltarOu((f.voltarPara ?? '/protocolo') as any);
      if (analiseDepois.current && f.aoVerAnalise) setTimeout(f.aoVerAnalise, 250);
    },
  });

  // O passo e o produto mudam aqui dentro ("Já tenho esse", troca por uma opção).
  // `passo` null = modo produto (aberta da aba Produtos).
  const modoProduto = !f.passo;
  const [passo, setPasso] = useState<PassoRotina | null>(f.passo);
  const [produto, setProduto] = useState<ProdutoDoPasso>(f.produto);
  // Escaneado fora da estante: sem tag; pode marcar "Já tenho esse".
  const foraDaEstante = modoProduto && produto.origem === 'escaneado';
  const sugestao = ehSugestao(produto);
  const podeJaTenho = sugestao || foraDaEstante;
  // Pré-carregada: a base de produtos da Rotina já está na memória (pré-carregada quando a aba
  // ganha foco) e a ficha abre preenchida, no 1º quadro, sem o carregando. Sem ela (aberta logo
  // ao entrar no app), espera a mesma leitura que já está em andamento.
  const [dados, setDados] = useState<DadosFicha | null>(() => fichaNaMao(peekUserId(), f.passo, f.produto));
  const veioPronta = useRef(dados != null).current;
  // Produto mostrado agora: a conferência do produto de abertura não sobrescreve um trocado depois.
  const produtoMostrado = useRef(f.produto.id);
  useEffect(() => {
    // Confere em silêncio (a base relê do servidor se passou de 2 min) e só redesenha se mudou.
    let vivo = true;
    carregarFicha(f.passo, f.produto)
      .then((d) => {
        if (!vivo || produtoMostrado.current !== f.produto.id) return;
        setDados((atual) => (atual && JSON.stringify(atual) === JSON.stringify(d) ? atual : d));
      })
      .catch(() => { if (vivo && produtoMostrado.current === f.produto.id) setDados((atual) => atual ?? DADOS_VAZIOS); });
    return () => { vivo = false; };
  }, [f]);

  const [salvando, setSalvando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(id);
  }, [toast]);
  const [lista, setLista] = useState(false);

  // O produto do passo mudou: relê a base (a estante mudou) e troca produto e dados JUNTOS — a
  // ficha passa do produto antigo para o novo de uma vez, sem um quadro pela metade. Enquanto
  // isso, o botão mostra o carregando.
  const mudou = async (novo: ProdutoDoPasso, aviso = passo?.aviso) => {
    const novoPasso: PassoRotina | null = passo ? { ...passo, produto: novo, aviso: aviso ?? passo.aviso } : null;
    invalidarEscolherProduto();
    f.aoMudar();
    const d = await carregarFicha(novoPasso, novo, true).catch(() => null);
    produtoMostrado.current = novo.id;
    setPasso(novoPasso);
    setProduto(novo);
    if (d) setDados(d);
  };

  const jaTenho = async () => {
    if (salvando) return;
    haptics.tap();
    setSalvando(true);
    try {
      await mudou(await (passo ? marcarQueJaTem(passo, produto) : guardarQueJaTem(produto)));
      haptics.success();
      setToast(t('Pronto! Marcamos que você já tem.'));
    } catch {
      Alert.alert(t('Não deu para salvar'), t('Tente de novo mais tarde.'));
    } finally {
      setSalvando(false);
    }
  };

  const numeroTexto = f.numero ?? f.posicao;
  const trocar = async (op: Parecida) => {
    if (!passo) return;
    setSalvando(true);
    try {
      const r = await trocarPorOpcao(passo, op);
      await mudou(r.produto, r.aviso);
      haptics.success();
      setToast(t('Produto trocado!'));
    } catch {
      Alert.alert(t('Não deu para salvar'), t('Tente de novo mais tarde.'));
    } finally {
      setSalvando(false);
    }
  };
  const confirmarTroca = (op: Parecida) => {
    if (salvando) return;
    haptics.tap();
    const nome = [op.marca, op.nome].filter(Boolean).join(' · ');
    Alert.alert(
      t('Trocar por {{produto}}?', { produto: nome }),
      t('Ele passa a ser o produto do passo {{n}} da sua rotina.', { n: numeroTexto }),
      [
        { text: t('Cancelar'), style: 'cancel' },
        // Chave própria: o "Trocar" do resto do app é "Change" em inglês; aqui é "Swap".
        { text: t('Trocar (ficha)', { defaultValue: 'Trocar' }), isPreferred: true, onPress: () => { setLista(false); void trocar(op); } },
      ],
    );
  };
  const fechar = () => { haptics.tap(); z.sair(); };
  const verAnalise = () => { haptics.tap(); analiseDepois.current = true; z.sair(); };

  // Modo produto: "Usar no passo" de uma linha de "Na sua rotina" (passo vazio ou vale trocar).
  const nomeDoPeriodo = (p: 'am' | 'pm') => (p === 'am' ? t('Manhã') : t('Noite'));
  const usar = async (l: LinhaRotina) => {
    setSalvando(true);
    try {
      const novo = await usarNoPasso(l.passoId, produto);
      const uid = peekUserId();
      if (uid) invalidateCache(`minharotina:${uid}`);
      await mudou(novo);
      haptics.success();
      setToast(t('Produto trocado!'));
    } catch {
      Alert.alert(t('Não deu para salvar'), t('Tente de novo mais tarde.'));
    } finally {
      setSalvando(false);
    }
  };
  const confirmarUso = (l: LinhaRotina) => {
    if (salvando) return;
    haptics.tap();
    Alert.alert(
      t('Trocar por {{produto}}?', { produto: [produto.marca, produto.nome].filter(Boolean).join(' · ') }),
      t('Ele passa a ser o produto do passo {{n}} da sua rotina.', { n: l.numero }),
      [
        { text: t('Cancelar'), style: 'cancel' },
        { text: t('Trocar (ficha)', { defaultValue: 'Trocar' }), isPreferred: true, onPress: () => { void usar(l); } },
      ],
    );
  };

  const img = produto.recorteUrl ?? produto.imagemUrl;
  const titulo = [produto.marca, produto.nome].filter(Boolean).join(' · ');
  // O passo do cabeçalho e do "Como usar": o da Rotina ou, no modo produto, o passo em que o
  // produto já está. Fora de um passo, o cabeçalho mostra a categoria e "Como usar" some.
  const noPasso = dados?.noPasso ?? null;
  const passoUso: PassoRotina | null = passo ?? noPasso?.passo ?? null;
  const numeroCab: number | null = passo ? f.numero : noPasso?.posicao ?? null;
  const anterior = passo ? f.anterior : noPasso?.anterior ?? null;
  const periodo = passoUso ? nomeDoPeriodo(passoUso.periodo) : '';
  const nomePasso = passoUso?.nome?.trim() || '';
  const dias = diasDoPasso(passoUso?.dias ?? null);

  // "Como usar": a instrução do passo e o passo a passo dele, numerados. Legenda só do próprio
  // dado: "Depois de {passo anterior}" no 1º e "Espere {tempo}" no último.
  const itens = passoUso ? [...new Set([passoUso.instrucao?.trim() ?? '', ...(passoUso.comoUsar ?? []).map((x) => x.trim())].filter(Boolean))] : [];
  const tempo = passoUso?.tempoEspera?.trim() || '';
  const legenda = (i: number): string | null => {
    if (i === 0 && anterior) return t('Depois de {{passo}}', { passo: anterior });
    if (i === itens.length - 1 && tempo && (i > 0 || !anterior)) return legendaEspera(tempo);
    return null;
  };

  // Tag no mesmo desenho da tag de status da Rotina (`TagStatusProduto`): ponto + texto.
  const tag = foraDaEstante
    ? null
    : sugestao
      ? { txt: t('Sugestão · você ainda não tem'), ...STATUS_COLECAO.quero_comprar }
      : produto.status === 'acabou'
        ? { txt: t(STATUS_COLECAO.acabou.rotulo), ...STATUS_COLECAO.acabou }
        : { txt: t('Na sua estante · você já tem'), ...STATUS_COLECAO.tenho };
  const tituloPorque = sugestao
    ? t('Por que é bom pra sua pele')
    : passoUso ? t('Por que entrou na sua rotina') : t('Pra sua pele');

  return (
    <CascaZoom
      z={z}
      fundo={BG}
      fotoClara={false}
      sobre={!!toast && (
        <Animated.View key={toast} entering={FadeIn.duration(180)} exiting={FadeOut.duration(220)} pointerEvents="none" style={[s.toast, { bottom: insets.bottom + 24 }]}>
          <Text style={s.toastTxt}>{toast}</Text>
        </Animated.View>
      )}
    >
      <Rolagem largura={z.W} rola={z.rola} rolar={z.rolar} arrasto={z.arrasto} bottom={insets.bottom + 40}>
        {/* ── Foto ── */}
        {/* Fundo branco, como a miniatura do passo; o degradê rosa acompanha o texto (`info`):
            aparece enquanto a ficha cresce e some quando ela volta para a miniatura. */}
        <View style={{ width: z.W, height: heroH, backgroundColor: '#FFFFFF' }}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, z.infoSt]}>
          <Svg width={z.W} height={heroH}>
            <Defs>
              <RadialGradient id="g" cx="50%" cy="45%" r="75%" fx="50%" fy="45%">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="0.55" stopColor="#FCE3EE" />
                <Stop offset="1" stopColor="#F6D3E1" />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={z.W} height={heroH} fill="url(#g)" />
          </Svg>
          </Animated.View>
          {!!img && (
            <ExpoImage key={img} source={{ uri: img }} cachePolicy="memory-disk" contentFit="contain" transition={200}
              style={{ position: 'absolute', left: z.W * 0.18, right: z.W * 0.18, top: heroH * 0.2, bottom: heroH * 0.12 }} />
          )}
          {/* Voltar: o mesmo círculo do detalhe do check-in. */}
          <Animated.View style={[{ position: 'absolute', left: 16, top: insets.top + 6 }, z.infoSt]}>
            <TouchableOpacity activeOpacity={0.7} onPress={z.voltar} style={s.voltar} accessibilityLabel={t('Voltar')} hitSlop={6}>
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path d="m15 18-6-6 6-6" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>
          </Animated.View>
        </View>

        <Animated.View style={[s.corpo, z.infoSt]}>
          {/* ── Passo ── */}
          {passoUso ? (
            <View style={s.passo}>
              <View style={s.passoNum}><Text style={s.passoNumTxt}>{numeroCab ?? ''}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.passoTit} numberOfLines={1}>{numeroCab ? t('Passo {{n}} · {{periodo}}', { n: numeroCab, periodo }) : periodo}</Text>
                {!!nomePasso && <Text style={s.passoSub} numberOfLines={1}>{nomePasso}</Text>}
              </View>
            </View>
          ) : (
            <Text style={s.passoTit} numberOfLines={1}>{dados?.categoria ? t(dados.categoria) : t('Produto')}</Text>
          )}

          {/* ── Nome + tag ── */}
          <View style={{ gap: 10 }}>
            <Text style={s.h1}>{titulo}</Text>
            {!!tag && (
              <View style={[s.tag, { backgroundColor: tag.fundo }]} accessibilityLabel={tag.txt}>
                <View style={[s.tagPonto, { backgroundColor: tag.cor }]} />
                <Text style={[s.tagTxt, { color: tag.cor }]}>{tag.txt}</Text>
              </View>
            )}
          </View>

          {!dados ? (
            <ActivityIndicator color={PINK} style={{ marginTop: 24 }} />
          ) : (
            <Animated.View entering={veioPronta ? undefined : FadeIn.duration(220)} style={{ gap: 14 }}>
              {/* ── Nota ── */}
              {dados.nota != null && (
                <View style={[s.card, { paddingVertical: 18, alignItems: 'center', gap: 2 }]}>
                  <Text style={[s.nota, { color: corDaNota(dados.nota) }]}>{dados.nota}%</Text>
                  <Text style={s.notaSub}>{t('compatível com a sua pele')}</Text>
                  {modoProduto && !!dados.veredito && (
                    <Text style={[s.veredito, { color: VEREDITO[dados.veredito].cor }]}>{t(VEREDITO[dados.veredito].txt)}</Text>
                  )}
                </View>
              )}

              {/* ── Por que + Fique de olho ── */}
              {(dados.porque.length > 0 || dados.avisos.length > 0) && (
                <>
                  <Text style={s.h2}>{tituloPorque}</Text>
                  <View style={[s.card, s.cardLista]}>
                    {[
                      ...dados.porque.map((l) => ({ tipo: 'ok' as const, rotulo: l.rotulo, texto: l.texto })),
                      ...dados.avisos.map((a) => ({ tipo: 'olho' as const, rotulo: t('Fique de olho'), texto: a })),
                    ].map((l, i, arr) => (
                      <View key={i} style={[s.linha, i < arr.length - 1 && s.fio]}>
                        <View style={[s.icone, { backgroundColor: l.tipo === 'ok' ? PINK_SOFT : AMBER_SOFT }]}>
                          {l.tipo === 'ok' ? (
                            <Svg width={20} height={20} viewBox="0 0 24 24"><Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={PINK_DEEP} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /></Svg>
                          ) : (
                            <Svg width={20} height={20} viewBox="0 0 24 24"><Circle cx={12} cy={12} r={9} fill="none" stroke={AMBER} strokeWidth={2.2} /><Path d="M12 7.5v5.5M12 16.5h.01" fill="none" stroke={AMBER} strokeWidth={2.2} strokeLinecap="round" /></Svg>
                          )}
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          {!!l.rotulo && <Text style={[s.legenda, l.tipo === 'olho' && { color: AMBER }]}>{l.rotulo}</Text>}
                          <Text style={s.texto}>{l.texto}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              )}

              {/* ── Na sua rotina (modo produto): já é o produto, passo vazio ou a comparação ── */}
              {modoProduto && !!dados.naRotina?.length && (
                <>
                  <Text style={s.h2}>{t('Na sua rotina')}</Text>
                  <View style={[s.card, s.cardLista]}>
                    {dados.naRotina.map((l, i, arr) => <LinhaNaRotina key={l.key} l={l} fio={i < arr.length - 1} periodo={nomeDoPeriodo(l.periodo)} salvando={salvando} onUsar={() => confirmarUso(l)} />)}
                  </View>
                </>
              )}

              {/* ── Como usar (só quando o produto está num passo) ── */}
              {!!passoUso && (<>
              <Text style={s.h2}>{t('Como usar')}</Text>
              <View style={[s.card, { paddingTop: 16, paddingHorizontal: 16, paddingBottom: itens.length ? 2 : 16 }]}>
                <View style={[s.dias, itens.length > 0 && [s.fio, { paddingBottom: 14 }]]}>
                  {DIAS_SEMANA.map((d) => {
                    const on = !dias || dias.includes(d);
                    return (
                      <View key={d} style={s.dia}>
                        <Text style={s.diaTxt}>{diaCurto(d)}</Text>
                        <View style={[s.diaBola, on ? s.diaBolaOn : { backgroundColor: BG }]}>
                          <View style={[s.diaPonto, { backgroundColor: on ? '#FFFFFF' : '#E3D3DB' }]} />
                        </View>
                      </View>
                    );
                  })}
                </View>
                {itens.map((it, i) => {
                  const lg = legenda(i);
                  return (
                    <View key={i} style={[s.linha, { gap: 14 }, i < itens.length - 1 && s.fio]}>
                      <Text style={s.numItem}>{i + 1}</Text>
                      <View style={{ flex: 1, gap: 2 }}>
                        {!!lg && <Text style={s.legenda}>{lg}</Text>}
                        <Text style={s.texto}>{it}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
              </>)}

              {/* ── Opções parecidas ── */}
              {dados.parecidas.length > 0 && (
                <>
                  <Text style={s.h2}>{t('Opções parecidas')}</Text>
                  <View style={[s.card, s.cardLista]}>
                    {dados.parecidas.map((p, i, arr) => <LinhaParecida key={p.key} p={p} fio={i < arr.length - 1} onPress={() => confirmarTroca(p)} />)}
                  </View>
                  {dados.opcoes.length > dados.parecidas.length && (
                    <TouchableOpacity activeOpacity={0.6} onPress={() => { haptics.tap(); setLista(true); }} style={s.verTodas}>
                      <Text style={s.verTodasTxt}>{t('Ver todas as opções ({{total}})', { total: dados.opcoes.length })}</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}

              {/* ── Escaneado: a análise completa (a mesma tela do resultado do scan) ── */}
              {!!f.aoVerAnalise && (
                <TouchableOpacity activeOpacity={0.6} onPress={verAnalise} style={s.verTodas}>
                  <Text style={s.verTodasTxt}>{t('Ver análise completa')}</Text>
                </TouchableOpacity>
              )}

              {/* ── Botões ── */}
              <View style={s.botoes}>
                {podeJaTenho ? (
                  <>
                    <TouchableOpacity activeOpacity={0.8} onPress={fechar} style={[s.botao, s.botaoBranco]}>
                      <Text style={[s.botaoTxt, { color: PINK_TEXT }]}>{t('Fechar')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity activeOpacity={0.85} onPress={jaTenho} disabled={salvando} style={[s.botao, s.botaoRosa, { flex: 1.3 }]}>
                      {salvando
                        ? <ActivityIndicator color="#FFFFFF" />
                        : <Text style={[s.botaoTxt, { color: '#FFFFFF' }]}>{t('Já tenho esse')}</Text>}
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity activeOpacity={0.85} onPress={fechar} disabled={salvando} style={[s.botao, s.botaoRosa]}>
                    {salvando
                      ? <ActivityIndicator color="#FFFFFF" />
                      : <Text style={[s.botaoTxt, { color: '#FFFFFF' }]}>{t('Fechar')}</Text>}
                  </TouchableOpacity>
                )}
              </View>
            </Animated.View>
          )}
        </Animated.View>
      </Rolagem>

      {/* ── Todas as opções do passo: folha nativa, mesmas linhas da ficha ── */}
      <Modal visible={lista} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setLista(false)}>
        <View style={{ flex: 1, backgroundColor: BG }}>
          <View style={s.listaTopo}>
            <Text style={[s.h2, { marginTop: 0, flex: 1 }]}>{t('Opções parecidas')}</Text>
            <TouchableOpacity activeOpacity={0.6} onPress={() => { haptics.tap(); setLista(false); }} hitSlop={10}>
              <Text style={s.verTodasTxt}>{t('Fechar')}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
            <View style={[s.card, s.cardLista]}>
              {(dados?.opcoes ?? []).map((p, i, arr) => <LinhaParecida key={p.key} p={p} fio={i < arr.length - 1} onPress={() => confirmarTroca(p)} />)}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </CascaZoom>
  );
}

/** O que o NIKS acha da troca: rótulo e cor (as cores da nota). */
const VEREDITO_TROCA: Partial<Record<LinhaRotina['veredito'], { txt: string; cor: string }>> = {
  recomenda: { txt: 'O NIKS recomenda a troca', cor: '#1E7A4E' },
  vazio: { txt: 'O NIKS recomenda', cor: '#1E7A4E' },
  tanto_faz: { txt: 'Tanto faz', cor: '#8A5A00' },
  nao_recomenda: { txt: 'O NIKS não recomenda a troca', cor: RED },
  mesmo: { txt: 'Já está na sua rotina', cor: STATUS_COLECAO.tenho.cor },
};

/** Um passo de "Na sua rotina": o produto que ela usa nele, o veredito da troca e o botão. */
function LinhaNaRotina({ l, fio, periodo, salvando, onUsar }: { l: LinhaRotina; fio: boolean; periodo: string; salvando: boolean; onUsar: () => void }) {
  if (l.veredito === 'sem_passo') {
    return <View style={[s.linha, fio && s.fio]}><Text style={s.texto}>{l.motivo}</Text></View>;
  }
  const v = VEREDITO_TROCA[l.veredito];
  const destaque = l.veredito === 'recomenda' || l.veredito === 'vazio';
  return (
    <View style={[{ paddingVertical: 14, gap: 10 }, fio && s.fio]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[s.icone, { backgroundColor: BG }]}>
          {l.atual?.img ? (
            <ExpoImage source={{ uri: l.atual.img }} cachePolicy="memory-disk" contentFit="contain" style={{ width: 38, height: 38 }} />
          ) : (
            <Svg width={18} height={30} viewBox="0 0 28 44"><Rect x={9} y={2} width={10} height={8} rx={2} fill="#F4C2D7" /><Rect x={4} y={10} width={20} height={32} rx={6} fill="#FCE3EE" /></Svg>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.legenda} numberOfLines={1}>{t('Passo {{n}} · {{periodo}}', { n: l.numero, periodo })}</Text>
          <Text style={s.texto} numberOfLines={2}>{l.atual?.nome || (l.nomePasso ? t('{{passo}} · sem produto', { passo: l.nomePasso }) : t('Passo sem produto'))}</Text>
        </View>
      </View>
      {(!!v || !!l.motivo) && (
        <View style={{ gap: 2 }}>
          {!!v && <Text style={[s.vereditoTroca, { color: v.cor }]}>{t(v.txt)}</Text>}
          {!!l.motivo && <Text style={s.motivo}>{l.motivo}</Text>}
        </View>
      )}
      {l.podeUsar && (
        <TouchableOpacity activeOpacity={0.85} disabled={salvando} onPress={onUsar} style={[s.usar, destaque ? { backgroundColor: PINK } : { backgroundColor: PINK_SOFT }]}>
          <Text style={[s.usarTxt, { color: destaque ? '#FFFFFF' : PINK_DEEP }]}>{l.veredito === 'vazio' ? t('Colocar neste passo') : t('Trocar por este')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function LinhaParecida({ p, fio, onPress }: { p: Parecida; fio: boolean; onPress: () => void }) {
  const nome = [p.marca, p.nome].filter(Boolean).join(' · ');
  return (
    <TouchableOpacity activeOpacity={0.6} onPress={onPress} style={[s.linha, fio && s.fio]} accessibilityRole="button" accessibilityLabel={t('Trocar por {{produto}}?', { produto: nome })}>
      <View style={[s.icone, { backgroundColor: BG }]}>
        {p.img ? (
          <ExpoImage source={{ uri: p.img }} cachePolicy="memory-disk" contentFit="contain" style={{ width: 38, height: 38 }} />
        ) : (
          <Svg width={18} height={30} viewBox="0 0 28 44"><Rect x={9} y={2} width={10} height={8} rx={2} fill="#F4C2D7" /><Rect x={4} y={10} width={20} height={32} rx={6} fill="#FCE3EE" /></Svg>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {!!p.rotulo && <Text style={[s.legenda, { fontWeight: '600', color: p.naEstante ? STATUS_COLECAO.tenho.cor : MUTED }]} numberOfLines={1}>{p.rotulo}</Text>}
        <Text style={s.texto} numberOfLines={2}>{nome}</Text>
      </View>
      {(p.compat != null || !!p.faixa) && (
        <View style={{ alignItems: 'flex-end' }}>
          {p.compat != null && <Text style={[s.parecidaNota, { color: corDaNota(p.compat) }]}>{p.compat}%</Text>}
          {!!p.faixa && <Text style={s.legenda}>{'$'.repeat(p.faixa)}</Text>}
        </View>
      )}
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  voltar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(18,18,18,0.34)', alignItems: 'center', justifyContent: 'center' },
  corpo: { paddingTop: 20, paddingHorizontal: 18, gap: 14 },
  passo: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  passoNum: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: PINK, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  passoNumTxt: { fontSize: 15, fontWeight: '600', color: PINK_TEXT },
  passoTit: { fontSize: 17, fontWeight: '600', letterSpacing: -0.4, color: INK },
  passoSub: { marginTop: 1, fontSize: 13, fontWeight: '500', color: MUTED },
  h1: { fontSize: 28, lineHeight: 33, fontWeight: '700', letterSpacing: -0.6, color: INK },
  tag: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10 },
  tagPonto: { width: 6, height: 6, borderRadius: 3 },
  tagTxt: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: -0.1 },
  // Sem sombra: sombra sem caminho é refeita a cada quadro enquanto o cartão encolhe (queda de
  // quadros na saída, 14/dez/2026). A de 4% quase não aparecia.
  card: { backgroundColor: '#FFFFFF', borderRadius: 22 },
  cardLista: { paddingVertical: 2, paddingHorizontal: 16 },
  nota: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.6 },
  notaSub: { fontSize: 15, letterSpacing: -0.2, color: MUTED },
  veredito: { marginTop: 6, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  usar: { height: 44, borderRadius: 100, alignItems: 'center', justifyContent: 'center' },
  usarTxt: { fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  vereditoTroca: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  motivo: { fontSize: 15, lineHeight: 20, letterSpacing: -0.2, color: MUTED },
  h2: { marginTop: 14, fontSize: 20, lineHeight: 24, fontWeight: '600', letterSpacing: -0.5, color: INK },
  linha: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 12 },
  fio: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: FIO },
  icone: { width: 44, height: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  legenda: { fontSize: 13, fontWeight: '500', letterSpacing: -0.1, color: MUTED },
  texto: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.3, color: INK },
  dias: { flexDirection: 'row', gap: 4 },
  dia: { flex: 1, alignItems: 'center', gap: 5 },
  diaTxt: { fontSize: 12, fontWeight: '500', color: MUTED },
  diaBola: { width: 33, height: 33, borderRadius: 16.5, alignItems: 'center', justifyContent: 'center' },
  diaBolaOn: { backgroundColor: PINK },
  diaPonto: { width: 8, height: 8, borderRadius: 4 },
  numItem: { width: 14, fontSize: 16, fontWeight: '600', color: MUTED },
  parecidaNota: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  verTodas: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  verTodasTxt: { fontSize: 17, fontWeight: '500', letterSpacing: -0.3, color: PINK_TEXT },
  botoes: { flexDirection: 'row', gap: 10, marginTop: 12 },
  botao: { flex: 1, height: 48, borderRadius: 100, alignItems: 'center', justifyContent: 'center' },
  botaoBranco: { backgroundColor: '#FFFFFF' },
  botaoRosa: { backgroundColor: PINK },
  botaoTxt: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  listaTopo: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingTop: 22, paddingBottom: 14 },
  toast: {
    position: 'absolute', alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 18, borderRadius: 100,
    backgroundColor: 'rgba(18,18,18,0.88)',
  },
  toastTxt: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2, color: '#FFFFFF' },
});
