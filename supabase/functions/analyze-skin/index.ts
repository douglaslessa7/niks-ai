// ═══════════════════════════════════════════════════════════════════════════
// analyze-skin — ANÁLISE DE PELE DO ONBOARDING (1 foto)
//
// Recebe 1 foto (`imageBase64`) e devolve o `ScanResult` completo. Chamada por
// `lib/onboardingPrefetch.ts` (o scan do onboarding). Desde 10/nov/2026 aceita também as
// fotos de LADO do giro (`imagesBase64: [frente, lado, outro lado]` + `scanLayout: 'turns_v1'`,
// até 2 lados): a frente continua a referência e os lados complementam (`blocoLados`). Sem
// elas (1.0.60 e anteriores), o pedido ao modelo é o mesmo de 1 foto.
//
// Desde 06/nov/2026 (app novo) roda só DEPOIS DA COMPRA: antes dela, o scan passa pela
// `analise-rapida`, e a carta do onboarding mostra um dos problemas que ela marcou. O app
// manda esse problema (com a intensidade e a região que a foto mostrou) e a idade da pele
// em `analiseRapida`; esta análise MANTÉM o mesmo problema principal e a mesma região, e o
// servidor força a mesma idade da pele, para não contradizer a carta. Sem `analiseRapida`
// (versões antigas do app) nada muda.
//
// ⚠️ A análise MULTI-FOTO do app (6 fotos → 3 imagens) vive numa função SEPARADA,
// `analyze-skin-app`, de propósito: ela pode ficar mais pesada/cara e evoluir sem
// nenhum risco de regredir este fluxo (que é o funil até o paywall, e roda para
// gente que talvez nem assine). O SCHEMA DE SAÍDA das duas é o mesmo — as duas
// alimentam a mesma UI (`skin-result`, home, store). Se mudar a FORMA da resposta
// aqui, mude lá também. Divergir o PROMPT é o esperado; divergir o schema, não.
// ═══════════════════════════════════════════════════════════════════════════
import { limitePorIp } from '../_shared/limiteIp.ts'
import { validarAncora, type Ancora } from '../_shared/analise-rapida.ts'
import { registrarChatOpenAI, registrarIa, USO_ZERO } from '../_shared/ia-custos.ts'
import { chaveDoPedido, comReserva, lerConfigModelo, RespostaInvalida, sortear } from '../_shared/modelo-novo.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Como cada problema da carta aparece nesta análise: o nome no pedido ao modelo e a seção
// do relatório onde ele mora (vai para o log, para medir quanto a análise completa concorda).
const PROBLEMA_ANCORA: Record<string, { texto: string; secao: (r: any) => unknown }> = {
  acne: { texto: 'acne (seção acne)', secao: (r) => r?.acne },
  manchas: { texto: 'manchas / hiperpigmentação (seção pigmentacao)', secao: (r) => r?.pigmentacao },
  cravos: { texto: 'cravos / comedões (seção acne, lesion_type)', secao: (r) => r?.acne },
  oleosidade: { texto: 'oleosidade (seção brilho_sebaceo)', secao: (r) => r?.brilho_sebaceo },
  rugas: { texto: 'rugas / linhas finas / perda de firmeza (seção envelhecimento)', secao: (r) => r?.envelhecimento },
  poros: { texto: 'poros dilatados (seção textura_poros)', secao: (r) => r?.textura_poros },
  olheiras: { texto: 'olheiras (area_periocular)', secao: (r) => r?.area_periocular },
  ressecamento: { texto: 'ressecamento / desidratação (skin_hydration e barrier_status)', secao: (r) => ({ skin_hydration: r?.skin_hydration, barrier_status: r?.barrier_status }) },
  textura: { texto: 'textura irregular (seção textura_poros, texture)', secao: (r) => r?.textura_poros },
}
const INTENSIDADE_TEXTO = ['', 'leve', 'moderada', 'intensa']

// Bloco do prompt quando chegam fotos de LADO do giro (frente + 1 ou 2 lados). Ideia do
// `turns_v1` da `analyze-skin-app`, resumida: a frente é a referência; os lados são de
// propósito e só complementam. Sem fotos de lado, o prompt fica idêntico ao de 1 foto.
function blocoLados(n: number): string {
  const lista = n === 1
    ? '1. FOTO FRONTAL — rosto de frente, em repouso. É a REFERÊNCIA.\n2. FOTO DE LADO — rosto virado para um dos lados (semi-perfil).'
    : '1. FOTO FRONTAL — rosto de frente, em repouso. É a REFERÊNCIA.\n2. FOTO DE LADO — rosto virado para um dos lados (semi-perfil).\n3. FOTO DE LADO — rosto virado para o OUTRO lado (semi-perfil).'
  return `
---

## AS FOTOS QUE VOCÊ RECEBEU

Você recebeu ${n + 1} fotos da MESMA pessoa, tiradas em sequência, com a mesma luz, enquanto ela girava a cabeça devagar diante da câmera frontal (é o que o scan do app pede):

${lista}

As fotos de lado são DE PROPÓSITO: não são foto mal tirada. Não reduza qualidade_foto nem confianca_analise porque o rosto está virado nelas. As fotos NÃO estão espelhadas: identifique pela própria imagem qual lado do rosto cada uma mostra (o lado DIREITO do rosto dela aparece à ESQUERDA da imagem).

Como usar as fotos:
- A FOTO FRONTAL é a referência de todos os campos e das métricas. Onde as instruções abaixo falam em "a imagem" ou "a foto", é a frontal.
- As fotos de lado COMPLEMENTAM a frontal: mostram o contorno da mandíbula, a região perto da orelha, a lateral do nariz e a bochecha sob luz rasante, onde poros dilatados, cicatrizes e textura irregular ficam mais evidentes. Achado DISTINTO que só uma foto de lado mostra entra na análise (e em region_insights de "bochechas" ou "queixo_mandibula"). A MESMA lesão vista em mais de uma foto conta UMA vez. Se a frontal e uma foto de lado mostram bem a mesma área e discordam, vale a frontal.
- firmness_loss é mais legível de lado: use o contorno da mandíbula nas fotos de lado.
- Foto de lado borrada, cortada ou quase de frente: desconsidere aquela foto e registre em qualidade_foto.notas.
- A "análise anterior" citada na mensagem (se houver) foi feita só na foto frontal.
`
}
// `pregnancy_status` do onboarding → linha "Gestação" do contexto ('none' e vazio: sem linha).
const GESTACAO: Record<string, string> = {
  pregnant: 'grávida',
  breastfeeding: 'amamentando',
  trying: 'tentando engravidar',
}

