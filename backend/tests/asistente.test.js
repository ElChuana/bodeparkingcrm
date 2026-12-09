const test = require('node:test')
const assert = require('node:assert')
const { habilitado, confirmar, guardarPropuesta, parsearFechaChile, HERRAMIENTAS } = require('../src/lib/asistente')

test('solo los usuarios habilitados ven el asistente', () => {
  process.env.ASISTENTE_USUARIOS = '8'
  assert.equal(habilitado({ id: 8 }), true)
  assert.equal(habilitado({ id: 9 }), false)
  assert.equal(habilitado(null), false)
  delete process.env.ASISTENTE_USUARIOS
})

test('fecha en hora de Chile', () => {
  assert.equal(parsearFechaChile('2026-12-10T11:00').toISOString(), '2026-12-10T14:00:00.000Z') // verano: UTC-3
  assert.equal(parsearFechaChile('2026-07-10T11:00').toISOString(), '2026-07-10T15:00:00.000Z') // invierno: UTC-4
  assert.equal(parsearFechaChile('mañana'), null)
})

test('una propuesta solo la confirma su dueño, y una sola vez', async () => {
  const id = guardarPropuesta(8, 'agregar_nota', { lead_id: 1, texto: 'x' }, 'nota')
  const ajeno = await confirmar({ id: 9 }, id, true)
  assert.equal(ajeno.ok, false)
  const descartada = await confirmar({ id: 8 }, id, false)
  assert.equal(descartada.ok, true)
  const otraVez = await confirmar({ id: 8 }, id, true)
  assert.equal(otraVez.ok, false)
})

test('herramientas: las de escritura no incluyen asignar ni borrar', () => {
  const nombres = HERRAMIENTAS.map(h => h.function.name)
  assert.ok(nombres.includes('mi_dia') && nombres.includes('registrar_llamada'))
  assert.ok(!nombres.some(n => /asign|borr|elimin|precio|descuento/.test(n)))
})

test('ver como: solo gerencia, y nunca a sí mismo', async () => {
  const { usuarioParaSimular } = require('../src/lib/asistente')
  assert.equal(await usuarioParaSimular({ id: 9, rol: 'VENDEDOR' }, 8), null)
  assert.equal(await usuarioParaSimular({ id: 7, rol: 'GERENTE' }, 7), null)
  assert.equal(await usuarioParaSimular({ id: 7, rol: 'GERENTE' }, null), null)
})

test('LLM: Groq queda de respaldo cuando el principal es otro proveedor', () => {
  const { proveedores } = require('../src/lib/llmChat')
  const antes = { ...process.env }
  Object.assign(process.env, { ASISTENTE_LLM_URL: 'https://api.cloudflare.com/x/ai/v1/chat/completions', ASISTENTE_LLM_MODEL: '@cf/zai-org/glm-4.7-flash', ASISTENTE_LLM_KEY: 'a', GROQ_API_KEY: 'b' })
  const p = proveedores()
  assert.equal(p.length, 2)
  assert.equal(p[0].modelos[0], '@cf/zai-org/glm-4.7-flash')
  assert.match(p[1].nombre, /groq/)
  for (const k of ['ASISTENTE_LLM_URL', 'ASISTENTE_LLM_MODEL', 'ASISTENTE_LLM_KEY', 'GROQ_API_KEY']) { if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k] }
})
