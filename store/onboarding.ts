import { create } from 'zustand'
import type { CollageGridId } from '../lib/collageGrid'
import { persist, createJSONStorage } from 'zustand/middleware'
import { semRespostasVazias } from '../lib/perfilSeguranca'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from '../lib/supabase'
import type { StickerSpec } from '../lib/stickerSpec'
import { escolherProblema, type AnaliseRapida } from '../lib/analiseRapida'
// Import fixo (16/nov/2026): o `await import()` carregava as cartas como pacote à parte no Metro
// e REINICIAVA o app no meio do cadastro — a retomada gravava a rotina uma segunda vez.
import { marcarRegrasCartas } from '../lib/cartasServidor'
import { camposAceiteTermos } from '../lib/aceiteTermos'

/**
 * Sobe um JPEG (base64) para o bucket privado `scans` e devolve uma signed URL de 1 ano.
 *
 * `prefix` distingue a origem dentro da pasta do usuário (ex.: `'home_'` para a foto de
 * perfil escolhida na galeria). O default `''` preserva o caminho histórico dos scans.
 */
export async function uploadScanPhoto(userId: string, base64: string, prefix = ''): Promise<string> {
  const path = `${userId}/${prefix}${Date.now()}.jpg`;
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
  const { error } = await supabase.storage
    .from('scans')
    .upload(path, bytes.buffer, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  // Signed URL com 1 ano de validade (bucket privado)
  const { data: signed } = await supabase.storage
    .from('scans')
    .createSignedUrl(path, 31536000);
  if (signed?.signedUrl) return signed.signedUrl;
  // Fallback para bucket público
  return supabase.storage.from('scans').getPublicUrl(path).data.publicUrl;
}

export type SkinMetric = {
  score: number
  label: string
  insight: string
}

export type ScanResult = {
  skin_score: number
  skin_type_detected: string
  headline: string
  disclaimer: string
  // Troca de modelo (dez/2026): quem respondeu e se caiu na reserva (só para o Mixpanel).
  ia_modelo?: string
  ia_reserva?: boolean

  // Campos de análise expandida (novo schema)
  skin_type_sebaceous?: 'seca' | 'oleosa' | 'mista' | 'normal'
  skin_phototype?: 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI'
  skin_hydration?: 'desidratada' | 'normal' | 'hidratada'
  barrier_status?: 'integra' | 'levemente_comprometida' | 'comprometida' | 'severamente_comprometida'
  barrier_insight?: string
  acne?: {
    present?: boolean
    lesion_type?: string | null
    severity?: string
    severity_score?: number
    distribution?: string[]
    pattern?: string | null
    score?: number
    label?: string
    insight?: string
  }
  cicatrizes?: {
    present: boolean
    type: string | null
    severity: string | null
    location: string[]
  }
  pigmentacao?: {
    present: boolean
    type: string | null
    location: string[]
    intensity_score: number
    insight: string
  }
  rosacea?: {
    present: boolean
    subtype: string | null
  }
  textura_poros?: {
    pore_visibility: string
    texture: string
    insight: string
  }
  brilho_sebaceo?: {
    intensity: string
    location: string[]
  }
  envelhecimento?: {
    present: boolean
    lines_type: string
    location: string[]
    firmness_loss: string
    skin_age?: number
  }
  area_periocular?: string
  condicoes_secundarias?: string[]
  qualidade_foto?: {
    score: number
    nivel: 'baixa' | 'media' | 'alta'
    notas: string
  }
  confianca_analise?: {
    score: number
    nivel: 'baixa' | 'media' | 'alta'
    campos_incertos: string[]
  }
  prioridade_clinica?: {
    primaria: string
    secundaria: string | null
    justificativa: string
  }
  contraindicacoes?: string[]

  // Campos de UI (mantidos para compatibilidade)
  skin_age?: number
  pontos_fortes?: string[]
  pontos_fracos?: string[]
  skin_strengths?: Array<{
    title: string
    icon: 'shield' | 'drop' | 'sparkle' | 'leaf' | 'sun'
    body: string
  }>
  action_recommendations?: Array<{
    category: string
    text: string
  }>
  region_insights?: Array<{
    region: 'testa' | 'nariz_zona_t' | 'bochechas' | 'queixo_mandibula' | 'area_periocular'
    main_finding: string
    consequence: string
    benefit: string
  }>
  // Card "Suas preocupações" na tela de resultado: a IA conecta os concerns
  // declarados no onboarding com os achados do scan (antes era sobre `objetivo`,
  // removido na Sessão 54; virou `concerns_alignment` na Sessão 55).
  concerns_alignment?: {
    alinhamento: 'confirmado' | 'parcial' | 'divergente'
    regioes_afetadas: string[]
    mensagem: string
  }

  // Pontos do rosto na foto (só a `analyze-skin` do ONBOARDING devolve), normalizados
  // 0–1 (x da esquerda, y do topo da imagem enviada). `eye_left` = olho do lado
  // ESQUERDO da imagem. Usados para encaixar a máscara do scan no resultado (tela 8).
  // null/ausente → a tela enquadra pelo oval da câmera.
  face_landmarks?: Record<
    'eye_left' | 'eye_right' | 'nose_tip' | 'mouth_center' | 'chin' | 'forehead',
    { x: number; y: number }
  > | null

  // Legacy fields (scans antigos armazenados)
  metrics?: Record<string, SkinMetric>
  top_concerns?: string[]
  positive_highlights?: string[]
}

export type ProtocolStep = {
  id: number
  name: string
  ingredient: string
  instruction: string
  steps?: string[]
  color: string
  waitTime?: string | null
  product_suggestions?: string[]
  schedule?: { label: string }
}

export type ProtocolResult = {
  morning: ProtocolStep[]
  night: ProtocolStep[]
  dicas?: string[]
  introduction_warnings: string | null
  introduction_schedule?: string | null
  expected_timeline: {
    two_weeks: string
    one_month: string
    three_months: string
  }
}

export type FoodReportResult = {
  meal_name: string;
  meal_score: number;
  meal_label: string;
  meal_summary: string;
  foods: Array<{
    name: string;
    impact: 'positivo' | 'neutro' | 'negativo';
    evidence: string;
    mechanism: string;
    relevance_to_skin: string;
    substitution: string | null;
  }>;
  highlights: string[];
  watch_out: string[];
  science_note: string;
  disclaimer: string;
}

export type OnboardingData = {
  concerns: string[]
  genero: string | null
  pregnancy_status?: 'none' | 'pregnant' | 'breastfeeding' | 'trying' | null
  birthday: string | null
  skin_type: string | null
  sun_exposure: string | null
  hydration: string | null
  sleep: string | null
  commitment: string | null
  goal_desire?: string | null
  skincare_routine_type?: 'zero' | 'complement' | 'prescribed' | 'unsure' | null
  skincare_routine_description?: string | null
  allergy_type?: 'none' | 'sensitive' | 'reaction' | 'no_history' | null
  allergy_description?: string | null
  // Perguntas da personalização (`(scan)/personalizar`, 04/nov/2026), depois do "Seu caminho".
  // `sunscreen`: 'Todo dia' | 'Às vezes' | 'Não uso' → `users.sunscreen` (a generate-protocol
  // tem regra para quem não usa protetor).
  sunscreen?: string | null
  // `frequency`: "Já usou ácidos ou retinol?" gravado no campo que a generate-protocol já lê
  // ("Iniciante → introdução mais gradual"): 'Iniciante — …' ou 'Intermediário — …'.
  // → `users.frequency`.
  frequency?: string | null
  // `makeup`: 'Quase todo dia' | 'Às vezes' | 'Não'. ⚠️ NÃO tem coluna em `users`: vai só para
  // a rotina gerada no onboarding (o JSON inteiro chega à IA); regenerações depois não o têm.
  makeup?: string | null
  // 1.63 (motor da rotina v2): "Você está tomando isotretinoína?" ('sim' | 'nao' → users.isotretinoina;
  // 'sim' = nenhum ativo forte) e "Como você quer montar sua rotina?" ('1' | '2' | '3' = faixa
  // do catálogo → users.orcamento_faixa; preferência, nunca filtro).
  isotretinoina?: string | null
  orcamento?: string | null
  // Pós-compra (14/dez/2026, `pc-modo-rotina`): como a NIKS monta a rotina ('casa' | 'misto' | 'zero')
  // → users.modo_rotina, gravado à parte (`lib/modoRotina.ts`), nunca no upsert de baixo.
  modo_rotina?: 'casa' | 'misto' | 'zero' | null
  // A dor principal que ela VIU (carta de alerta / "DOR PRINCIPAL" das boas-vindas,
  // `escolherProblema`). Preenchida na hora de gerar a rotina; → users.dor_principal.
  dor_principal?: string | null
  // Tela 13 do onboarding novo: horários da rotina ('HH:MM') + fuso IANA do aparelho.
  // Gravados em `users.rotina_*` no `saveToSupabase`. O agendamento das notificações
  // do servidor ainda NÃO os lê (pg_cron segue em 7h/21h fixos).
  rotina_manha_horario?: string | null
  rotina_noite_horario?: string | null
  rotina_fuso?: string | null
}

// Conteúdo recebido pelo share sheet (feature "Compartilhar com o NIKS").
// `id` distingue dois shares seguidos do mesmo conteúdo (guard de consumo único).
export type PendingShare =
  // `pageImageUrl`: foto lida no próprio Safari pelo preprocessor da extensão
  // (JSON-LD Product / og:image). Quando existe, o app usa direto e pula a
  // Edge Function `extrair-imagem-produto`.
  | { id: string; kind: 'url'; sourceUrl: string; title: string | null; pageImageUrl: string | null }
  // Link que já aponta para um arquivo de imagem (foto compartilhada do Safari).
  | { id: string; kind: 'image_url'; imageUrl: string; title: string | null }
  | { id: string; kind: 'image'; imageUri: string; mimeType: string | null }

type AppStore = {
  tabBarTheme: 'light' | 'dark'
  setTabBarTheme: (theme: 'light' | 'dark') => void
  // Niks score do último scan — usado para o tema de cor da home E da logo central da navbar
  skinScore: number | null
  setSkinScore: (score: number | null) => void
  tabBarVisible: boolean
  setTabBarVisible: (visible: boolean) => void
  // produto_id cujo detalhe deve abrir ao entrar em recomendacao-produtos (deep-link da home)
  productDetailTarget: string | null
  setProductDetailTarget: (id: string | null) => void
  // Passo da Minha rotina que espera o produto do "Escanear produto" da folha "Escolher
  // produto" (Fase 2): o resultado do scan (product-result) põe o produto na estante e
  // neste passo. Em memória; `em` = quando foi pedido (vale por poucos minutos) e a
  // Rotina limpa ao voltar ao foco — um scan avulso depois nunca cai num passo.
  rotinaPassoAlvo: { passoId: string; nome: string; periodo: 'am' | 'pm'; em: number } | null
  setRotinaPassoAlvo: (v: { passoId: string; nome: string; periodo: 'am' | 'pm'; em: number } | null) => void
  // Regiões do rosto que ela marcou no mapa do onboarding (`mapa-rosto.tsx`: 'testa' |
  // 'nariz' | 'bochechas' | 'queixo'), para a linha "Região" da rotina pronta
  // (`rotina-pronta-v2.tsx`, 04/nov/2026). FORA do `onboarding` de propósito: não entra na
  // chave da rotina pré-gerada nem vai para a IA. Em memória.
  regioesFoco: string[]
  setRegioesFoco: (v: string[]) => void
  // "Ver todos" da folha "Escolher produto" (estante, escaneados ou recomendados): abre a
  // lista completa na aba Produtos em MODO ESCOLHA — tocar num produto põe no passo e
  // volta à Rotina. Em memória; a aba Produtos limpa ao perder o foco.
  escolhaParaPasso: { passoId: string; nome: string; periodo: 'am' | 'pm'; lista: 'estante' | 'escaneados' | 'recomendados' } | null
  setEscolhaParaPasso: (v: { passoId: string; nome: string; periodo: 'am' | 'pm'; lista: 'estante' | 'escaneados' | 'recomendados' } | null) => void
  subscriptionVerified: boolean
  setSubscriptionVerified: (v: boolean) => void

  // Cupom de influenciadora aplicado no paywall. Aplicado ANTES do signup, quando a
  // usuária ainda não tem sessão — por isso é guardado localmente (persistido, ver
  // partialize) para depois ser ligado ao user_id no cadastro. `rcAppUserId` é o id do
  // RevenueCat usado na validação, guardado para casar a aplicação exata em cupom_aplicacoes.
  appliedCoupon: { codigo: string; rcAppUserId: string } | null
  setAppliedCoupon: (c: { codigo: string; rcAppUserId: string } | null) => void
  // Nome escolhido na tela "Como você quer ser chamada?", capturada AGORA no início
  // do onboarding — antes do signup, quando ainda NÃO há sessão. Guardado localmente
  // (persistido, ver partialize) até o cadastro, onde `saveToSupabase` o grava em
  // `users.nome`. Mesmo ciclo de vida do `appliedCoupon`.
  pendingName: string | null
  setPendingName: (name: string | null) => void
  // Expo Push Token pedido na tela 13b do onboarding — ANTES do cadastro, sem sessão.
  // Persistido (ver partialize, mesmo ciclo do `pendingName`) até o signup, onde o
  // `saveToSupabase` o grava em `users.push_token`.
  pendingPushToken: string | null
  setPendingPushToken: (token: string | null) => void
  // Splash de abertura (`components/SplashOverlay.tsx`). EM MEMÓRIA de propósito
  // (fora do partialize): valem para UMA abertura a frio.
  //   • `splashDestinationReady` — a tela de destino (welcome, paywall ou home já
  //     liberada pelo guard do (app)) avisa que pode ser revelada.
  //   • `splashDone` — a splash terminou o fade; libera o tutorial da home.
  splashDestinationReady: boolean
  markSplashDestinationReady: () => void
  splashDone: boolean
  setSplashDone: (v: boolean) => void
  // Chegada da carta no onboarding (`(carta)/carta?modo=onboarding`, depois do loading do
  // scan): toca UMA vez por onboarding. EM MEMÓRIA (fora do partialize): um refazer do
  // scan, ou sair e voltar, cai direto no resultado.
  cartaChegadaVista: boolean
  setCartaChegadaVista: (v: boolean) => void
  // As DUAS cartas do onboarding (06/nov/2026): até onde ela já foi — a tela da carta retoma
  // daqui se for recriada, e nunca mostra de novo uma carta já raspada. EM MEMÓRIA, como a
  // `cartaChegadaVista`. null = ainda não começou.
  etapaCartaOb: 'boa' | 'boaRaspada' | 'alerta' | 'alertaRaspada' | null
  setEtapaCartaOb: (v: 'boa' | 'boaRaspada' | 'alerta' | 'alertaRaspada' | null) => void
  // Tutorial de preparação do scan (scan-prep-app) — mostrado UMA vez só na vida.
  // Persistido (ver partialize): depois de visto, o botão "Escanear" vai direto à câmera.
  scanTutorialSeen: boolean
  setScanTutorialSeen: (v: boolean) => void

  // ── Tutorial de primeiro acesso da HOME (coach marks) ───────────────────────
  // Dois campos, ambos persistidos, porque a pergunta "quem vê?" não é "já viu?":
  // é "ENTROU AGORA pelo onboarding?". Um flag só (`seen`, default false) faria o
  // tutorial aparecer para TODA usuária que atualizasse o app — exatamente o que
  // não pode acontecer.
  //   • `homeTutorialPending` — ARMADO no fim do onboarding (`notifications.tsx`,
  //     o único caminho de usuária nova até a home). Quem faz login numa conta
  //     existente, em qualquer aparelho, nunca passa por lá → nunca arma.
  //   • `homeTutorialSeen` — trava permanente, gravada ao concluir a última parada.
  // Persistidos porque o app pode morrer entre o onboarding e a home (armado) e
  // porque "uma vez na vida" tem de sobreviver a fechar o app (visto).
  // ⚠️ Os dois são do APARELHO, não da conta. A verdade de "esta CONTA já viu" mora
  // em `users.home_tutorial_seen_at` (ver `lib/homeTutorial.ts`): estes flags são um
  // CACHE local dela, para o tutorial não piscar enquanto a resposta do servidor não
  // chega. Quem manda é o servidor.
  homeTutorialPending: boolean
  armHomeTutorial: () => void
  homeTutorialSeen: boolean
  finishHomeTutorial: () => void
  /** Aplica no cache local o "já viu" que veio do servidor. Não escreve no banco. */
  markHomeTutorialSeen: () => void
  /**
   * Zera SÓ os flags do tutorial da home — usado no logout (`clearLocalData`).
   * ⚠️ Não mexe no `scanTutorialSeen` de propósito: aquele é do aparelho mesmo, e
   * zerá-lo faria quem sai e volta na MESMA conta rever o tutorial das 6 fotos.
   */
  clearHomeTutorialFlags: () => void
  /** Só em __DEV__: rearma o tutorial para poder testar sem reinstalar o app. */
  replayHomeTutorial: () => void
  onboarding: OnboardingData
  // 14/dez/2026: respostas do onboarding AINDA NÃO gravadas numa conta (ISO da primeira delas).
  // Com ela preenchida, `onboarding` vai para o disco (ver partialize): o app pode fechar entre a
  // primeira resposta e o cadastro sem perder nada. `saveToSupabase` (perfil gravado) e `reset`
  // zeram — aí o disco esquece as respostas. Só as respostas: a foto continua só na memória.
  respostasPendentesEm: string | null
  setOnboardingField: <K extends keyof OnboardingData>(key: K, value: OnboardingData[K]) => void
  scanSource: 'onboarding' | 'app'
  setScanSource: (source: 'onboarding' | 'app') => void
  scanResult: ScanResult | null
  scanImageUri: string | null
  setScanResult: (result: ScanResult, imageUri: string) => void
  // Análise RÁPIDA do scan do onboarding (`lib/analiseRapida.ts`, 06/nov/2026): o que a carta
  // usa, ANTES da compra. O relatório completo (`scanResult`) só chega depois da compra
  // (`lib/onboardingPrefetch.ts`). EM MEMÓRIA (fora do partialize); depois da compra vai para
  // o registro da compra pendente (`lib/compraPendente.ts`).
  analiseRapida: AnaliseRapida | null
  setAnaliseRapida: (v: AnaliseRapida | null) => void
  foodImageBase64: string | null
  foodImageMimeType: string | null
  setFoodImage: (base64: string, mimeType: string) => void
  productImageBase64: string | null
  productImageMimeType: string | null
  setProductImage: (base64: string, mimeType: string) => void
  productScanResult: any | null
  setProductScanResult: (result: any | null) => void
  // Feature "Compartilhar com o NIKS": conteúdo vindo do share sheet, aguardando o
  // guard de assinatura do (app) liberar. Em memória de propósito (fora do
  // `partialize`) — é hand-off de vida curta, e a extensão guarda o original no App Group.
  pendingShare: PendingShare | null
  setPendingShare: (share: PendingShare | null) => void
  // Link de onde o produto veio e o título da página (og:title) — separados da
  // imagem para não misturar os dois. Só existem no fluxo de share por link.
  productSourceUrl: string | null
  productSourceTitle: string | null
  setProductSource: (url: string | null, title: string | null) => void
  // Colagem do Story (feature Compartilhar): URIs das fotos, na ordem das células.
  // Viajam pelo store, nunca por router params (truncam no bridge do RN).
  collagePhotos: string[]
  setCollagePhotos: (uris: string[]) => void
  // Grade escolhida na `share-capture` (bandeja de layout, molde do Instagram). Viaja
  // junto com `collagePhotos` porque a colagem final NÃO consegue mais deduzir o layout
  // da quantidade de fotos: 2 fotos podem ser empilhadas ou lado a lado. Fora do
  // `partialize` pelo mesmo motivo que as fotos — é hand-off de tela, de vida curta.
  collageGrid: CollageGridId
  setCollageGrid: (id: CollageGridId) => void
  // Adesivo escolhido na bandeja de `share-preview`. `null` = ainda não escolheu →
  // a tela cai no padrão (só o Niks score). Guardado no store, e não em state local,
  // para sobreviver ao vai-e-vem entre `share-capture` e `share-preview`.
  stickerSpec: StickerSpec | null
  setStickerSpec: (spec: StickerSpec | null) => void
  // Se a bandeja já subiu sozinha nesta sessão. ⚠️ NÃO persistir (ver `partialize`):
  // é exatamente a lista branca que faz a bandeja voltar a subir no cold start.
  stickerSheetSeen: boolean
  setStickerSheetSeen: (v: boolean) => void
  // Foto crua recém-escolhida na galeria, a caminho da tela de ajuste (`(foto)/ajustar-foto`).
  // Mesma regra da colagem: viaja pelo store, nunca por router params. É só um hand-off —
  // a foto definitiva é persistida em `users.foto_home_url`.
  homePhotoDraft: { uri: string; width: number; height: number } | null
  setHomePhotoDraft: (d: { uri: string; width: number; height: number } | null) => void
  skinImageBase64: string | null
  skinImageUri: string | null
  setSkinImage: (base64: string, uri: string) => void
  // Scan multi-foto (só dentro do app): as 3 imagens que vão para a IA, em base64,
  // na ordem [neutra_alta, layoutA (2×2 de expressões), layoutB (2 perfis)].
  // Vazio no scan de 1 foto do onboarding — é isso que `loading-dentro-app` usa para
  // decidir entre o payload multi e o payload single.
  // ⚠️ NUNCA persistir (ver o `partialize` no fim do arquivo): ~1 MB de base64.
  skinCollagesBase64: string[]
  // Formato das imagens de `skinCollagesBase64` — vai como `scanLayout` à `analyze-skin-app`:
  // 'expressions_v1' = [neutra, 2×2 de expressões, 2 perfis] (`camera-multi`, aposentada);
  // 'turns_v1' = [frente, virada para um lado, virada para o outro], fotos avulsas tiradas
  // sozinhas durante o giro da cabeça (`camera?modo=app`, out/2026). null = 1 foto.
  skinScanLayout: 'expressions_v1' | 'turns_v1' | null
  // Pontos do rosto na foto de frente, achados pelo próprio iPhone (Vision) logo depois da
  // foto (`camera.tsx`). Os pontinhos do relatório (`resultado-scan`) preferem estes aos
  // `face_landmarks` estimados pela IA. null = sem módulo/rosto (vale o da IA). Não persiste.
  skinFaceLandmarks: Record<'eye_left' | 'eye_right' | 'nose_tip' | 'mouth_center' | 'chin' | 'forehead', { x: number; y: number }> | null
  // Fotos de LADO do giro do scan do ONBOARDING (10/nov/2026), em base64: as que saíram
  // durante o círculo (0, 1 ou 2; o scan não espera por elas). Vão SÓ para a análise
  // completa, depois da compra (`lib/onboardingPrefetch.ts`); a análise rápida usa só a
  // frente. Só em memória — ⚠️ NUNCA persistir (fora do `partialize`). Na compra viram
  // arquivos de compra pendente (`lib/compraPendente.ts`), apagados com o registro.
  skinLadosBase64: string[]
  setSkinLados: (lados: string[]) => void
  // Setter ATÔMICO do scan multi-foto. Existe para não haver um render intermediário
  // com a foto neutra nova ao lado das colagens do scan anterior.
  setSkinScanImages: (
    neutral: { base64: string; uri: string },
    collages: string[],
    layout?: 'expressions_v1' | 'turns_v1',
  ) => void
  skinScanId: string | null
  protocolResult: ProtocolResult | null
  setProtocolResult: (result: ProtocolResult) => void
  protocolGenerating: boolean
  setProtocolGenerating: (v: boolean) => void
  // Rotina pré-gerada no onboarding, ANTES da conta (`lib/onboardingPrefetch.ts`).
  // `key` = relatório + respostas que a geraram; o signup só a aproveita se a chave
  // ainda bate. EM MEMÓRIA (fora do partialize): app fechado → o signup gera de novo.
  prefetchedProtocol: { key: string; result: ProtocolResult } | null
  setPrefetchedProtocol: (v: { key: string; result: ProtocolResult } | null) => void
  // Regeneração do protocolo no 1º scan in-app: roda em background. Ambos EM MEMÓRIA
  // (fora do partialize): guard de "já rodando nesta sessão" + promessa do modal.
  regenInFlight: boolean
  setRegenInFlight: (v: boolean) => void
  routineUpdatingNotice: boolean
  setRoutineUpdatingNotice: (v: boolean) => void
  selectedScan: { result: ScanResult; imageUri: string } | null
  setSelectedScan: (scan: { result: ScanResult; imageUri: string } | null) => void
  selectedFoodResult: FoodReportResult | null
  setSelectedFoodResult: (result: FoodReportResult | null) => void
  selectedFoodImageUrl: string | null
  setSelectedFoodImageUrl: (url: string | null) => void
  niksChatMode: 'empty' | 'active'
  setNiksChatMode: (mode: 'empty' | 'active') => void
  skinPreviewUrl: string | null
  setSkinPreviewUrl: (url: string | null) => void
  /** Grava o onboarding na conta: `perfil` = a linha de `users` (+ marca as regras novas das
   *  cartas); `scan` = a foto no bucket `scans` + a linha de `skin_scans` (só com relatório).
   *  Padrão: os dois. Desde 06/nov/2026 o signup grava só o perfil (o relatório completo só
   *  chega depois da compra) e a tela de espera (`loading-rotina`) grava os dois. */
  saveToSupabase: (userId: string, opts?: { perfil?: boolean; scan?: boolean; termos?: boolean; scanCriadoEm?: string | null }) => Promise<void>
  reset: () => void
}

const initialOnboarding: OnboardingData = {
  concerns: [],
  genero: null,
  pregnancy_status: null,
  birthday: null,
  skin_type: null,
  sun_exposure: null,
  hydration: null,
  sleep: null,
  commitment: null,
  goal_desire: null,
  skincare_routine_type: null,
  skincare_routine_description: null,
  allergy_type: null,
  allergy_description: null,
  sunscreen: null,
  frequency: null,
  makeup: null,
  isotretinoina: null,
  orcamento: null,
  modo_rotina: null,
  dor_principal: null,
  rotina_manha_horario: null,
  rotina_noite_horario: null,
  rotina_fuso: null,
}

export const useAppStore = create<AppStore>()(persist((set, get) => ({
  tabBarTheme: 'light',
  setTabBarTheme: (theme) => set({ tabBarTheme: theme }),
  skinScore: null,
  setSkinScore: (score) => set({ skinScore: score }),
  tabBarVisible: true,
  setTabBarVisible: (visible) => set({ tabBarVisible: visible }),

  productDetailTarget: null,
  setProductDetailTarget: (id) => set({ productDetailTarget: id }),
  rotinaPassoAlvo: null,
  setRotinaPassoAlvo: (v) => set({ rotinaPassoAlvo: v }),
  regioesFoco: [],
  setRegioesFoco: (v) => set({ regioesFoco: v }),
  escolhaParaPasso: null,
  setEscolhaParaPasso: (v) => set({ escolhaParaPasso: v }),
  subscriptionVerified: false,
  setSubscriptionVerified: (v) => set({ subscriptionVerified: v }),

  appliedCoupon: null,
  setAppliedCoupon: (c) => set({ appliedCoupon: c }),
  pendingName: null,
  setPendingName: (name) => set({ pendingName: name }),
  pendingPushToken: null,
  setPendingPushToken: (token) => set({ pendingPushToken: token }),
  splashDestinationReady: false,
  markSplashDestinationReady: () => set({ splashDestinationReady: true }),
  splashDone: false,
  setSplashDone: (v) => set({ splashDone: v }),
  cartaChegadaVista: false,
  setCartaChegadaVista: (v) => set({ cartaChegadaVista: v }),
  etapaCartaOb: null,
  setEtapaCartaOb: (v) => set({ etapaCartaOb: v }),
  scanTutorialSeen: false,
  setScanTutorialSeen: (v) => set({ scanTutorialSeen: v }),

  homeTutorialPending: false,
  homeTutorialSeen: false,
  armHomeTutorial: () => set({ homeTutorialPending: true }),
  // Desarma E tranca: `pending` sozinho reabriria o tutorial no próximo cold start
  // se a gravação de `seen` falhasse; `seen` sozinho não distinguiria usuária nova.
  finishHomeTutorial: () => set({ homeTutorialPending: false, homeTutorialSeen: true }),
  markHomeTutorialSeen: () => set({ homeTutorialSeen: true }),
  // ⚠️ Chamado no LOGOUT. Sem isto, o `seen: true` da conta anterior continuava em
  // memória (o `persist.clearStorage()` limpa o disco, não o estado) e a PRÓXIMA
  // conta criada no mesmo aparelho nunca via o tutorial — e ainda regravava o
  // `seen: true` herdado no disco dela.
  clearHomeTutorialFlags: () => set({ homeTutorialPending: false, homeTutorialSeen: false }),
  replayHomeTutorial: () => set({ homeTutorialPending: true, homeTutorialSeen: false }),
  onboarding: initialOnboarding,
  scanSource: 'onboarding',
  scanResult: null,
  scanImageUri: null,
  foodImageBase64: null,
  foodImageMimeType: null,
  productImageBase64: null,
  productImageMimeType: null,
  productScanResult: null,
  skinImageBase64: null,
  skinImageUri: null,
  skinCollagesBase64: [],
  skinScanLayout: null,
  skinFaceLandmarks: null,
  skinLadosBase64: [],
  skinScanId: null,
  protocolResult: null,
  protocolGenerating: false,
  selectedScan: null,
  selectedFoodResult: null,
  selectedFoodImageUrl: null,

  setScanSource: (source) => set({ scanSource: source }),

  setOnboardingField: (key, value) =>
    set((state) => ({
      onboarding: { ...state.onboarding, [key]: value },
      // Hora da PRIMEIRA resposta ainda sem conta: só conta criada depois dela recebe estas
      // respostas (`lib/respostasDoAparelho.ts`).
      respostasPendentesEm: state.respostasPendentesEm ?? new Date().toISOString(),
    })),
  respostasPendentesEm: null,

  setScanResult: (result, imageUri) =>
    set({ scanResult: result, scanImageUri: imageUri }),
  analiseRapida: null,
  setAnaliseRapida: (v) => set({ analiseRapida: v }),

  setProductImage: (base64, mimeType) => {
    console.log('setProductImage called, size KB:', Math.round((base64.length * 0.75) / 1024))
    set({ productImageBase64: base64, productImageMimeType: mimeType })
  },

  setProductScanResult: (result) => set({ productScanResult: result }),

  pendingShare: null,
  setPendingShare: (share) => set({ pendingShare: share }),
  productSourceUrl: null,
  productSourceTitle: null,
  setProductSource: (url, title) => set({ productSourceUrl: url, productSourceTitle: title }),

  collagePhotos: [],
  setCollagePhotos: (uris) => set({ collagePhotos: uris }),
  collageGrid: 'grid4',
  setCollageGrid: (id) => set({ collageGrid: id }),
  stickerSpec: null,
  setStickerSpec: (spec) => set({ stickerSpec: spec }),
  stickerSheetSeen: false,
  setStickerSheetSeen: (v) => set({ stickerSheetSeen: v }),
  homePhotoDraft: null,
  setHomePhotoDraft: (d) => set({ homePhotoDraft: d }),

  setFoodImage: (base64, mimeType) => {
    console.log('setFoodImage called, size KB:', Math.round((base64.length * 0.75) / 1024))
    set({ foodImageBase64: base64, foodImageMimeType: mimeType })
  },

  // Caminho de 1 foto (onboarding e galeria em __DEV__). LIMPA as colagens de propósito:
  // sem isso, um scan de 1 foto feito depois de um scan multi reenviaria à IA as
  // colagens antigas junto com a foto nova.
  setSkinImage: (base64, uri) => set({ skinImageBase64: base64, skinImageUri: uri, skinCollagesBase64: [], skinScanLayout: null, skinFaceLandmarks: null, skinLadosBase64: [] }),
  setSkinLados: (lados) => set({ skinLadosBase64: lados }),
  setSkinScanImages: (neutral, collages, layout = 'expressions_v1') =>
    set({ skinImageBase64: neutral.base64, skinImageUri: neutral.uri, skinCollagesBase64: collages, skinScanLayout: layout, skinFaceLandmarks: null, skinLadosBase64: [] }),

  setProtocolResult: (result) => set({ protocolResult: result }),
  setProtocolGenerating: (v) => set({ protocolGenerating: v }),
  prefetchedProtocol: null,
  setPrefetchedProtocol: (v) => set({ prefetchedProtocol: v }),
  regenInFlight: false,
  setRegenInFlight: (v) => set({ regenInFlight: v }),
  routineUpdatingNotice: false,
  setRoutineUpdatingNotice: (v) => set({ routineUpdatingNotice: v }),

  setSelectedScan: (scan) => set({ selectedScan: scan }),

  setSelectedFoodResult: (result) => set({ selectedFoodResult: result }),

  setSelectedFoodImageUrl: (url) => set({ selectedFoodImageUrl: url }),

  niksChatMode: 'empty',
  setNiksChatMode: (mode) => set({ niksChatMode: mode }),
  skinPreviewUrl: null,
  setSkinPreviewUrl: (url) => set({ skinPreviewUrl: url }),

  saveToSupabase: async (userId: string, opts?: { perfil?: boolean; scan?: boolean; termos?: boolean; scanCriadoEm?: string | null }) => {
    const { onboarding, scanResult, scanImageUri, skinImageBase64, pendingName, pendingPushToken, regioesFoco, analiseRapida } = get()
    const salvarPerfil = opts?.perfil !== false
    const salvarScan = opts?.scan !== false
    if (salvarPerfil) {
      let idade: number | null = null
      if (onboarding.birthday) {
        const asNum = Number(onboarding.birthday)
        if (!isNaN(asNum) && asNum > 0 && asNum < 120) {
          idade = asNum
        } else {
          const birth = new Date(onboarding.birthday)
          if (!isNaN(birth.getTime())) {
            idade = new Date().getFullYear() - birth.getFullYear()
          }
        }
      }

      const { data: { user } } = await supabase.auth.getUser()
      // 1.64: aceite dos Termos — só o cadastro (que mostra a frase dos Termos) pede `termos`.
      const aceiteTermos = opts?.termos ? camposAceiteTermos() : {}

      const gravarConta = (extra: Record<string, string>) => supabase
        .from('users')
        .upsert({
          id: userId,
          email: user?.email ?? '',
          // 14/dez/2026 (item 5b): resposta vazia fica FORA do upsert — o store vazio (app reaberto,
          // compra concluída em segundo plano) não apaga o que a conta já tem (`lib/perfilSeguranca.ts`).
          ...semRespostasVazias({
          // Nome capturado no início do onboarding (tela "Como você quer ser chamada?").
          // `|| null` para não sobrescrever um nome existente com string vazia.
          nome: pendingName?.trim() || null,
          genero: onboarding.genero,
          pregnancy_status: onboarding.pregnancy_status ?? null,
          skincare_routine_type: onboarding.skincare_routine_type ?? null,
          skincare_routine_description: onboarding.skincare_routine_description ?? null,
          allergy_type: onboarding.allergy_type ?? null,
          allergy_description: onboarding.allergy_description ?? null,
          idade,
          tipo_pele: onboarding.skin_type,
          concerns: onboarding.concerns,
          sun_exposure: onboarding.sun_exposure,
          hydration: onboarding.hydration,
          sleep: onboarding.sleep,
          // Personalização (04/nov/2026): colunas que já existiam em `users`. `makeup` não
          // tem coluna e fica de fora de propósito (gravar coluna inexistente quebra o upsert).
          sunscreen: onboarding.sunscreen ?? null,
          frequency: onboarding.frequency ?? null,
          birthday: onboarding.birthday,
          // Parte B, Fase 4 (migration 20261123120000): só as respostas; a foto não é guardada.
          goal_desire: onboarding.goal_desire ?? null,
          makeup: onboarding.makeup ?? null,
          // 1.63 (motor da rotina v2; migration 20261212120000).
          isotretinoina: onboarding.isotretinoina === 'sim' ? true : onboarding.isotretinoina === 'nao' ? false : null,
          orcamento_faixa: ['1', '2', '3'].includes(String(onboarding.orcamento)) ? Number(onboarding.orcamento) : null,
          dor_principal: escolherProblema(analiseRapida, onboarding.concerns)?.problema ?? null,
          regioes_foco: regioesFoco,
          idade_pele_onboarding: analiseRapida?.idade_pele ?? null,
          rotina_manha_horario: onboarding.rotina_manha_horario ?? null,
          rotina_noite_horario: onboarding.rotina_noite_horario ?? null,
          rotina_fuso: onboarding.rotina_fuso ?? null,
          }),
          // Token pedido antes do cadastro (tela 13b). Só entra quando existe — sem
          // ele, não apagamos um token que a conta já tinha.
          ...(pendingPushToken ? { push_token: pendingPushToken } : {}),
          ...extra,
        })

      let { error: userError } = await gravarConta(aceiteTermos)
      // Banco sem as colunas do aceite (migration 20261218120000 ainda não aplicada): o
      // cadastro não pode quebrar por isso — grava a conta sem esses campos.
      if (userError && Object.keys(aceiteTermos).length && /termos_/.test(userError.message ?? '')) {
        console.warn('[aceiteTermos] colunas ausentes no banco; conta gravada sem o aceite')
        ;({ error: userError } = await gravarConta({}))
      }
      if (userError) throw userError
      // Modo da rotina (14/dez/2026): à parte, para coluna ausente nunca quebrar o cadastro.
      if (onboarding.modo_rotina) {
        const { error: modoErro } = await supabase.from('users').update({ modo_rotina: onboarding.modo_rotina }).eq('id', userId)
        if (modoErro) console.warn('[modoRotina] não gravou na conta:', modoErro.message)
      }
      // Respostas na conta: o disco esquece (a memória fica para o resto deste fluxo).
      set({ respostasPendentesEm: null })

      // Cartas — regras novas (05/nov/2026): marca a conta ANTES de salvar o scan do cadastro,
      // para o gatilho do scan já tomar o caminho novo. Duas tentativas curtas (~5 s no máximo)
      // sem travar o cadastro; se falharem, mais tentativas em segundo plano — e, de qualquer
      // jeito, o próximo estado das cartas marca (toda chamada do app leva `regras: 2`).
      try {
        const marcou = await marcarRegrasCartas(2, 2500)
        if (!marcou) void marcarRegrasCartas(3, 4000)
      } catch (e) {
        console.warn('[cartas] marcar regras novas no cadastro falhou:', e)
      }
    }

    if (salvarScan && scanResult) {
      let fotoUrl = scanImageUri ?? '';
      if (skinImageBase64) {
        try { fotoUrl = await uploadScanPhoto(userId, skinImageBase64); }
        catch (e) { console.warn('Photo upload failed, using local URI', e); }
      }

      const { data: scanData, error: scanError } = await supabase
        .from('skin_scans')
        .insert({
          user_id: userId,
          foto_url: fotoUrl,
          skin_score: scanResult.skin_score,
          tipo_pele: scanResult.skin_type_detected,
          metricas: scanResult.acne ? { acne: scanResult.acne, skin_age: scanResult.skin_age } : scanResult.metrics,
          areas_atencao: scanResult.pontos_fracos ?? scanResult.top_concerns,
          resumo: scanResult.headline,
          full_result: scanResult,
          // 01/dez/2026: compra concluída DEPOIS de um scan feito no app → o scan da compra entra
          // com a data real dele, sem virar o "último scan" da conta (lib/regraRotinaCompra.ts).
          ...(opts?.scanCriadoEm ? { created_at: opts.scanCriadoEm } : {}),
        })
        .select('id')
        .single()

      if (scanError) throw scanError
      if (scanData?.id) set({ skinScanId: scanData.id })
    }
  },

  reset: () => set({ onboarding: initialOnboarding, respostasPendentesEm: null, scanResult: null, scanImageUri: null, foodImageBase64: null, foodImageMimeType: null, productImageBase64: null, productImageMimeType: null, productScanResult: null, pendingShare: null, productSourceUrl: null, productSourceTitle: null, collagePhotos: [], collageGrid: 'grid4', stickerSpec: null, stickerSheetSeen: false, homePhotoDraft: null, skinImageBase64: null, skinImageUri: null, skinCollagesBase64: [], skinScanLayout: null, skinFaceLandmarks: null, skinLadosBase64: [], skinScanId: null, protocolResult: null, prefetchedProtocol: null, skinPreviewUrl: null, selectedScan: null, selectedFoodResult: null, selectedFoodImageUrl: null, rotinaPassoAlvo: null, escolhaParaPasso: null, regioesFoco: [], analiseRapida: null, cartaChegadaVista: false, etapaCartaOb: null }),
}), {
  // ── Persistência em disco (AsyncStorage) ──────────────────────────────────
  // O store era 100% em memória, então TODO cache dele morria ao fechar o app —
  // por isso o cache do protocolo em `protocolo.tsx` nunca funcionava na prática:
  // depois de qualquer restart ele caía direto no fallback do Supabase.
  name: 'niks-app-store',
  storage: createJSONStorage(() => AsyncStorage),

  // ⚠️ LISTA BRANCA DELIBERADA — só persistir o que é pequeno e seguro.
  // Fora de propósito, e NÃO adicionar sem pensar:
  //   • `subscriptionVerified` — precisa voltar a `false` no cold start para o
  //     RevenueCat ser reverificado (ver decisão 16 do README);
  //   • `niksChatMode` — o README exige que o cold start caia em 'empty';
  //   • `*ImageBase64` / `*ImageUri` / `collagePhotos` / `homePhotoDraft` /
  //     `skinCollagesBase64` — base64 de foto estoura o AsyncStorage (as 3 imagens
  //     do scan multi-foto somam ~1 MB sozinhas); são hand-offs entre telas, de
  //     vida curta, que não fazem sentido sobreviver ao app;
  //   • `onboarding` — SÓ enquanto `respostasPendentesEm` (respostas ainda sem conta); o fluxo
  //     tem `reset()` próprio;
  //   • `stickerSpec` / `stickerSheetSeen` — é ESTA exclusão que implementa a regra
  //     "a bandeja de adesivos só sobe sozinha na primeira vez da sessão": os dois
  //     morrem no cold start, sem precisar de flag nova em AsyncStorage. Persistir
  //     `stickerSheetSeen` faria a bandeja nunca mais subir sozinha — bug silencioso.
  partialize: (s) => ({
    skinScore: s.skinScore,       // tema de cor da home e da navbar, na hora
    protocolResult: s.protocolResult, // a Rotina abre instantânea, sem rede
    scanTutorialSeen: s.scanTutorialSeen, // tutorial de prep é uma-vez-só, para sempre
    // Tutorial da home: `pending` é armado no fim do onboarding e pode ter de
    // sobreviver ao app morrer antes da home; `seen` é a trava de "uma vez na
    // vida". Ver o comentário dos dois campos lá em cima.
    homeTutorialPending: s.homeTutorialPending,
    homeTutorialSeen: s.homeTutorialSeen,
    appliedCoupon: s.appliedCoupon, // cupom aplicado antes do signup — precisa sobreviver até o cadastro
    pendingName: s.pendingName, // nome capturado antes do signup — sobrevive até o cadastro
    pendingPushToken: s.pendingPushToken, // push token pedido antes do signup (tela 13b) — sobrevive até o cadastro
    // Respostas do onboarding só enquanto não foram gravadas numa conta (14/dez/2026; ver
    // `respostasPendentesEm`). Depois do cadastro, nada delas fica no disco.
    ...(s.respostasPendentesEm ? { onboarding: s.onboarding, respostasPendentesEm: s.respostasPendentesEm } : {}),
  }),
}))