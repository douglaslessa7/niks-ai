// cd supabase/functions && deno test --no-lock --config deno.json --allow-env _shared/modelo-novo_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { balde, comReserva, RespostaInvalida, sortear, type ConfigModelo } from './modelo-novo.ts'

const LUNA: ConfigModelo = { modelo: 'gpt-6-luna', percentual: 100, timeoutMs: 200 }

Deno.test('luna ok: responde o luna, sem reserva', async () => {
  let reservaChamada = false
  const d = await comReserva({
    novo: LUNA,
    chamarNovo: async (m) => `resposta do ${m}`,
    chamarReserva: async () => { reservaChamada = true; return 'mini' },
  })
  assertEquals(d, { valor: 'resposta do gpt-6-luna', novo: true, reserva: false, motivo: null })
  assert(!reservaChamada)
})

Deno.test('luna falha (erro HTTP) → mini, com o motivo', async () => {
  let abandonada = ''
  const d = await comReserva({
    novo: LUNA,
    chamarNovo: async () => { throw new Error('HTTP 500') },
    chamarReserva: async (motivo) => `mini (${motivo})`,
    aoAbandonar: (m) => { abandonada = m },
  })
  assertEquals(d.valor, 'mini (gpt-6-luna: erro HTTP 500)')
  assertEquals([d.novo, d.reserva], [false, true])
  assertEquals(abandonada, 'gpt-6-luna: erro HTTP 500')
})

Deno.test('luna devolve JSON inválido → mini', async () => {
  const d = await comReserva({
    novo: LUNA,
    chamarNovo: async () => { throw new RespostaInvalida('status inesperado') },
    chamarReserva: async () => 'mini',
  })
  assertEquals([d.valor, d.reserva], ['mini', true])
  assertEquals(d.motivo, 'gpt-6-luna: json status inesperado')
})

Deno.test('luna estoura o tempo → aborta o pedido e cai no mini', async () => {
  let sinal: AbortSignal | null = null
  const t0 = Date.now()
  const d = await comReserva({
    novo: LUNA,
    chamarNovo: (_m, signal) => {
      sinal = signal
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => resolve('luna atrasado'), 2_000)
        signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('abortado', 'AbortError')) })
      })
    },
    chamarReserva: async () => 'mini',
  })
  assertEquals([d.valor, d.novo, d.reserva], ['mini', false, true])
  assertEquals(d.motivo, 'gpt-6-luna: timeout 200ms')
  assert(sinal!.aborted, 'o pedido ao luna precisa ser abortado')
  assert(Date.now() - t0 < 1_000, 'não pode esperar o luna terminar')
})

Deno.test('fora do sorteio (ou config desligada): só o mini, sem marcar reserva', async () => {
  let lunaChamado = false
  for (const novo of [null, await sortear({ ...LUNA, percentual: 0 }, 'u:qualquer')]) {
    const d = await comReserva({
      novo,
      chamarNovo: async () => { lunaChamado = true; return 'luna' },
      chamarReserva: async (motivo) => { assertEquals(motivo, null); return 'mini' },
    })
    assertEquals(d, { valor: 'mini', novo: false, reserva: false, motivo: null })
  }
  assert(!lunaChamado)
})

Deno.test('erro da reserva sobe para quem chamou (como antes)', async () => {
  let erro = ''
  try {
    await comReserva({ novo: null, chamarNovo: async () => 'x', chamarReserva: async () => { throw new Error('mini caiu') } })
  } catch (e) { erro = (e as Error).message }
  assertEquals(erro, 'mini caiu')
})

Deno.test('sorteio por hash: mesma chave cai sempre do mesmo lado; ~10% entram', async () => {
  const cfg = { ...LUNA, percentual: 10 }
  assertEquals(await balde('u:abc'), await balde('u:abc'))
  assertEquals(!!(await sortear(cfg, 'u:abc')), !!(await sortear(cfg, 'u:abc')))
  let dentro = 0
  for (let i = 0; i < 5_000; i++) if (await sortear(cfg, `u:${i}`)) dentro++
  assert(dentro > 400 && dentro < 600, `esperado ~500 de 5000, veio ${dentro}`)
  const todos = await sortear({ ...cfg, percentual: 100 }, 'u:abc')
  assertEquals(todos?.modelo, 'gpt-6-luna')
})

Deno.test('config ilegível, vazia ou inválida → modelo novo desligado (null), sem lançar', async () => {
  const { lerConfigModelo } = await import('./modelo-novo.ts')
  Deno.env.set('SUPABASE_URL', 'http://banco.falso')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'chave-falsa')
  const real = globalThis.fetch
  const casos: Record<string, () => Promise<Response>> = {
    'tabela-inexistente': async () => new Response('{"code":"42P01"}', { status: 404 }),
    'erro-500': async () => new Response('erro', { status: 500 }),
    'vazia': async () => new Response('[]', { status: 200 }),
    'linha-invalida': async () => new Response('[{"modelo":null,"percentual":"abc","timeout_ms":0}]', { status: 200 }),
    'json-quebrado': async () => new Response('não é json', { status: 200 }),
    'sem-rede': async () => { throw new TypeError('rede caiu') },
  }
  try {
    for (const [funcao, resposta] of Object.entries(casos)) {
      globalThis.fetch = (() => resposta()) as typeof fetch
      assertEquals(await lerConfigModelo(funcao), null, funcao)
    }
    globalThis.fetch = (async () => new Response('[{"modelo":"gpt-6-luna","percentual":10,"timeout_ms":25000}]')) as typeof fetch
    assertEquals(await lerConfigModelo('valida'), { modelo: 'gpt-6-luna', percentual: 10, timeoutMs: 25000, esforco: null })
    globalThis.fetch = (async () => new Response('[{"modelo":"gpt-6-luna","percentual":100,"timeout_ms":25000,"esforco":"low"}]')) as typeof fetch
    assertEquals((await lerConfigModelo('com-esforco'))?.esforco, 'low')
  } finally {
    globalThis.fetch = real
  }
})
