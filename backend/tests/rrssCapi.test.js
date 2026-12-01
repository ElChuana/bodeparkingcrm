const test = require('node:test')
const assert = require('node:assert')
const capi = require('../src/lib/metaCapi')

test('normalizarTelefono: formatos chilenos y basura del conector', () => {
  assert.strictEqual(capi.normalizarTelefono('p:+56 9 9437 3031'), '56994373031')
  assert.strictEqual(capi.normalizarTelefono('‪+56 9 9437 3031‬'), '56994373031')
  assert.strictEqual(capi.normalizarTelefono('994373031'), '56994373031')
  assert.strictEqual(capi.normalizarTelefono('94373031'), '56994373031')
  assert.strictEqual(capi.normalizarTelefono('0056994373031'), '56994373031')
  assert.strictEqual(capi.normalizarTelefono('123'), null)
  assert.strictEqual(capi.normalizarTelefono(null), null)
})

test('normalizarEmail y hashes SHA-256 sobre el dato normalizado', () => {
  assert.strictEqual(capi.normalizarEmail('  Juan@Mail.COM '), 'juan@mail.com')
  assert.strictEqual(capi.normalizarEmail('sin-arroba'), null)
  // sha256('juan@mail.com')
  assert.strictEqual(capi.hashEmail('Juan@Mail.com'), require('crypto').createHash('sha256').update('juan@mail.com').digest('hex'))
  assert.strictEqual(capi.hashTelefono('x'), null)
})

test('esCotizacionEnviada: un BORRADOR no cuenta como Cotizó ni como Interesado', () => {
  assert.ok(!capi.esCotizacionEnviada('BORRADOR'))
  for (const e of ['ENVIADA', 'ACEPTADA', 'RECHAZADA']) assert.ok(capi.esCotizacionEnviada(e), e)
  assert.ok(!capi.ESTADOS_COTIZACION_ENVIADA.includes('BORRADOR'))
  // Debe cubrir exactamente el enum EstadoCotizacion de Prisma menos BORRADOR (si se agrega un estado, decidir aquí si cuenta).
  const schema = require('fs').readFileSync(require('path').join(__dirname, '..', 'prisma', 'schema.prisma'), 'utf8')
  const enumCot = schema.match(/enum EstadoCotizacion \{([^}]*)\}/)[1].trim().split(/\s+/)
  assert.deepStrictEqual(enumCot.filter(e => e !== 'BORRADOR').sort(), [...capi.ESTADOS_COTIZACION_ENVIADA].sort())
})

test('esEmailCotizacion: correo de cotización mandado desde el CRM cuenta como Cotizó', () => {
  const ok = ['Email enviado: "Cotización B°43 – Proyecto Pedro León Gallo 1050, Temuco" → a@b.cl',
    'Email enviado: "BodeParking — Cotización para Erika" → e@b.cl (CC: x@y.cl)',
    'Email enviado: "Cotizaciones bodegas 12 y 14" → a@b.cl']
  for (const d of ok) assert.ok(capi.esEmailCotizacion({ tipo: 'EMAIL', descripcion: d }), d)
  const no = ['Email recibido: "Re: Cotización Proyecto Vicuña Mackenna" de a@b.cl',
    'Email enviado: "Oportunidad de inversión – Bodegas y Estacionamientos" → a@b.cl',
    'Email enviado: "Hola" → cotizacion@b.cl']
  for (const d of no) assert.ok(!capi.esEmailCotizacion({ tipo: 'EMAIL', descripcion: d }), d)
  assert.ok(!capi.esEmailCotizacion({ tipo: 'WHATSAPP', descripcion: ok[0] }))
  assert.ok(!capi.esEmailCotizacion(null))
})

test('etapaDeNota y etapas de interés', () => {
  assert.strictEqual(capi.etapaDeNota('Etapa cambiada: NUEVO → COTIZACION_ENVIADA'), 'COTIZACION_ENVIADA')
  assert.strictEqual(capi.etapaDeNota('Etapa cambiada: NO_CONTESTA → PERDIDO. Motivo: OTRO — x'), 'PERDIDO')
  assert.strictEqual(capi.etapaDeNota('Lead ingresado vía API'), null)
  for (const e of ['INTERESADO', 'COTIZACION_ENVIADA', 'VISITA_REALIZADA', 'RESERVA', 'ENTREGA']) assert.ok(capi.esEtapaInteres(e), e)
  for (const e of ['NUEVO', 'REACTIVADO', 'NO_CONTESTA', 'CONTACTO_INICIAL', 'RECONTACTO_2', 'RECONTACTO_4', 'SEGUIMIENTO', 'PERDIDO']) assert.ok(!capi.esEtapaInteres(e), e)
})

