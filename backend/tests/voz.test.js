const { test } = require('node:test')
const assert = require('node:assert')
const crypto = require('crypto')
const {
  verificarFirmaElevenLabs, telefonosCandidatos, telefonosDelEvento,
  variablesInicio, datosRecolectados, textoActividad, etapaTrasLlamada, contextoPrevio, necesitaSeguimiento, proximoSeguimiento,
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
  assert.match(v.primer_mensaje, /consulta sobre bodegas\. ¿En qué comuna te interesa invertir\?$/)
  assert.doesNotMatch(v.primer_mensaje, /minutos/)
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
  assert.deepStrictEqual(Object.keys(v).sort(), ['cliente_conocido', 'contexto_previo', 'interes_previo', 'nombre_cliente', 'nombre_completo', 'primer_mensaje'])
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

test('textoActividad: transcripción contestada con categoría del CRM', () => {
  const r = textoActividad(transcripcion, { categoria: 'interesado', motivo: 'Preguntó por bodegas en Concepción' })
  assert.match(r.descripcion, /^🤖 Llamada de Marcela \(IA\) · 2 min 15 s · 👍 Interesado/)
  assert.match(r.descripcion, /Categoría: 👍 Interesado — Preguntó por bodegas/)
  assert.strictEqual(r.resultado, 'CONTESTO')
  assert.match(r.descripcion, /2 min 15 s/)
  assert.match(r.descripcion, /Resumen: Interesada en bodegas/)
  assert.match(r.descripcion, /Ciudad: Concepción/)
  assert.match(r.descripcion, /\[ElevenLabs conv_123\]$/)
})

test('textoActividad: contestó y cortó a la IA', () => {
  const r = textoActividad({ type: 'post_call_transcription', data: { conversation_id: 'c7', transcript: [{ role: 'agent', message: 'Hola' }], metadata: { call_duration_secs: 9 } } }, { categoria: 'corto_ia' })
  assert.strictEqual(r.resultado, 'CONTESTO')
  assert.match(r.descripcion, /contestó y cortó sin hablar \(9 s\)/)
  assert.match(r.descripcion, /Categoría: 🙅 Cortó a la IA/)
  assert.match(r.descripcion, /\[ElevenLabs c7\]/)
})

test('etapaTrasLlamada: corto_ia → NO_GUSTO_IA desde el ciclo de Marcela; etapas avanzadas no se tocan', () => {
  for (const e of ['NUEVO', 'REACTIVADO', 'NO_CONTESTA', 'CONTACTO_INICIAL', 'RECONTACTO_2', 'RECONTACTO_3', 'PERDIDO']) {
    assert.deepStrictEqual(etapaTrasLlamada(e, 'corto_ia', 2), { etapa: 'NO_GUSTO_IA' })
  }
  for (const e of ['COTIZACION_ENVIADA', 'VISITA_AGENDADA', 'NEGOCIACION', 'NO_GUSTO_IA']) {
    assert.strictEqual(etapaTrasLlamada(e, 'corto_ia', 1), null)
  }
  assert.strictEqual(necesitaSeguimiento('corto_ia', false), false) // la tarea se crea al asignar, no antes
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
test('etapaTrasLlamada: solo mueve etapas tempranas', () => {
  assert.deepStrictEqual(etapaTrasLlamada('NUEVO', 'sin_respuesta', 1), { etapa: 'CONTACTO_INICIAL' })
  assert.deepStrictEqual(etapaTrasLlamada('NO_CONTESTA', 'sin_respuesta', 1), { etapa: 'CONTACTO_INICIAL' })
  assert.deepStrictEqual(etapaTrasLlamada('NUEVO', 'rellamar'), { etapa: 'CONTACTO_INICIAL' })
  assert.deepStrictEqual(etapaTrasLlamada('PERDIDO', 'interesado'), { etapa: 'CONTACTO_INICIAL' })
  assert.strictEqual(etapaTrasLlamada('PERDIDO', 'sin_respuesta'), null)
  assert.strictEqual(etapaTrasLlamada('NEGOCIACION', 'no_interesado'), null)
  assert.strictEqual(etapaTrasLlamada('VISITA_AGENDADA', 'reunion_agendada'), null)
  assert.deepStrictEqual(etapaTrasLlamada('REACTIVADO', 'no_interesado'), { etapa: 'PERDIDO', motivoPerdidaCat: 'PERDIO_INTERES' })
})

test('etapaTrasLlamada: número equivocado → PERDIDO', () => {
  assert.deepStrictEqual(etapaTrasLlamada('NUEVO', 'numero_equivocado'), { etapa: 'PERDIDO', motivoPerdidaCat: 'OTRO', nota: 'Número equivocado' })
})

// ─── Seguimiento del vendedor ─────────────────────────────────────
test('necesitaSeguimiento: interesado siempre; rellamar solo sin fecha agendada', () => {
  assert.strictEqual(necesitaSeguimiento('interesado', false), true)
  assert.strictEqual(necesitaSeguimiento('rellamar', false), true)
  assert.strictEqual(necesitaSeguimiento('rellamar', true), false)
  for (const c of ['reunion_agendada', 'no_interesado', 'no_contactar', 'numero_equivocado', 'sin_respuesta']) {
    assert.strictEqual(necesitaSeguimiento(c, false), false)
  }
})

test('proximoSeguimiento: en horario +1 h; tarde/fin de semana → día hábil 10:00', () => {
  // lun 30-nov 11:00 Chile (14:00 UTC) → 12:00 Chile
  assert.strictEqual(proximoSeguimiento(new Date('2026-11-30T14:00:00Z')).toISOString(), '2026-11-30T15:00:00.000Z')
  // lun 18:30 Chile → mar 10:00 Chile (13:00 UTC)
  assert.strictEqual(proximoSeguimiento(new Date('2026-11-30T21:30:00Z')).toISOString(), '2026-12-01T13:00:00.000Z')
  // vie 4-dic 20:00 Chile → lun 7-dic 10:00
  assert.strictEqual(proximoSeguimiento(new Date('2026-12-04T23:00:00Z')).toISOString(), '2026-12-07T13:00:00.000Z')
  // sáb 5-dic 11:00 → lun 7-dic 10:00
  assert.strictEqual(proximoSeguimiento(new Date('2026-12-05T14:00:00Z')).toISOString(), '2026-12-07T13:00:00.000Z')
  // lun 07:30 Chile → 09:00 (no antes del horario)
  assert.strictEqual(proximoSeguimiento(new Date('2026-11-30T10:30:00Z')).toISOString(), '2026-11-30T12:00:00.000Z')
})

test('etapaTrasLlamada: sin respuesta avanza Contacto inicial → Recontacto 2 → Perdido', () => {
  assert.deepStrictEqual(etapaTrasLlamada('CONTACTO_INICIAL', 'sin_respuesta', 2), { etapa: 'RECONTACTO_2' })
  const perdido = { etapa: 'PERDIDO', motivoPerdidaCat: 'NO_CONTESTA', nota: 'No contestó 3 llamadas de Marcela (IA)' }
  assert.deepStrictEqual(etapaTrasLlamada('RECONTACTO_2', 'sin_respuesta', 3), perdido)
  assert.deepStrictEqual(etapaTrasLlamada('RECONTACTO_3', 'sin_respuesta', 3), perdido)
  // nunca retrocede
  assert.strictEqual(etapaTrasLlamada('RECONTACTO_2', 'sin_respuesta', 1), null)
  assert.strictEqual(etapaTrasLlamada('COTIZACION_ENVIADA', 'sin_respuesta', 3), null)
  // un recontacto que dice que no → Perdido
  assert.deepStrictEqual(etapaTrasLlamada('RECONTACTO_2', 'no_interesado', 2), { etapa: 'PERDIDO', motivoPerdidaCat: 'PERDIO_INTERES' })
})

// ─── WhatsApp ─────────────────────────────────────────────────────
test('telefonosCandidatos: WhatsApp entrante (ID de Meta y número propio se ignoran)', () => {
  // called_number = phone_number_id de Meta; caller_id = cliente sin "+"
  const c = telefonosCandidatos({ called_number: '1442564638949026', caller_id: '56976417336' })
  assert.deepStrictEqual(c.map(x => [x.rol, x.norm, x.crudo]), [['entrante', '976417336', '+56976417336']])
  // llamada entrante por Zadarma: nuestro fijo no es el cliente
  assert.deepStrictEqual(telefonosCandidatos({ called_number: '+56233857509', caller_id: '+56976417336' }).map(x => x.norm), ['976417336'])
  // BSUID de WhatsApp no es teléfono
  assert.deepStrictEqual(telefonosCandidatos({ caller_id: 'US.13491208655302741918' }), [])
})

test('variablesInicio: WhatsApp entrante sin saludo enlatado y con contexto', () => {
  const v = variablesInicio({ contacto: { nombre: 'ALEJANDRO' }, rol: 'entrante', canal: 'whatsapp', contexto: 'Resumen: quiere bodega en La Florida' })
  assert.strictEqual(v.primer_mensaje, '')
  assert.strictEqual(v.contexto_previo, 'Resumen: quiere bodega en La Florida')
  // por teléfono sí saluda
  assert.match(variablesInicio({ contacto: { nombre: 'ALEJANDRO' }, rol: 'entrante' }).primer_mensaje, /^¡Hola, Alejandro!/)
})

test('contextoPrevio: resume la actividad anterior', () => {
  const d = '💬 Chat de WhatsApp con Marcela (IA) · 🔁 Llamar de nuevo\nCategoría: 🔁 Llamar de nuevo — pidió que le escriban mañana\nResumen: Quiere bodega en La Florida.\nComuna de interés: La Florida · Interés: bodega\n[ElevenLabs c1]'
  const c = contextoPrevio(d)
  assert.match(c, /^Resumen: Quiere bodega en La Florida\./)
  assert.match(c, /Comuna de interés: La Florida/)
  assert.match(c, /Resultado: 🔁 Llamar de nuevo/)
})
