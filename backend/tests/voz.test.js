const { test } = require('node:test')
const assert = require('node:assert')
const crypto = require('crypto')
const {
  verificarFirmaElevenLabs, telefonosCandidatos, telefonosDelEvento,
  variablesInicio, datosRecolectados, textoActividad, resultadoLlamada, etapaTrasLlamada,
} = require('../src/lib/voz')

// Agente de voz Lucía (ElevenLabs) — /api/public/voz/*

// ─── Firma ────────────────────────────────────────────────────────
const SECRETO = 'wsec_prueba'
const firmar = (cuerpo, ts) =>
  `t=${ts},v0=` + crypto.createHmac('sha256', SECRETO).update(`${ts}.${cuerpo}`).digest('hex')

test('firma: válida con el esquema del SDK (t=…,v0=hex)', () => {
  const cuerpo = '{"type":"post_call_transcription"}'
  const ts = 1_800_000_000
  const r = verificarFirmaElevenLabs({ secreto: SECRETO, header: firmar(cuerpo, ts), cuerpo: Buffer.from(cuerpo), ahora: ts + 5 })
  assert.deepStrictEqual(r, { ok: true })
})

test('firma: rechaza cuerpo alterado, secreto ausente y timestamp viejo', () => {
  const ts = 1_800_000_000
  const h = firmar('{"a":1}', ts)
  assert.strictEqual(verificarFirmaElevenLabs({ secreto: SECRETO, header: h, cuerpo: '{"a":2}', ahora: ts }).ok, false)
  assert.strictEqual(verificarFirmaElevenLabs({ secreto: '', header: h, cuerpo: '{"a":1}', ahora: ts }).ok, false)
  assert.strictEqual(verificarFirmaElevenLabs({ secreto: SECRETO, header: h, cuerpo: '{"a":1}', ahora: ts + 31 * 60 }).ok, false)
  assert.strictEqual(verificarFirmaElevenLabs({ secreto: SECRETO, header: 'basura', cuerpo: '{"a":1}', ahora: ts }).ok, false)
})

// ─── Teléfonos ────────────────────────────────────────────────────
test('telefonosCandidatos: saliente primero, normalizado a 9 dígitos', () => {
  const c = telefonosCandidatos({ caller_id: '+56 2 2719 9593', called_number: '+56 9 7641 7336' })
  assert.deepStrictEqual(c.map(x => [x.rol, x.norm]), [['saliente', '976417336'], ['entrante', '227199593']])
})

test('telefonosDelEvento: falla SIP usa to_number/from_number', () => {
  const ev = { type: 'call_initiation_failure', data: { metadata: { type: 'sip', body: { from_number: '+56227199593', to_number: '+56976417336' } } } }
  assert.strictEqual(telefonosDelEvento(ev)[0].norm, '976417336')
})

// ─── Saludo ───────────────────────────────────────────────────────
test('variablesInicio: saliente con nombre e interés', () => {
  const v = variablesInicio({ contacto: { nombre: 'María José' }, lead: { unidadInteres: { tipo: 'BODEGA' } }, rol: 'saliente' })
  assert.strictEqual(v.nombre_cliente, 'María')
  assert.match(v.primer_mensaje, /^¡Hola, María! Te habla Marcela/)
  assert.match(v.primer_mensaje, /invertir en bodegas\./)
  assert.strictEqual(v.cliente_conocido, 'si')
})

test('variablesInicio: nombre en mayúsculas queda capitalizado', () => {
  assert.strictEqual(variablesInicio({ contacto: { nombre: 'ALEJANDRO' }, rol: 'saliente' }).nombre_cliente, 'Alejandro')
})

test('variablesInicio: nombre_completo capitalizado desde el CRM', () => {
  assert.strictEqual(variablesInicio({ contacto: { nombre: 'JUAN', apellido: 'VALDIVIESO PÉREZ' }, rol: 'saliente' }).nombre_completo, 'Juan Valdivieso Pérez')
})

