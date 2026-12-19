// Isotretinoína pelas memórias do chat (19/dez/2026): "parou de tomar" contava como "toma".
// deno test --no-lock --config deno.json --allow-env _shared/motor/perfil_test.ts
import { assertEquals } from 'jsr:@std/assert@1'
import { perfilMotor, tomaIsotretinoina } from './perfil.ts'

const toma = (...valores: string[]) => tomaIsotretinoina({}, valores.map((value) => ({ type: 'medication', value })))

Deno.test('memória de que ela toma: conta', () => {
  for (const v of [
    'toma isotretinoína', 'Em uso de isotretinoína.', 'Está em uso de Roacutan (isotretinoína).', 'planeja iniciar isotretinoína amanhã',
    'usa isotretinoína em baixa dose, em esquema de 2 dias por semana', 'is taking isotretinoin',
  ]) assertEquals(toma(v), true, v)
})

Deno.test('memória de que ela parou ou não usa: não conta', () => {
  for (const v of [
    'parou de tomar isotretinoína', 'usuária parou de tomar isotretinoína',
    'Parou de usar isotretinoína há pouco tempo; o tempo exato ainda não foi informado.',
    'encerrou o tratamento com isotretinoína', 'Terminou o tratamento com Roacutan (isotretinoína) em novembro.',
    'não toma mais isotretinoína', 'não faz mais uso de Roacutan', 'A usuária não está tomando isotretinoína no momento.', 'não usa isotretinoína',
    'A pele saiu da isotretinoína há pouco tempo.', 'tratamento com isotretinoína encerrado',
    'Usou isotretinoína e já parou', 'tomava Roacutan, mas não toma mais',
    'stopped taking isotretinoin', 'no longer takes Accutane', 'is not taking isotretinoin anymore',
  ]) assertEquals(toma(v), false, v)
})

Deno.test('"terminei o tratamento" sem citar o remédio: não conta', () => {
  assertEquals(toma('terminei o tratamento'), false)
})

Deno.test('na dúvida, conta', () => {
  for (const v of [
    // A parada é de outra coisa, por causa do remédio que ela toma.
    'A usuária suspendeu o uso de retinol, ácido salicílico e vitamina C devido a irritação e aumento da sensibilidade causados pelo Roacutan.',
    'parou de usar tônico durante a isotretinoína', 'não usa ácidos com isotretinoína',
    // Ainda não parou.
    'Está terminando o Roacutan (isotretinoína)', 'vai parar de tomar isotretinoína', 'não parou de tomar isotretinoína',
    'ainda não terminou o tratamento com isotretinoína', 'se não estiver usando isotretinoína ou com liberação médica',
    // Mudou a dose ou voltou.
    'parou de tomar isotretinoína todos os dias', 'não toma isotretinoína todos os dias', 'parou de tomar isotretinoína e voltou depois',
    'parou de tomar isotretinoína temporariamente',
    // Fala dos dois: o uso vence.
    'não usa isotretinoína tópica, mas toma Roacutan',
  ]) assertEquals(toma(v), true, v)
  // Uma memória diz que parou, outra diz que usa.
  assertEquals(toma('parou de tomar isotretinoína', 'Em uso de Roacutan.'), true)
})

Deno.test('users.isotretinoina = true vale sozinho, mesmo com a memória dizendo que parou', () => {
  const parou = [{ type: 'medication', value: 'parou de tomar isotretinoína' }]
  assertEquals(tomaIsotretinoina({ isotretinoina: true }), true)
  assertEquals(tomaIsotretinoina({ isotretinoina: 'sim' }), true)
  assertEquals(tomaIsotretinoina({ isotretinoina: true }, parou), true)
  assertEquals(perfilMotor(null, { pregnancy_status: 'none', isotretinoina: false }, parou).isotretinoina, false)
})