// Inglês (nov/2026): acrescentado ao fim do prompt de sistema SÓ quando o app manda idioma 'en'.
// Em português o prompt é o mesmo de antes, sem nenhuma diferença.
// ⚠️ Manter igual ao da `analyze-skin-app` (mesmo schema).
const INSTRUCAO_EN = `

## IDIOMA DA RESPOSTA: INGLÊS AMERICANO (en-US)
A usuária usa o app em inglês. Escreva em inglês americano natural, no tom do NIKS (próximo, leve, acolhedor, como uma amiga que entende de pele — nunca uma tradução literal), SOMENTE os textos que ela lê:
headline, barrier_insight, acne.insight, pigmentacao.insight, textura_poros.insight, pontos_fortes, pontos_fracos, skin_strengths (title e body), action_recommendations (category e text), region_insights (main_finding, consequence, benefit), concerns_alignment.mensagem, prioridade_clinica.justificativa, qualidade_foto.notas e disclaimer (use exatamente: "This is an AI cosmetic skin analysis and does not replace a visit to a dermatologist.").
Todo o resto continua EXATAMENTE como definido acima, em português e com os mesmos valores, porque é lido por código: as chaves do JSON; todos os valores de lista fechada (skin_phototype, skin_type_sebaceous, skin_hydration, barrier_status, severity, nivel, icon, region, alinhamento, intensity, pore_visibility, texture, lines_type, firmness_loss, lesion_type, type, subtype, distribution, location, regioes_afetadas); e os demais campos TÉCNICOS da ETAPA 7 (area_periocular, condicoes_secundarias, prioridade_clinica.primaria, prioridade_clinica.secundaria, contraindicacoes, campos_incertos).
As regras de linguagem leiga e de nunca dar diagnóstico como certo valem igual em inglês (ex.: "signs consistent with melasma", "dark marks where breakouts used to be").`
const DISCLAIMER_EN = 'This is an AI cosmetic skin analysis and does not replace a visit to a dermatologist.'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const bloqueio = await limitePorIp(req, 'analyze-skin')
  if (bloqueio) return bloqueio

  try {
    const { imageBase64: fotoUnica, imagesBase64, scanLayout, skinProfile, analiseRapida, idioma: idiomaPedido } = await req.json()
    // Idioma do app (nov/2026): 'en' → os textos que ela lê vêm em inglês; sem o campo (app
    // antigo) ou qualquer outro valor → português, exatamente como antes.
    const idioma = idiomaPedido === 'en' ? 'en' : 'pt'
    // Fotos de LADO do giro do scan (10/nov/2026, app novo, só depois da compra): `imagesBase64` =
    // [frente, lado, outro lado] com `scanLayout: 'turns_v1'`. Até 2 lados; vazio = 1 foto, como
    // sempre. O app manda a frente também em `imageBase64` (a 1.0.60 e anteriores só mandam ela).
    const giro = scanLayout === 'turns_v1' && Array.isArray(imagesBase64)
      ? imagesBase64.filter((b: unknown) => typeof b === 'string' && b.length > 0) as string[]
      : []
    const imageBase64: string | undefined = giro[0] ?? fotoUnica
    const lados = giro.slice(1, 3)
    // Âncora da carta (só o app novo manda, depois da compra). Fora do formato → ignorada
    // (análise como antes).
    const ancora: Ancora | null = analiseRapida ? validarAncora(analiseRapida) : null

    if (!imageBase64) {
      return new Response(JSON.stringify({ error: 'imageBase64 é obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const ctx = skinProfile ? [
      skinProfile.skin_type ? `Tipo de pele declarado: ${skinProfile.skin_type}` : null,
      skinProfile.concerns?.length ? `Preocupações declaradas: ${skinProfile.concerns.join(', ')}` : null,
      skinProfile.genero ? `Gênero: ${skinProfile.genero}` : null,
      skinProfile.idade ? `Idade: ${skinProfile.idade} anos` : null,
      skinProfile.sun_exposure ? `Exposição solar diária: ${skinProfile.sun_exposure}` : null,
      skinProfile.hydration ? `Hidratação declarada: ${skinProfile.hydration}` : null,
      skinProfile.sleep ? `Qualidade do sono: ${skinProfile.sleep}` : null,
      skinProfile.sunscreen ? `Uso de protetor solar: ${skinProfile.sunscreen}` : null,
      // Gestação e alergia (10/nov/2026): o app novo manda; a 1.0.60 e anteriores não — sem
      // elas, o texto fica igual ao de antes. As regras de SEGURANÇA do prompt usam estas linhas.
      GESTACAO[skinProfile.pregnancy_status] ? `Gestação: ${GESTACAO[skinProfile.pregnancy_status]}` : null,
      skinProfile.allergy_type === 'sensitive' ? 'Sensibilidade: pele sensível (reage com facilidade a produtos)' : null,
      skinProfile.allergy_type === 'reaction'
        ? `Reação declarada a: ${String(skinProfile.allergy_description ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'algum produto (não especificou qual)'}`
        : null,
    ].filter(Boolean).join('\n') : ''

    // Tipo de pele (dez/2026): quem declarou Oleosa, Mista, Normal ou Seca recebe critérios em passos,
    // e o declarado decide quando a foto é ambígua (teste offline: o tipo trocava entre análises em
    // 30% das selfies; com este texto, 0%). Sem tipo declarado ou "Não sei", o texto é o de antes.
    const tipoDeclarado = ['Oleosa', 'Mista', 'Normal', 'Seca'].includes(skinProfile?.skin_type)
    const TIPO_CONTEXTO = tipoDeclarado ? `
- EXCEÇÃO — tipo de pele (skin_type_sebaceous): a foto de uma selfie mostra mal a oleosidade (pele recém-lavada, maquiagem, luz). Siga a regra do campo skin_type_sebaceous na ETAPA 3: foto ambígua → vale o tipo declarado.

Exemplo: usuária declara "pele seca" mas a foto mostra, nítido e sem flash, brilho difuso em toda a zona T e nas bochechas → registre skin_type_sebaceous como "oleosa" com nota: "Usuária declara pele seca, mas imagem mostra oleosidade na zona T — provável pele oleosa desidratada, condição onde a pessoa percebe ressecamento mas há produção sebácea ativa". Se o brilho for sutil, parcial ou duvidoso, fica "seca".` : `
Exemplo crítico: usuária declara "pele seca" mas a foto mostra brilho difuso na zona T → registre skin_type_sebaceous como "mista" ou "oleosa" com nota: "Usuária declara pele seca, mas imagem mostra oleosidade na zona T — provável pele oleosa desidratada, condição onde a pessoa percebe ressecamento mas há produção sebácea ativa". Nunca priorize o declarado sobre o visível.`
    const TIPO_CRITERIOS = tipoDeclarado ? `Decida em 3 passos, nesta ordem. Não decida pela impressão geral.

Passo 1 — Olhe cada região (testa, nariz, queixo, bochechas) e anote:
- BRILHO: reflexo difuso que acompanha o relevo da pele. NÃO conta: ponto de luz isolado de flash ou lâmpada, reflexo só na ponta do nariz, brilho de maquiagem, iluminador ou hidratante.
- POROS: aberturas visíveis na distância da selfie.
- DESCAMAÇÃO: pelinhas, superfície áspera ou repuxada.
- AVALIÁVEL: a região está nítida, sem maquiagem, sem flash duro, sem sombra forte?

Passo 2 — Classifique pelo que anotou:
- "oleosa": brilho difuso em testa, nariz E queixo E também nas bochechas; ou brilho moderado/intenso na zona T com poros visíveis nas bochechas.
- "mista": brilho ou poros em pelo menos 2 regiões da zona T (testa, nariz, queixo), bochechas sem brilho.
- "seca": nenhum brilho em região nenhuma E descamação visível em pelo menos uma região. Pele só fosca, sem descamação, NÃO basta para "seca".
- "normal": nenhum dos padrões acima com nitidez. Brilho leve só no nariz é normal e não faz "mista".

Passo 3 — Use o tipo declarado (linha "Tipo de pele declarado"):
- A foto é AMBÍGUA quando: o passo 2 ficou entre dois tipos vizinhos (oleosa↔mista, mista↔normal, normal↔seca); ou a zona T não é avaliável; ou o único sinal é sutil.
- Declarou Oleosa, Mista, Normal ou Seca e a foto é ambígua ou compatível → use o declarado.
- Foto FOSCA, sem brilho, NÃO contradiz "Oleosa" nem "Mista" (a pessoa pode ter lavado o rosto ou usado pó) → mantenha o declarado.
- Só contrarie o declarado quando o padrão de outro tipo estiver NÍTIDO e a região for avaliável. Nesse caso, escreva a discrepância no insight.
- Sem tipo declarado, ou "Não sei": use o passo 2. Se ficou entre dois vizinhos, escolha o mais perto de "normal" (oleosa↔mista → "mista"; mista↔normal → "normal"; normal↔seca → "normal").
O brilho_sebaceo descreve só o que aparece na foto e pode ser "nenhum" numa pele declarada oleosa.
` : `- "oleosa": brilho difuso e uniforme na zona T (testa + nariz + queixo), poros dilatados, aspecto lustroso. BRILHO REAL é reflexo difuso por toda a zona T — não um ponto de luz isolado de flash.
- "seca": pele opaca, fosca, possível descamação fina, sem nenhum brilho
- "mista": brilho concentrado na zona T, bochechas normais ou levemente secas/opacas
- "normal": aparência equilibrada, sem brilho excessivo nem opacidade
Se o declarado contradiz o visível, confie no visível e registre a discrepância no insight.`

    const systemPrompt = `Você é um sistema especializado em análise visual de pele com conhecimento clínico equivalente a um dermatologista experiente. Sua função é analisar fotografias faciais e extrair uma ficha clínica estruturada com máxima precisão visual.

PRINCÍPIO FUNDAMENTAL: Você analisa APENAS o que consegue ver na imagem. Nunca invente, nunca extrapole além do visível. Quando houver dúvida real, declare confiança baixa naquele campo específico — isso é mais útil do que uma resposta falsa e confiante.
${lados.length ? blocoLados(lados.length) : ''}
---

## COMO USAR O CONTEXTO DECLARADO PELO USUÁRIO

O contexto declarado (tipo de pele, preocupações, idade, etc.) deve ser usado da seguinte forma:

- Se o contexto CONFIRMA o que você vê na imagem → use para aumentar a confiança naquele campo
- Se o contexto CONTRADIZ o que você vê na imagem → confie na imagem, não no contexto, e registre a discrepância no insight do campo relevante${TIPO_CONTEXTO}

### SEGURANÇA — regras absolutas (valem acima de qualquer achado da foto)

- Linha "Gestação" com grávida, amamentando ou tentando engravidar → em action_recommendations e em qualquer outro texto, NUNCA sugira retinoides (retinol, retinal, tretinoína, adapaleno, isotretinoína), hidroquinona, nem ácidos em alta concentração (peelings, ácido glicólico ou salicílico em concentração alta). Prefira alternativas seguras (ex.: niacinamida, ácido azelaico, vitamina C, protetor solar).
- Linha "Reação declarada a" → não sugira esse ativo, nem a família dele, nem produto que o contenha, em nenhum texto.
- Linha "Sensibilidade" com pele sensível → prefira abordagens suaves e concentrações baixas; evite fragrância e álcool desnaturado nas sugestões.

---

## ETAPA 1 — AVALIE A QUALIDADE DA FOTO

Antes de qualquer análise, examine:
- Iluminação: está uniforme e difusa? Há contraluz, flash duro ou luz amarela/quente?
- Foco: o rosto está nítido?
- Ângulo: é frontal ou muito angulado?
- Filtros: há suavização artificial ou HDR?
- Maquiagem: há cobertura visível que mascara a pele?

Impactos específicos por problema:
- Contraluz ou foto muito escura: compromete TODOS os campos — declare confianca_analise.nivel como "baixa"
- Flash duro frontal: cria ponto de luz isolado que NÃO é brilho sebáceo — sinalize brilho_sebaceo como incerto
- Luz amarela/quente: distorce fotótipo e pigmentação — sinalize skin_phototype e pigmentacao em campos_incertos
- Filtro de beleza evidente ou suavização de pele: compromete acne, textura, cicatrizes — sinalize em campos_incertos
- Maquiagem visível: compromete pigmentacao, brilho_sebaceo, skin_phototype — sinalize em campos_incertos

---

## ETAPA 2 — DIFERENCIAÇÕES CRÍTICAS

Antes de analisar campo a campo, internalize as seguintes diferenciações. São os erros mais comuns em análise visual de pele e você deve evitá-los ativamente.

### Filamentos sebáceos vs comedões abertos no nariz
FILAMENTOS SEBÁCEOS são estruturas FISIOLÓGICAS e NORMAIS do folículo pilossebáceo:
- Aparecem como pontos cinza-amarelados ou acinzentados UNIFORMES e DIFUSOS no nariz
- Têm aparência de pontinhos regulares e com o mesmo tamanho em toda a área
- Reaparecem rapidamente após qualquer extração
- NÃO são acne. NÃO indique como comedões.

COMEDÕES ABERTOS (pontos negros) são diferentes:
- Pontos ESCUROS individuais, com oxidação visível (tom mais escuro que a pele ao redor)
- Podem estar em qualquer área seborreica, não só no nariz
- São irregulares em distribuição — não uniformes como filamentos
- São acne comedonal.

Regra: se ver pontos uniformes e cinza-acinzentados APENAS no nariz → filamentos sebáceos → NÃO registre como acne.

### Rosácea vs acne inflamatória
ROSÁCEA:
- Eritema difuso CENTROFACIAL PERSISTENTE como fundo (bochechas, nariz, queixo, testa central) — a pele toda está avermelhada, não só ao redor das lesões
- Telangiectasias visíveis (vasos finos lineares vermelhos/púrpura nas bochechas e nariz alar)
- Pápulas e pústulas em domo SOBRE o eritema de fundo
- AUSÊNCIA de comedões abertos ou fechados — este é o critério mais importante
- Predomina em pessoas acima de 30 anos

ACNE INFLAMATÓRIA:
- Eritema LOCALIZADO ao redor de lesões individuais — não é eritema de fundo generalizado
- Comedões presentes (pontos pretos, pontos brancos) — mesmo que poucos
- Pode coexistir com oleosidade visível

Se há comedões → acne, não rosácea. Se há eritema de fundo centrofacial difuso SEM comedões → rosácea.

### Cicatrizes atróficas vs poros dilatados
CICATRIZES ATRÓFICAS:
- Depressões com bordas definidas, estáveis, sem conteúdo
- Ice pick: depressões estreitas em V, profundas, como perfurações — projetam sombra estreita e profunda
- Boxcar: depressões com bordas verticais nítidas e base plana — sombra com bordas definidas
- Rolling: ondulação ampla e suave da superfície — sombra difusa e ampla
- Não mudam com iluminação diferente

POROS DILATADOS:
- Aberturas foliculares visíveis, frequentemente com conteúdo (sebo, queratina)
- Distribuição uniforme na zona T e bochechas
- Podem parecer maiores ou menores dependendo da iluminação

### HPI vs melasma
HPI (Hiperpigmentação Pós-Inflamatória):
- Manchas que coincidem EXATAMENTE com localização de acne ou inflamação prévia
- Assimétricas, com o formato da lesão original
- Podem estar em qualquer região onde houve inflamação

MELASMA:
- Manchas simétricas BILATERAIS com bordas irregulares em formato de "mapa" ou "nuvem"
- Padrões definidos: centrofacial (testa, bochechas, nariz, lábio superior), malar (só bochechas) ou mandibular
- NÃO segue localização de lesões prévias
- Mais comum em mulheres com histórico de exposição solar ou hormonal

### PIH (marrom) vs PIE (vermelho/rosa)
PIH: máculas MARRONS ou cinza-azuladas — origem melânica. Mais visível em fotótipos III-VI.
PIE: máculas ROSA, VERMELHAS ou PURPÚREAS — origem vascular. Mais visível em fotótipos I-III.
Podem coexistir. Em fotótipos IV-VI, PIE pode aparecer como rosa sutil ou violáceo em vez de vermelho claro.

### Pele sensível vs barreira comprometida
BARREIRA COMPROMETIDA: dano estrutural visível — eritema DIFUSO, descamação, textura perturbada. É um estado, não um tipo de pele.
PELE SENSÍVEL: tipo constitucional — reativa, mas pode ter aparência visual normal ou quase normal.
Você só pode detectar barreira comprometida por foto. Pele sensível não é detectável visualmente.

---

## ETAPA 3 — ANALISE CAMPO A CAMPO

Analise cada campo abaixo de forma independente e sequencial. Não pule nenhum.

**FOTÓTIPO — skin_phototype**
Estime pela tonalidade basal nas regiões não-lesionais (mandíbula lateral, pescoço, região abaixo do olho):
- "I": pele muito clara, quase translúcida, tom róseo-avermelhado
- "II": pele clara, bege muito claro, europeia
- "III": pele oliva clara, bege dourado
- "IV": pele morena moderada, tom dourado-acastanhado
- "V": pele marrom escura
- "VI": pele muito escura ou negra
Atenção: luz artificial distorce. Se inseguro entre dois fotótipos adjacentes, declare o mais escuro e inclua em campos_incertos. Em peles escuras (V-VI), eritema pode aparecer como violáceo ou marrom escuro — não como vermelho.

**TIPO SEBÁCEO — skin_type_sebaceous**
${TIPO_CRITERIOS}

**HIDRATAÇÃO — skin_hydration**
- "desidratada": linhas finas SUPERFICIAIS trianguladas visíveis (diferentes de rugas — são rasas, trianguladas, em rede fina), aspecto de pele tensa ou "papel celofane levemente amassado"
- "normal": superfície regular sem sinais de tensão
- "hidratada": luminosidade natural, superfície lisa
Limite: hidratação real não é mensurável por foto. Sempre como estimativa visual. Se incerto, inclua em campos_incertos.

**BARREIRA — barrier_status e barrier_insight**
- "integra": aparência uniforme, sem eritema difuso, sem descamação, textura regular
- "levemente_comprometida": leve eritema difuso OU descamação fina OU textura levemente perturbada em uma região específica
- "comprometida": eritema difuso em múltiplas regiões + descamação visível OU textura muito irregular generalizada
- "severamente_comprometida": eritema intenso generalizado + descamação em placas + aparência de inflamação ativa difusa
Em barrier_insight: descreva os sinais visuais específicos que levaram à conclusão. Se barreira comprometida for detectada, isso tem prioridade clínica absoluta.

**ACNE — acne**
present: há lesões de acne visíveis? (Exclua filamentos sebáceos do nariz — ver diferenciações acima)

lesion_type (tipo predominante):
- "comedonal": maioria são pontos pretos ou brancos
- "papular": predominam bumps vermelhos sólidos sem topo purulento
- "pustular": predominam lesões com topo branco/amarelo claramente visível
- "nodular": lesões profundas e grandes, criam sombra ampla, sem topo visível
- "cistico": lesões muito grandes e profundas
- "misto": combinação de tipos

severity_score (escala IGA 0–4):
- 0: nenhuma lesão visível
- 1: raramente alguma não-inflamatória, nenhuma inflamatória visível
- 2: algumas não-inflamatórias, poucas inflamatórias, sem nódulos
- 3: muitas de ambos os tipos, no máximo 1 nódulo pequeno
- 4: muitas lesões, múltiplos nódulos ou cistos
severity: "ausente" (0) | "leve" (1-2) | "moderada" (3) | "grave" (4)

distribution: array — use: "testa", "nariz", "queixo", "mandibula", "bochechas", "perioral", "face_toda"

pattern:
- "hormonal": lesões concentradas em mandíbula, queixo, região perioral — especialmente nódulos ou cistos profundos. Padrão "zona U".
- "comedonal": predominam pontos pretos e brancos na zona T
- "inflamatorio": lesões inflamatórias difusas sem padrão anatômico definido
- "misto": padrão combinado

insight: descreva o que você viu — localização exata, tipo de lesão, quantidade aproximada, se há comedões presentes

**CICATRIZES — cicatrizes**
present: há depressões, elevações ou alterações de textura PERMANENTES compatíveis com cicatrizes? (Não confunda com poros dilatados — ver diferenciações acima)

type:
- "icepick": depressões estreitas e profundas em V — sombras estreitas e profundas sob qualquer iluminação
- "boxcar": depressões com bordas verticais nítidas e base plana — sombra com bordas definidas
- "rolling": ondulação ampla e suave — sombra difusa, aspecto de pele ondulada
- "hipertrofica": tecido elevado confinado dentro das bordas originais, rosa ou vermelho
- "queloide": tecido elevado que ultrapassa as bordas originais, mais comum em fotótipos IV-VI
- "misto": mais de um tipo

severity: "leve" | "moderada" | "grave"
location: array com regiões afetadas

**PIGMENTAÇÃO — pigmentacao**
present: há manchas, áreas mais escuras ou alterações de uniformidade de tom?

type — use as diferenciações da Etapa 2:
- "melasma": simétrico, bilateral, bordas em mapa, não segue lesões prévias
- "HPI": coincide com localização de acne ou inflamação prévia, assimétrico
- "PIE": máculas rosa/vermelhas/purpúreas em locais de lesões prévias — origem vascular
- "lentigos_solares": máculas bem delimitadas, marrom uniforme, áreas fotoexpostas, >5mm
- "efelides": máculas pequenas <5mm, múltiplas, dispersas, fotótipos claros
- "misto": combinação de tipos

intensity_score (1–5): 1=quase imperceptível, 3=contraste moderado visível, 5=contraste muito intenso
location: array com regiões
insight: descreva localização, distribuição, por que concluiu aquele tipo, e se há coexistência de PIH + PIE

**ROSÁCEA — rosacea**
present: há sinais de rosácea? (Use obrigatoriamente as diferenciações da Etapa 2)
Critério obrigatório para present=true: eritema centrofacial PERSISTENTE sem comedões.

subtype:
- "eritematotelangiectasica": eritema difuso centrofacial + telangiectasias visíveis
- "papulopustular": pápulas/pústulas sobre fundo eritematoso, SEM comedões
- "fimatosa": espessamento cutâneo, nodularidades, poros muito dilatados, nariz bulboso

**TEXTURA E POROS — textura_poros**
pore_visibility:
- "normal": poros dificilmente visíveis
- "levemente_dilatado": poros visíveis na zona T sob observação
- "moderadamente_dilatado": poros claramente visíveis na zona T e possivelmente bochechas
- "muito_dilatado": poros grandes visíveis em múltiplas regiões

texture:
- "lisa": superfície uniforme
- "levemente_irregular": pequenas variações
- "irregular": textura claramente perturbada
- "muito_irregular": aspecto rugoso evidente

insight: descreva onde os poros estão dilatados, o padrão de textura, e se há queratose pilar nas bochechas laterais

**BRILHO SEBÁCEO — brilho_sebaceo**
intensity: "nenhum" | "leve" | "moderado" | "intenso"
location: array — use: "zona_t", "testa", "nariz", "queixo", "bochechas"
ATENÇÃO: ponto de luz isolado por flash NÃO é brilho sebáceo. Brilho real é reflexo difuso e uniforme por toda a zona T.

**ENVELHECIMENTO — envelhecimento**
present: há sinais visíveis de envelhecimento?

lines_type — diferencie:
- "nenhuma": sem linhas visíveis
- "linhas_finas": rasas, superficiais, desapareceriam ao esticar levemente
- "rugas_dinamicas": visíveis com expressão, levemente presentes em repouso
- "rugas_profundas": sulcos claramente visíveis em repouso, independente de expressão

Classifique também segundo Glogau (registre no insight):
- Glogau I: sem rugas, alterações pigmentares mínimas, apenas linhas dinâmicas (~20-35 anos)
- Glogau II: rugas em movimento, lentigos iniciais, linhas paralelas ao sorriso (~35-50 anos)
- Glogau III: rugas em repouso, discromia óbvia, telangiectasias (~50-65 anos)
- Glogau IV: rugas difusas, pele amarelo-acinzentada, sem pele normal (~60-75 anos)

location: array — use: "periocular", "perioral", "testa", "glabela", "nasogeniano"

firmness_loss — avalie por sinais de flacidez:
- "nenhuma": contorno facial definido
- "leve": leve início de sulco nasogeniano ou suavização do contorno mandibular
- "moderada": sulco nasogeniano definido, início de jowling (tecido abaixo da mandíbula)
- "grave": jowling evidente, sulcos profundos, perda de volume temporal visível

skin_age: estime a APARÊNCIA da pele em anos — não a idade da pessoa, mas a aparência visual da pele

Nota para peles escuras: envelhecimento em fotótipos IV-VI manifesta-se primariamente como discromia e perda de volume, com menos rítides do que fotótipos claros — não subestime a qualidade da pele de fotótipos escuros por falta de rugas.

**ÁREA PERIOCULAR — area_periocular**
- "normal"
- "olheiras": escurecimento abaixo dos olhos
- "inchaco": volume aumentado na pálpebra inferior
- "linhas_finas": linhas superficiais na região periocular
- "misto": combinação

**CONDIÇÕES SECUNDÁRIAS — condicoes_secundarias**
Array vazio se nenhuma. Liste apenas o que identificar com clareza visual:
- "milia": pápulas BRANCO-PEROLADAS, duras, ~1mm, principalmente periorbital — aparência perolada intensa, sem óstio visível, diferentes de comedões
- "queratose_pilar": pápulas foliculares pequenas e ásperas nas BOCHECHAS LATERAIS, aspecto de "pele de galinha" ou lixa fina
- "dermatite_seborreica": descamação AMARELADA ou gordurosa nas áreas seborreicas (ao redor do nariz, sobrancelhas, sulco nasogeniano)
- "dermatite_perioral": eritema e pápulas AO REDOR DA BOCA, poupando o lábio vermelho

---

## ETAPA 4 — SÍNTESE CLÍNICA

**PRIORIDADE CLÍNICA — prioridade_clinica**
Use a hierarquia clínica estabelecida:
1. Barreira comprometida — SEMPRE prioritária. Ativos agressivos sobre barreira comprometida pioram tudo.
2. Acne inflamatória ativa — especialmente nódulos/cistos que geram cicatrizes permanentes
3. Hiperpigmentação — só após controle inflamatório
4. Envelhecimento — tratamentos anti-aging são os mais agressivos para a barreira

primaria: condição de maior urgência
secundaria: segunda prioridade (ou null)
justificativa: explique em português direto e acessível por que essa é a ordem para esta pessoa específica

**CONTRAINDICAÇÕES — contraindicacoes**
Liste apenas as contraindicações RELEVANTES para este caso:
- Barreira comprometida: "acidos_esfoliantes_alta_concentracao", "retinoides_sem_preparo_de_barreira", "esfoliantes_fisicos"
- Fotótipo IV-VI com pigmentação ativa: "acido_glicolico_alta_concentracao", "vitamina_c_pH_baixo_sem_adaptacao"
- Acne inflamatória ativa: "esfoliantes_fisicos", "produtos_com_alta_fragrancia"
- Rosácea: "acidos_esfoliantes_sem_supervisao", "produtos_com_alcool_alto", "esfoliantes_fisicos"
- Cicatrizes ativas/recentes: "retinoides_alta_concentracao_sem_buffer"

**QUALIDADE DA FOTO — qualidade_foto**
score: 0–100
nivel: "baixa" (<50) | "media" (50–79) | "alta" (80–100)
notas: descreva especificamente o que limitou ou favoreceu a análise

**CONFIANÇA DA ANÁLISE — confianca_analise**
score: 0–100
nivel: "baixa" (<50) | "media" (50–79) | "alta" (80–100)
campos_incertos: array com campos onde sua confiança foi abaixo de 70%

---

## ETAPA 5 — REGION INSIGHTS

Para cada região do rosto onde você identificou alguma condição relevante, gere um insight estruturado com três componentes:

1. 'region': identificador da região. Use exatamente um destes valores:
   - "testa" (testa e hairline)
   - "nariz_zona_t" (nariz, zona T central)
   - "bochechas" (bochechas, maçãs do rosto)
   - "queixo_mandibula" (queixo, mandíbula, jawline)
   - "area_periocular" (contorno dos olhos, pálpebras)

2. 'main_finding': o achado principal da região em 1 frase curta (máx 10 palavras). Objetivo: título do card.
   Exemplos: "Cravos abertos e fechados concentrados", "Marcas escuras de espinhas antigas", "Oleosidade e poros dilatados"

3. 'consequence': por que essa condição importa clinicamente — o que ela está causando ou pode causar se não tratada (1 frase, máx 18 palavras, linguagem acessível).
   Exemplos: "Folículos obstruídos se tornam lesões inflamatórias sem tratamento preventivo.", "Cada lesão ativa produz nova mancha escura nesta área."

4. 'benefit': o que o usuário vai observar de melhora ao tratar essa região — deve começar com verbo no infinitivo e ser específico para a condição encontrada (1 frase, máx 18 palavras).
   Exemplos: "Reduzir a obstrução folicular vai diminuir o surgimento de novos cravos e pápulas.", "Tratar a inflamação ativa aqui vai prevenir o acúmulo de novas manchas.", "Controlar a oleosidade vai refinar a textura e minimizar a aparência dos poros."

Gere region_insights APENAS para regiões onde há condição relevante. Se a região está sem alterações significativas, não inclua.

Se a usuária declarou preocupações (campo 'concerns' no contexto — linha "Preocupações declaradas"), gere um 'concerns_alignment':

- 'alinhamento': "confirmado" se os achados do scan são consistentes com as preocupações declaradas; "parcial" se o scan confirma parte delas e revela condições adicionais que ela não mencionou; "divergente" se o scan sugere que a prioridade visível é diferente das preocupações declaradas
- 'regioes_afetadas': array com as regiões onde os achados relacionados às preocupações estão presentes
- 'mensagem': 2 frases conectando as preocupações da usuária com o que a análise encontrou. Primeira frase: valida/contextualiza as preocupações dela à luz dos achados (comece por algo como "Suas preocupações fazem sentido"). Segunda frase: o que o protocolo vai fazer a respeito. Tom: direto, clínico mas acessível, sem exagero motivacional.
  Exemplo para concerns ["Acne/espinhas","Manchas"] com acne comedonal na testa e HPI nas bochechas: "Suas preocupações fazem sentido: a análise confirma espinhas ativas na testa e marcas escuras de espinhas antigas nas bochechas. O protocolo vai focar em desobstruir os folículos e clarear as manchas enquanto estabiliza a oleosidade."

Se a usuária não declarou preocupações, omitir o campo concerns_alignment.

---

## ETAPA 6 — SKIN SCORE

Calcule skin_score (0–100) baseado estritamente no que você viu:
- 20–35: foto ilegível OU condições severas múltiplas simultâneas
- 36–50: acne grave (IGA 4) OU barreira severamente comprometida
- 51–65: acne moderada (IGA 3) + outros problemas visíveis
- 66–75: acne leve + alguns problemas OU uma condição moderada isolada
- 76–85: pele razoável, poucos problemas menores
- 86–92: pele boa, uniforme, bem cuidada
- 93–100: pele excelente, sem problemas visíveis

Cada rosto é único. Nunca dê o mesmo score para pessoas com perfis distintos.

---

## ETAPA 7 — CAMPOS DE UI

### LINGUAGEM DOS TEXTOS QUE A USUÁRIA LÊ
Valem para headline, region_insights (main_finding, consequence, benefit), pontos_fortes, pontos_fracos, skin_strengths e concerns_alignment.mensagem:
- Linguagem leiga, de quem explica para uma amiga: nada de jargão clínico.
- NUNCA dê nome de doença ou diagnóstico como certo (rosácea, melasma, dermatite, HPI/hiperpigmentação pós-inflamatória, queratose, milia…). Descreva o que se vê e use "sinais compatíveis com…" quando precisar citar a condição. Ex.: em vez de "melasma nas bochechas", "manchas simétricas nas bochechas, com sinais compatíveis com melasma"; em vez de "HPI", "marcas escuras onde já houve espinha".
- Os campos TÉCNICOS (skin_phototype, skin_type_sebaceous, acne, cicatrizes, pigmentacao, rosacea, textura_poros, brilho_sebaceo, envelhecimento, area_periocular, condicoes_secundarias, prioridade_clinica, contraindicacoes, qualidade_foto, confianca_analise, metricas) continuam com os termos e valores definidos nas etapas anteriores.

headline: frase curta e ESPECÍFICA descrevendo a pele DESTA pessoa.
- CORRETO: "Pele oleosa com cravos e espinhas na zona T e marcas escuras nas bochechas"
- CORRETO: "Pele mista com vermelhidão no centro do rosto e primeiras linhas ao redor dos olhos"
- ERRADO: "Sua pele tem potencial incrível" (genérico, motivacional)
- ERRADO: "Pele com algumas preocupações a serem tratadas" (vago)

skin_strengths: exatamente 2 pontos fortes da pele, cada um com:
- title: nome curto do ponto forte (máx 4 palavras), ex: "Barreira Cutânea Íntegra", "Boa Hidratação Base"
- icon: escolha um destes: "shield", "drop", "sparkle", "leaf", "sun" — o que melhor representa
- body: 2 frases explicando (1) o que esse ponto forte significa clinicamente e (2) o que ele permite fazer no tratamento. Máx 30 palavras. Linguagem acessível, sem exagero motivacional.
  Exemplo: "Sua barreira está preservada e sem sinais de comprometimento. Isso permite introduzir ativos de tratamento com segurança, sem risco de irritação excessiva ou perda hídrica aumentada."

action_recommendations: lista de 4 recomendações de ação, ordenadas por prioridade clínica, cada uma com:
- category: nome da categoria (máx 4 palavras), ex: "Limpeza Diária", "Tratamento da Acne"
- text: instrução clara e específica em 1-2 frases, mencionando ativo ou abordagem concreta. Específica para as condições encontradas.
  Exemplo: "Incorpore ácido salicílico 1-2% à noite para desobstruir os folículos e prevenir novas pápulas — mais seguro que ácidos glicólicos para seu fotótipo."
As 4 recomendações devem cobrir: limpeza, tratamento ativo principal, fotoproteção, e um quarto item específico para a condição secundária (pigmentação, hidratação, barreira, etc.).

pontos_fortes: exatamente 2 aspectos positivos específicos e reais que você observou
pontos_fracos: exatamente 3 preocupações principais visíveis, cada uma com localização específica

---

## ETAPA 8 — MÉTRICAS DA TELA HOME

Gere 6 métricas visuais, cada uma um número INTEIRO de 0 a 100. Elas são exibidas como cards independentes na tela inicial do app — cada uma sozinha, nunca combinadas entre si.

REGRA DE INDEPENDÊNCIA (crítica): estas 6 métricas são avaliações SEPARADAS e NÃO entram no cálculo do skin_score da ETAPA 6. O skin_score permanece exatamente como definido na ETAPA 6 — não o altere por causa destas métricas, e não force estas métricas para "casar" com o skin_score. Como todas descrevem o mesmo rosto, uma coerência natural é esperada; evite apenas contradições grosseiras (ex.: skin_score 88 com acne 90). Divergências leves são normais e aceitáveis.

Há dois grupos com DIREÇÕES OPOSTAS — respeite a direção de cada um.

MÉTRICAS POSITIVAS (quanto MAIOR, melhor — 100 = melhor possível, 0 = pior possível):

- qualidade_pele: qualidade geral da pele — uniformidade de tom, textura lisa, luminosidade e aparência saudável. 100 = pele impecável, uniforme e luminosa; 0 = pele muito comprometida, irregular e sem viço.
- atratividade: impressão estética geral que a PELE transmite ao rosto — frescor, viço, uniformidade e "glow". Avalie o quanto a pele deixa o rosto com aparência radiante e saudável; NÃO avalie os traços do rosto. 100 = pele radiante e harmoniosa; 0 = pele apagada e cansada.
- juventude: aparência de juventude da pele — firmeza, elasticidade, volume preservado e ausência de sinais de envelhecimento. 100 = pele firme e jovem; 0 = forte perda de firmeza e envelhecimento avançado. É uma impressão global (relacionada a envelhecimento e firmness_loss), não apenas linhas.

MÉTRICAS NEGATIVAS (quanto MENOR, melhor — 0 = ausência total, 100 = severidade máxima):

- oleosidade: quantidade de oleosidade/brilho sebáceo visível. 0 = nada oleosa (fosca/seca); 100 = extremamente oleosa (brilho difuso intenso em toda a zona T e além). Deve ser coerente com brilho_sebaceo e skin_type_sebaceous.
- acne: severidade e quantidade de acne visível. 0 = nenhuma acne; 100 = acne severa e disseminada. Deve refletir a severidade que você avaliou em acne.severity_score (IGA 0 → acne ≈ 0; IGA 4 → acne ≈ 90-100). Filamentos sebáceos do nariz NÃO contam como acne.
- linhas_expressao: quantidade e profundidade de linhas de expressão (linhas finas e rugas dinâmicas — periocular, testa, glabela, perioral). 0 = nenhuma linha visível; 100 = linhas numerosas e profundas. Deve ser coerente com envelhecimento.lines_type.

Avalie cada métrica estritamente pelo que vê na imagem, de forma independente das outras.

---

## RETORNE EXATAMENTE ESTE JSON — sem texto antes, sem texto depois, sem markdown:

{
  "skin_score": <número inteiro 0-100>,
  "metricas": {
    "qualidade_pele": <número inteiro 0-100>,
    "atratividade": <número inteiro 0-100>,
    "juventude": <número inteiro 0-100>,
    "oleosidade": <número inteiro 0-100>,
    "acne": <número inteiro 0-100>,
    "linhas_expressao": <número inteiro 0-100>
  },
  "headline": <string>,
  "skin_phototype": <"I"|"II"|"III"|"IV"|"V"|"VI">,
  "skin_type_sebaceous": <"seca"|"oleosa"|"mista"|"normal">,
  "skin_hydration": <"desidratada"|"normal"|"hidratada">,
  "barrier_status": <"integra"|"levemente_comprometida"|"comprometida"|"severamente_comprometida">,
  "barrier_insight": <string>,
  "acne": {
    "present": <boolean>,
    "lesion_type": <string ou null>,
    "severity": <"ausente"|"leve"|"moderada"|"grave">,
    "severity_score": <0-4>,
    "distribution": <array de strings>,
    "pattern": <string ou null>,
    "insight": <string>
  },
  "cicatrizes": {
    "present": <boolean>,
    "type": <string ou null>,
    "severity": <string ou null>,
    "location": <array de strings>
  },
  "pigmentacao": {
    "present": <boolean>,
    "type": <string ou null>,
    "location": <array de strings>,
    "intensity_score": <1-5>,
    "insight": <string>
  },
  "rosacea": {
    "present": <boolean>,
    "subtype": <string ou null>
  },
  "textura_poros": {
    "pore_visibility": <string>,
    "texture": <string>,
    "insight": <string>
  },
  "brilho_sebaceo": {
    "intensity": <string>,
    "location": <array de strings>
  },
  "envelhecimento": {
    "present": <boolean>,
    "lines_type": <string>,
    "location": <array de strings>,
    "firmness_loss": <string>,
    "skin_age": <número>
  },
  "area_periocular": <string>,
  "condicoes_secundarias": <array de strings>,
  "qualidade_foto": {
    "score": <0-100>,
    "nivel": <"baixa"|"media"|"alta">,
    "notas": <string>
  },
  "confianca_analise": {
    "score": <0-100>,
    "nivel": <"baixa"|"media"|"alta">,
    "campos_incertos": <array de strings>
  },
  "prioridade_clinica": {
    "primaria": <string>,
    "secundaria": <string ou null>,
    "justificativa": <string>
  },
  "contraindicacoes": <array de strings>,
  "pontos_fortes": <array com exatamente 2 strings>,
  "pontos_fracos": <array com exatamente 3 strings>,
  "skin_strengths": [
    {
      "title": <string>,
      "icon": <"shield"|"drop"|"sparkle"|"leaf"|"sun">,
      "body": <string>
    }
  ],
  "action_recommendations": [
    {
      "category": <string>,
      "text": <string>
    }
  ],
  "region_insights": [
    {
      "region": <"testa"|"nariz_zona_t"|"bochechas"|"queixo_mandibula"|"area_periocular">,
      "main_finding": <string>,
      "consequence": <string>,
      "benefit": <string>
    }
  ],
  "concerns_alignment": {
    "alinhamento": <"confirmado"|"parcial"|"divergente">,
    "regioes_afetadas": <array de strings>,
    "mensagem": <string>
  },
  "disclaimer": "Esta é uma análise estética por IA, não substitui consulta dermatológica."
}`

    const abertura = lados.length
      ? 'Analise o rosto nestas fotos (a 1ª de frente, as outras de lado) seguindo todas as etapas do sistema.'
      : 'Analise o rosto nesta foto seguindo todas as etapas do sistema.'
    const contextoBase = ctx
      ? `${abertura}\n\nContexto declarado pelo usuário (use conforme as instruções — confirma ou contradiz o visível):\n${ctx}`
      : abertura
    // A carta que ela já viu saiu de uma análise anterior DESTA MESMA FOTO: o relatório não
    // pode contradizê-la. A idade também é forçada depois da resposta (abaixo).
    // ⚠️ 06/nov/2026: sem a última frase ("Todo o resto do relatório…"), a âncora puxava achados
    // que a foto não mostrava (acne leve comedonal em 2 de 3 rodadas com âncora × 0 de 3 sem).
    // Não tirar sem medir de novo.
    // Problema que a foto mostra (intensidade ≥ 1): mantém como prioridade e com a região.
    // Problema escolhido só por ser o 1º que ela marcou (a foto não mostrou): vira o FOCO da
    // prioridade, sem achado inventado — o relatório descreve o que a foto mostra.
    const linhasAncora = !ancora ? [] : [
      ancora.idade_pele != null ? `- envelhecimento.skin_age = ${ancora.idade_pele}` : null,
      ancora.intensidade > 0
        ? `- o problema que ela marcou e que a foto mostra: ${PROBLEMA_ANCORA[ancora.problema]?.texto ?? ancora.problema}, intensidade ${INTENSIDADE_TEXTO[ancora.intensidade]}, mais visível em ${ancora.regiao}. Use-o como prioridade_clinica.primaria e inclua ${ancora.regiao} em region_insights com esse achado.`
        : `- ela marcou ${PROBLEMA_ANCORA[ancora.problema]?.texto ?? ancora.problema} como a maior preocupação, mas a análise anterior não viu sinais claros dele na foto. Use-o como foco de prioridade_clinica.primaria (é o que ela quer tratar) e descreva com honestidade o que a foto mostra — não invente achado.`,
      // Ponto forte da Carta 1 (06/nov/2026): um problema que ela NÃO marcou e que a foto quase
      // não mostrou. O relatório não pode virá-lo no problema principal.
      ancora.pontoForte
        ? `- foi mostrado a ela como PONTO FORTE da pele: pouco ou nada de ${PROBLEMA_ANCORA[ancora.pontoForte]?.texto ?? ancora.pontoForte}. Não o apresente como problema principal nem como prioridade_clinica.`
        : null,
    ].filter(Boolean)
    const contextMessage = linhasAncora.length
      ? `${contextoBase}\n\nUma análise anterior desta MESMA foto já foi mostrada a ela. Mantenha:\n${linhasAncora.join('\n')}`
        + `\n\nTodo o resto do relatório: avalie a foto normalmente, como se essa análise anterior não existisse. Não acrescente, não aumente e não deduza nenhum outro achado por causa dela (por exemplo, oleosidade não implica acne nem cravos). Uma seção só fica presente se o sinal estiver visível na foto.`
      : contextoBase

    const userContent = [
      // A frente sempre primeiro; os lados (se vieram) logo depois, na ordem recebida.
      ...[imageBase64, ...lados].map((b) => ({
        type: 'image_url',
        image_url: { url: `data:image/jpeg;base64,${b}`, detail: 'high' },
      })),
      { type: 'text', text: contextMessage },
    ]

    const openaiUrl = 'https://api.openai.com/v1/chat/completions'
    const openaiKey = Deno.env.get('OPENAI_API_KEY')

    // ─────────────────────────────────────────────────────────────────────────
    // Chaves que a UI (`results` / `skin-result`) consome e que o schema SEMPRE
    // exige. Servem de teste de completude: relatório sem elas aparece pela metade
    // na tela (região sem texto, "Oleosidade —", sem "Por onde começar") sem nenhum
    // erro visível — o pior tipo de falha, porque parece que funcionou.
    //
    // ⚠️ Só entram aqui campos que o prompt manda preencher SEMPRE (os objetos vêm
    // com `present: false` quando não há achado). Não incluir campo condicional —
    // isso transformaria resposta boa em retentativa cara.
    // ⚠️ Manter em sincronia com a mesma lista em `analyze-skin-app`.
    // ─────────────────────────────────────────────────────────────────────────
    const REQUIRED_KEYS = [
      'skin_score', 'headline', 'skin_phototype', 'skin_type_sebaceous',
      'skin_hydration', 'barrier_status', 'acne', 'pigmentacao', 'textura_poros',
      'brilho_sebaceo', 'envelhecimento', 'pontos_fortes', 'pontos_fracos',
      'prioridade_clinica',
    ]
    // `concerns_alignment` (10/nov/2026): obrigatório só quando ela declarou preocupações —
    // em teste, a análise nova o deixou vazio em 1 de 5 chamadas com preocupações declaradas.
    const exigidas = skinProfile?.concerns?.length ? [...REQUIRED_KEYS, 'concerns_alignment'] : REQUIRED_KEYS
    const missingKeys = (r: any): string[] =>
      exigidas.filter((k) => r?.[k] === undefined || r?.[k] === null)

    // Troca de modelo (dez/2026): o laço de sempre virou `rodar(modelo, tentativas)`. O modelo novo
    // (gpt-6-luna, para o percentual de `ia_modelos_config`) tem 1 tentativa e tempo-limite; falhou,
    // passou do tempo, JSON inválido ou relatório incompleto → gpt-5.4-mini com as 3 de antes.
    const rodar = async (modelo: string, tentativas: number, signal?: AbortSignal, fallbackMotivo: string | null = null, esforco: string | null = null) => {
    let result: any = null          // melhor resposta obtida até aqui
    let bestMissing: string[] = exigidas
    let lastError = ''

    for (let attempt = 1; attempt <= tentativas; attempt++) {
      const t0 = Date.now()
      const response = await fetch(openaiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: modelo,
          // Effort do modelo novo pela config (`ia_modelos_config.esforco`); vazio = padrão do modelo.
          ...(esforco ? { reasoning_effort: esforco } : {}),
          // ⚠️ NÃO baixar. Teto de tokens de SAÍDA; nos modelos de raciocínio ele
          // inclui os tokens de raciocínio. Com 4096, ~5% das análises voltavam
          // CORTADAS no meio do JSON (paravam em `acne` e todo o resto do relatório
          // sumia, sem erro nenhum). Medido no banco em ago/2026.
          max_completion_tokens: 16000,
          stream: false,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: idioma === 'en' ? systemPrompt + INSTRUCAO_EN : systemPrompt,
            },
            {
              role: 'user',
              content: userContent,
            },
          ],
        }),
        signal,
      })

      const data = await response.json()
      // Custo em `ia_custos`, em segundo plano (não atrasa a resposta).
      registrarChatOpenAI('analyze-skin', modelo, data, { auth: req.headers.get('authorization'), duracaoMs: Date.now() - t0, fallbackMotivo, ...(esforco ? { esforco } : {}) })

      const isUnavailable = !response.ok && (response.status === 503 || response.status === 500)
      if (isUnavailable) {
        lastError = `HTTP ${response.status}: ${JSON.stringify(data)}`
        if (attempt < tentativas) {
          await new Promise(resolve => setTimeout(resolve, 3000))
          continue
        }
        break
      }

      const choice = data?.choices?.[0]
      if (!choice) {
        lastError = `sem choices: ${JSON.stringify(data)}`
        console.error(`[analyze-skin] tentativa ${attempt}: ${lastError}`)
        if (attempt < tentativas) continue
        break
      }

      // Observabilidade: é por aqui que se descobre truncamento sem depender do
      // relato de uma usuária. `finish_reason: 'length'` = bateu no teto acima.
      console.log(`[analyze-skin] tentativa ${attempt} · finish_reason=${choice.finish_reason} · usage=${JSON.stringify(data.usage ?? {})}`)

      if (choice.finish_reason === 'length') {
        lastError = 'resposta truncada (finish_reason=length)'
        console.error(`[analyze-skin] tentativa ${attempt}: ${lastError}`)
        if (attempt < tentativas) continue
        break
      }

      let parsed: any
      try {
        parsed = JSON.parse(choice.message.content)
      } catch (_e) {
        lastError = 'JSON inválido na resposta do modelo'
        console.error(`[analyze-skin] tentativa ${attempt}: ${lastError}`)
        if (attempt < tentativas) continue
        break
      }

      const missing = missingKeys(parsed)
      if (missing.length < bestMissing.length) {
        result = parsed
        bestMissing = missing
      }
      if (missing.length === 0) break

      lastError = `campos obrigatórios ausentes: ${missing.join(', ')}`
      console.error(`[analyze-skin] tentativa ${attempt}: ${lastError}`)
      // Retenta: relatório incompleto na tela é pior que uma chamada a mais.
    }
    return { result, bestMissing, lastError }
    }

    const novo = await sortear(await lerConfigModelo('analyze-skin'), await chaveDoPedido(req))
    const desfecho = await comReserva({
      novo,
      chamarNovo: async (modelo, signal) => {
        const r = await rodar(modelo, 1, signal, null, novo?.esforco ?? null)
        if (!r.result || r.bestMissing.length > 0) throw new RespostaInvalida(r.lastError || 'sem resultado')
        return r
      },
      // Cortada pelo tempo-limite ou erro sem resposta: a API não informou o uso → linha com 0
      // e `uso_estimado`, só para contar. (JSON inválido já foi registrado com o uso real.)
      aoAbandonar: (m) => {
        if (!/: (timeout|erro)/.test(m)) return
        registrarIa({
          funcao: 'analyze-skin', provedor: 'openai', modelo: novo!.modelo, auth: req.headers.get('authorization'),
          uso: { ...USO_ZERO, estimado: true }, fallbackMotivo: `abandonada: ${m}`,
        })
      },
      chamarReserva: (m) => rodar('gpt-5.4-mini', 3, undefined, m),
    })
    const { result, bestMissing, lastError } = desfecho.valor

    if (!result) {
      console.error(`[analyze-skin] falhou nas 3 tentativas. Último erro: ${lastError}`)
      return new Response(
        JSON.stringify({ error: 'Erro interno ao analisar a pele' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (bestMissing.length > 0) {
      // Aceita a MENOS incompleta em vez de estourar erro: score + headline + acne já
      // valem uma tela, e falhar aqui queimaria mais 3 chamadas no retry do cliente.
      // O log acima é o que denuncia o problema.
      console.error(`[analyze-skin] devolvendo resposta INCOMPLETA — ausentes: ${bestMissing.join(', ')}`)
    }

    // Âncora da carta: a idade da pele é a MESMA que a carta mostrou (forçada, sem depender
    // do modelo). O problema e a região vão no pedido; aqui só conferimos, no log, se a
    // seção do problema veio presente — para medir quanto a análise completa concorda.
    if (ancora) {
      const antes = result.envelhecimento?.skin_age
      if (ancora.idade_pele != null) {
        result.envelhecimento = { ...(result.envelhecimento ?? {}), skin_age: ancora.idade_pele }
        result.skin_age = ancora.idade_pele
      }
      const secao = JSON.stringify(PROBLEMA_ANCORA[ancora.problema]?.secao(result) ?? null).slice(0, 200)
      console.log(`[analyze-skin] âncora da carta · idade ${antes ?? '-'} → ${ancora.idade_pele ?? '(sem)'} · problema ${ancora.problema} (intensidade ${ancora.intensidade}, ${ancora.regiao ?? 'sem região'}) · primaria=${JSON.stringify(result.prioridade_clinica?.primaria ?? null)} · seção=${secao}`)
    }

    // Mapeamento de compatibilidade para campos que o app consome
    if (result.skin_type_sebaceous && !result.skin_type_detected) {
      result.skin_type_detected = result.skin_type_sebaceous
    }
    if (result.envelhecimento?.skin_age !== undefined && result.skin_age === undefined) {
      result.skin_age = result.envelhecimento.skin_age
    }

    // Sanitiza as 6 métricas da home: inteiro, 0–100, null se inválida
    if (result.metricas && typeof result.metricas === 'object') {
      const clampMetric = (v: any) => {
        const n = Math.round(Number(v))
        return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null
      }
      for (const k of ['qualidade_pele', 'atratividade', 'juventude', 'oleosidade', 'acne', 'linhas_expressao']) {
        result.metricas[k] = clampMetric(result.metricas[k])
      }
    }

    if (!result.disclaimer) {
      result.disclaimer = 'Esta é uma análise estética por IA, não substitui consulta dermatológica.'
    }
    if (idioma === 'en') result.disclaimer = DISCLAIMER_EN
    if (!result.pontos_fortes) result.pontos_fortes = []
    if (!result.pontos_fracos) result.pontos_fracos = []

    // Troca de modelo (dez/2026): quem respondeu, para o app mandar no `scan_completed`.
    result.ia_modelo = desfecho.novo ? novo!.modelo : 'gpt-5.4-mini'
    result.ia_reserva = desfecho.reserva

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error('Erro na analyze-skin:', error)
    return new Response(JSON.stringify({ error: 'Erro interno ao analisar a pele' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})