test('variablesInicio: desconocido trae todas las variables (vacías)', () => {
  const v = variablesInicio({})
  assert.deepStrictEqual(Object.keys(v).sort(), ['cliente_conocido', 'interes_previo', 'nombre_cliente', 'nombre_completo', 'primer_mensaje'])
  assert.match(v.primer_mensaje, /¿Con quién tengo el gusto\?/)
  assert.strictEqual(v.nombre_cliente, '')
})

// ─── Resumen ──────────────────────────────────────────────────────
const transcripcion = {
  type: 'post_call_transcription',
  data: {
    conversation_id: 'conv_123',
    transcript: [{ role: 'agent', message: 'Hola' }, { role: 'user', message: 'Hola, sí' }],
    metadata: { call_duration_secs: 135 },
    analysis: {
      transcript_summary: 'Interesada en bodegas en Concepción.',
      data_collection_results: {
        ciudad: { data_collection_id: 'ciudad', value: 'Concepción' },
        presupuesto: { data_collection_id: 'presupuesto', value: null },
      },
    },
  },
}

test('datosRecolectados: toma .value y descarta vacíos', () => {
  assert.deepStrictEqual(datosRecolectados(transcripcion), { ciudad: 'Concepción' })
})

test('textoActividad: transcripción contestada', () => {
  const r = textoActividad(transcripcion)
  assert.strictEqual(r.resultado, 'CONTESTO')
  assert.match(r.descripcion, /2 min 15 s/)
  assert.match(r.descripcion, /Resumen: Interesada en bodegas/)
  assert.match(r.descripcion, /Ciudad: Concepción/)
  assert.match(r.descripcion, /\[ElevenLabs conv_123\]$/)
})

test('textoActividad: contestó pero no habló', () => {
  const r = textoActividad({ type: 'post_call_transcription', data: { conversation_id: 'c8', transcript: [{ role: 'agent', message: 'Hola' }], metadata: { call_duration_secs: 13 } } })
  assert.strictEqual(r.resultado, 'NO_CONTESTO')
  assert.match(r.descripcion, /contestó y colgó sin hablar \(13 s\)/)
})

test('textoActividad: llamada no contestada', () => {
  const r = textoActividad({ type: 'call_initiation_failure', data: { conversation_id: 'c9', failure_reason: 'no-answer' } })
  assert.strictEqual(r.resultado, 'NO_CONTESTO')
  assert.match(r.descripcion, /no contestó/)
})

// ─── Etapa tras la llamada ────────────────────────────────────────
test('resultadoLlamada: usa data collection y si no, si habló', () => {
  assert.strictEqual(resultadoLlamada({ type: 'call_initiation_failure', data: {} }), 'sin_respuesta')
  assert.strictEqual(resultadoLlamada(transcripcion), 'interesado')
  const conDato = { ...transcripcion, data: { ...transcripcion.data, analysis: { data_collection_results: { resultado_llamada: { value: 'no_interesado' } } } } }
  assert.strictEqual(resultadoLlamada(conDato), 'no_interesado')
})

test('etapaTrasLlamada: solo mueve etapas tempranas', () => {
  assert.deepStrictEqual(etapaTrasLlamada('NUEVO', 'sin_respuesta'), { etapa: 'NO_CONTESTA' })
  assert.strictEqual(etapaTrasLlamada('NO_CONTESTA', 'sin_respuesta'), null)
  assert.deepStrictEqual(etapaTrasLlamada('NUEVO', 'rellamar'), { etapa: 'CONTACTO_INICIAL' })
  assert.deepStrictEqual(etapaTrasLlamada('PERDIDO', 'interesado'), { etapa: 'CONTACTO_INICIAL' })
  assert.strictEqual(etapaTrasLlamada('PERDIDO', 'sin_respuesta'), null)
  assert.strictEqual(etapaTrasLlamada('NEGOCIACION', 'no_interesado'), null)
  assert.strictEqual(etapaTrasLlamada('VISITA_AGENDADA', 'reunion_agendada'), null)
  assert.deepStrictEqual(etapaTrasLlamada('REACTIVADO', 'no_interesado'), { etapa: 'PERDIDO', motivoPerdidaCat: 'PERDIO_INTERES' })
})
