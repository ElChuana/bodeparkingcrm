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
