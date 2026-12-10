import { assertEquals } from 'jsr:@std/assert@1'
import { repassarAdapty } from './adapty.ts'

const RAW = '{"signedPayload":"a.b.c"}'

Deno.test('sem URL: não chama nada', async () => {
  let chamou = false
  const r = await repassarAdapty(RAW, undefined, (async () => { chamou = true; return new Response('ok') }) as typeof fetch)
  assertEquals(r, null)
  assertEquals(chamou, false)
})

Deno.test('manda o corpo INTACTO, POST, JSON e sem Authorization', async () => {
  let pedido: { url: string; init: RequestInit } | null = null
  const r = await repassarAdapty(RAW, 'https://exemplo.invalid/x', (async (url: string, init: RequestInit) => {
    pedido = { url, init }
    return new Response('ok', { status: 200 })
  }) as unknown as typeof fetch)
  assertEquals(r?.status, 200)
  assertEquals(pedido!.url, 'https://exemplo.invalid/x')
  assertEquals(pedido!.init.method, 'POST')
  assertEquals(pedido!.init.body, RAW)
  const h = new Headers(pedido!.init.headers)
  assertEquals(h.get('content-type'), 'application/json')
  assertEquals(h.has('authorization'), false)
})

Deno.test('erro de rede ou HTTP: devolve o status e não lança', async () => {
  const rede = await repassarAdapty(RAW, 'https://exemplo.invalid/x', (async () => { throw new Error('caiu') }) as typeof fetch)
  assertEquals(rede?.status, 0)
  const http = await repassarAdapty(RAW, 'https://exemplo.invalid/x', (async () => new Response('x', { status: 503 })) as typeof fetch)
  assertEquals(http?.status, 503)
})
