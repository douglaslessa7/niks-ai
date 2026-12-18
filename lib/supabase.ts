import { createClient } from '@supabase/supabase-js'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { criarRenovacao } from './renovarSessao401'
import { comSinalDoLogin } from './tentativaCadastro'

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!

// 401 com usuária logada → renova a sessão uma vez e repete o pedido (relógio
// atrasado ou app parado faz o token vencer no servidor antes de vencer aqui).
// Vale para banco, rpc, storage e functions.invoke; os fetch manuais usam o mesmo
// `fetchComSessao`, e o chat (XHR) usa `tokenNovoApos401`.
const renovacao = criarRenovacao({
  // `comSinalDoLogin`: só o login da tela "Criar Conta" pode ser cancelado ao passar do limite.
  fetch: (input, init) => fetch(input, comSinalDoLogin(input, init)),
  anonKey: SUPABASE_ANON_KEY,
  tokenAtual: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
  renovar: async () => {
    const { data, error } = await supabase.auth.refreshSession()
    return error ? null : data.session?.access_token ?? null
  },
  aoRenovar: ({ url, ok }) => {
    if (__DEV__) console.log(`[sessao] 401 em ${url.replace(SUPABASE_URL, '')}: ${ok ? 'renovou e repetiu' : 'não renovou'}`)
  },
})
export const fetchComSessao = renovacao.fetch
export const tokenNovoApos401 = renovacao.tokenNovoApos401

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: fetchComSessao },
  auth: {
    storage: AsyncStorage, // persiste sessão no disco — obrigatório em React Native
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // React Native — nunca true
  },
})

// Tipos das tabelas
export type User = {
  id: string
  email: string
  nome: string | null
  genero: string | null
  idade: number | null
  tipo_pele: string | null
  concerns: string[]
  plano: string | null
  created_at: string
}

export type SkinScan = {
  id: string
  user_id: string
  foto_url: string
  skin_score: number
  tipo_pele: string
  metricas: Record<string, { score: number; label: string; insight: string }>
  areas_atencao: string[]
  resumo: string
  created_at: string
}

export type FoodScan = {
  id: string
  user_id: string
  foto_url: string
  alimentos: Array<{
    name: string
    impact: string
    evidence: string
    mechanism: string
  }>
  nota_geral: string
  explicacao: string
  sugestoes: string[]
  created_at: string
}

export type Protocolo = {
  id: string
  user_id: string
  skin_scan_id: string
  rotina_am: Array<{
    category: string
    product_type: string
    active_ingredient: string
    why: string
    product_suggestions: string[]
  }>
  rotina_pm: Array<{
    category: string
    product_type: string
    active_ingredient: string
    why: string
    product_suggestions: string[]
  }>
  dicas: string[]
  updated_at: string
}

export type Subscription = {
  id: string
  user_id: string
  plano: string
  status: string
  start_date: string
  end_date: string
  rc_customer_id: string
}