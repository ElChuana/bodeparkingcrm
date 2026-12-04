const { test } = require('node:test')
const assert = require('node:assert')
const { categoriaPorReglas, transcripcionTexto } = require('../src/lib/clasificarLlamada')

// Clasificación de llamadas de Marcela por reglas (sin IA)
const turno = (role, message, extra = {}) => ({ role, message, ...extra })

test('reglas: falla, buzón o chat sin respuesta → sin_respuesta', () => {
  assert.strictEqual(categoriaPorReglas({ type: 'call_initiation_failure', data: {} }), 'sin_respuesta')
  // buzón de voz: Marcela llamó voicemail_detection (aunque el buzón "hable")
  const buzon = { type: 'post_call_transcription', data: { transcript: [
    turno('user', 'Para editar, marque 1'), turno('agent', null, { tool_calls: [{ tool_name: 'voicemail_detection' }] }),
  ], metadata: { termination_reason: 'voicemail_detection tool was called.' } } }
  assert.strictEqual(categoriaPorReglas(buzon), 'sin_respuesta')
  // WhatsApp sin respuesta no es "cortó a la IA"
  const chat = { type: 'post_call_transcription', data: { transcript: [turno('agent', 'Hola')], metadata: { whatsapp: { direction: 'outbound' } } } }
  assert.strictEqual(categoriaPorReglas(chat), 'sin_respuesta')
})

test('reglas: contestó la llamada y cortó sin hablar → corto_ia', () => {
  const ev = { type: 'post_call_transcription', data: { transcript: [turno('agent', 'Hola, te habla Marcela')], metadata: { call_duration_secs: 9, termination_reason: 'Client disconnected: 1000' } } }
  assert.strictEqual(categoriaPorReglas(ev), 'corto_ia')
})

test('reglas: herramienta exitosa define la categoría', () => {
  const reunion = { type: 'post_call_transcription', data: { transcript: [
    turno('user', 'Sí, el martes a las 10'),
    turno('agent', null, { tool_results: [{ tool_name: 'agendar_reunion', result_value: '{"ok":true,"evento":"agenda"}', is_error: false }] }),
  ] } }
  assert.strictEqual(categoriaPorReglas(reunion), 'reunion_agendada')
  const rellamar = { type: 'post_call_transcription', data: { transcript: [
    turno('user', 'Llámame el jueves'),
    turno('agent', null, { tool_results: [{ tool_name: 'agendar_llamada_de_vuelta', result_value: '{"ok":true}', is_error: false }] }),
  ] } }
  assert.strictEqual(categoriaPorReglas(rellamar), 'rellamar')
})

test('reglas: herramienta que falló no cuenta; conversación sin señal → IA (null)', () => {
  const ev = { type: 'post_call_transcription', data: { transcript: [
    turno('user', 'No me interesa'),
    turno('agent', null, { tool_results: [{ tool_name: 'agendar_reunion', result_value: '{"ok":false}', is_error: true }] }),
  ] } }
  assert.strictEqual(categoriaPorReglas(ev), null)
})

test('transcripcionTexto: Marcela/Cliente, sin turnos vacíos', () => {
  const t = transcripcionTexto({ data: { transcript: [turno('agent', 'Hola'), turno('user', ''), turno('user', 'Sí')] } })
  assert.strictEqual(t, 'Marcela: Hola\nCliente: Sí')
})
