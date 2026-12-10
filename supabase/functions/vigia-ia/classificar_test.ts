import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { classificarOpenAI } from './classificar.ts'

Deno.test('vigia-ia: sem cota da OpenAI é falta de crédito', () => {
  const corpo = JSON.stringify({ error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } })
  assertEquals(classificarOpenAI(429, corpo), 'sem_credito')
})

Deno.test('vigia-ia: limite por minuto não é falta de crédito', () => {
  const corpo = JSON.stringify({ error: { message: 'Rate limit reached for gpt-5.4-mini', type: 'requests', code: 'rate_limit_exceeded' } })
  assertEquals(classificarOpenAI(429, corpo), 'erro')
})

Deno.test('vigia-ia: chave recusada avisa; 200 é ok; 500 é erro', () => {
  assertEquals(classificarOpenAI(401, '{}'), 'sem_credito')
  assertEquals(classificarOpenAI(200, '{"usage":{}}'), 'ok')
  assertEquals(classificarOpenAI(503, 'upstream'), 'erro')
})