test('enVentana: solo últimos 7 días, nada futuro', () => {
  const ahora = new Date('2026-12-01T12:00:00Z')
  assert.ok(capi.enVentana('2026-11-30T12:00:00Z', ahora))
  assert.ok(capi.enVentana('2026-11-24T12:30:00Z', ahora))
  assert.ok(!capi.enVentana('2026-11-24T11:00:00Z', ahora))
  assert.ok(!capi.enVentana('2026-12-02T12:00:00Z', ahora))
  assert.ok(!capi.enVentana('no-fecha', ahora))
})

test('armarEvento: lead_id entero sin perder precisión, hashes, Compró con valor en CLP', () => {
  const ev = capi.armarEvento({ leadId: 12524, evento: 'Compró', fecha: '2026-11-27T15:00:00Z', metaLeadId: '1116006484600201',
    email: 'A@b.cl', telefono: 'p:+56 9 1234 5678', valorCLP: 3990000.4 })
  assert.strictEqual(ev.event_name, 'Compró')
  assert.strictEqual(ev.event_id, '12524-compro')
  assert.strictEqual(ev.event_time, Math.floor(Date.parse('2026-11-27T15:00:00Z') / 1000))
  assert.strictEqual(ev.action_source, 'system_generated')
  assert.deepStrictEqual(ev.custom_data, { lead_event_source: 'BodeParking CRM', event_source: 'crm', value: 3990000, currency: 'CLP' })
  assert.strictEqual(ev.user_data.em.length, 1)
  assert.strictEqual(ev.user_data.ph.length, 1)
  const json = capi.serializarEventos([ev])
  assert.ok(json.includes('"lead_id":1116006484600201,'), json) // número, no string
  assert.ok(!json.includes('__LEADID_'))
  assert.ok(!json.includes('A@b.cl') && !json.includes('1234'), 'nunca va el dato en claro')
})

test('armarEvento: sin lead_id ni email ni teléfono → null; con prefijo l: lo quita', () => {
  assert.strictEqual(capi.armarEvento({ leadId: 1, evento: 'Interesado', fecha: new Date(), metaLeadId: null, email: 'x', telefono: '12' }), null)
  const ev = capi.armarEvento({ leadId: 7, evento: 'Interesado', fecha: new Date(), metaLeadId: 'l:123456789012345' })
  assert.strictEqual(capi.serializarEventos([ev]).includes('"lead_id":123456789012345'), true)
  assert.strictEqual(ev.custom_data.value, undefined)
  assert.strictEqual(capi.eventId(7, 'Visitó'), '7-visito')
})

test('esLlamadaInteres: campo estructurado manda; respaldo nunca; llamadas viejas por texto', () => {
  const base = { tipo: 'LLAMADA', resultado: 'CONTESTO', descripcion: '🤖 Llamada de Marcela (IA) · 2 min · 👍 Interesado\nCategoría: 👍 Interesado — preguntó precios' }
  assert.ok(capi.esLlamadaInteres({ ...base, categoria: 'interesado', categoriaFuente: 'ia' }))
  assert.ok(capi.esLlamadaInteres({ ...base, categoria: 'reunion_agendada', categoriaFuente: 'reglas' }))
  assert.ok(!capi.esLlamadaInteres({ ...base, categoria: 'interesado', categoriaFuente: 'respaldo' }), 'Groq falló → no es interés')
  assert.ok(!capi.esLlamadaInteres({ ...base, categoria: 'rellamar', categoriaFuente: 'ia' }))
  assert.ok(!capi.esLlamadaInteres({ ...base, categoria: 'no_interesado', categoriaFuente: 'ia', descripcion: 'Categoría: 👎 No le interesa' }))
  // sin campo (llamadas anteriores a dic-2026): regex sobre la descripción
  assert.ok(capi.esLlamadaInteres({ ...base, categoria: null }))
  assert.ok(capi.esLlamadaInteres({ ...base, categoria: null, descripcion: 'Categoría: 📅 Reunión agendada' }))
  assert.ok(!capi.esLlamadaInteres({ ...base, categoria: null, descripcion: 'Categoría: 👎 No le interesa — busca en otra comuna' }))
  assert.ok(!capi.esLlamadaInteres({ ...base, categoria: null, descripcion: 'Categoría: 🔁 Llamar de nuevo' }))
  assert.ok(!capi.esLlamadaInteres({ ...base, categoria: null, descripcion: 'Categoría: 📵 No contesta' }))
  // no contestó o no es llamada
  assert.ok(!capi.esLlamadaInteres({ ...base, resultado: 'NO_CONTESTO', categoria: 'interesado', categoriaFuente: 'ia' }))
  assert.ok(!capi.esLlamadaInteres({ ...base, tipo: 'WHATSAPP', categoria: 'interesado', categoriaFuente: 'ia' }))
})
