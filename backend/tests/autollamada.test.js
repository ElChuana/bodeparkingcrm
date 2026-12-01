const { test } = require('node:test')
const assert = require('node:assert')
const { dentroDeHorario, horaChile, aE164Chile, motivoNoLlamar } = require('../src/lib/autollamada')

// Llamada automática de Marcela a leads nuevos (lib/autollamada.js)

// Diciembre: Chile está en horario de verano (UTC-3)
test('horaChile: convierte UTC a hora de Chile', () => {
  assert.deepStrictEqual(horaChile(new Date('2026-12-01T13:30:00Z')), { dia: 2, minutos: 10 * 60 + 30 })
})

test('dentroDeHorario: L-V 9-20, sábado 10-19, domingo no', () => {
  assert.strictEqual(dentroDeHorario(new Date('2026-12-01T12:00:00Z')), true)   // mar 09:00
  assert.strictEqual(dentroDeHorario(new Date('2026-12-01T11:59:00Z')), false)  // mar 08:59
  assert.strictEqual(dentroDeHorario(new Date('2026-12-01T23:00:00Z')), false)  // mar 20:00
  assert.strictEqual(dentroDeHorario(new Date('2026-12-05T14:00:00Z')), true)   // sáb 11:00
  assert.strictEqual(dentroDeHorario(new Date('2026-12-05T21:30:00Z')), true)   // sáb 18:30 (directo hasta 19)
  assert.strictEqual(dentroDeHorario(new Date('2026-12-05T22:00:00Z')), false)  // sáb 19:00
  assert.strictEqual(dentroDeHorario(new Date('2026-11-29T10:31:00Z')), false)  // dom 07:31
})

test('aE164Chile: solo celulares chilenos', () => {
  assert.strictEqual(aE164Chile('+56 9 7641 7336'), '+56976417336')
  assert.strictEqual(aE164Chile('976417336'), '+56976417336')
  assert.strictEqual(aE164Chile('94388053'), null)        // 8 dígitos
  assert.strictEqual(aE164Chile('+56 2 2719 9593'), null) // fijo
  assert.strictEqual(aE164Chile(null), null)
})

test('motivoNoLlamar: solo NUEVO/REACTIVADO, celular y nombre real', () => {
  const contacto = { nombre: 'Pilar', telefono: '+56978666678' }
  assert.strictEqual(motivoNoLlamar({ lead: { etapa: 'NUEVO' }, contacto }), null)
  assert.match(motivoNoLlamar({ lead: { etapa: 'PERDIDO' }, contacto }), /etapa/)
  assert.strictEqual(motivoNoLlamar({ lead: { etapa: 'REACTIVADO' }, contacto }), null)
  assert.match(motivoNoLlamar({ lead: { etapa: 'SEGUIMIENTO_POST_VISITA' }, contacto }), /etapa/)
  assert.match(motivoNoLlamar({ lead: { etapa: 'NUEVO', campana: 'Webinar Diciembre 2026' }, contacto }), /webinar/)
  assert.match(motivoNoLlamar({ lead: { etapa: 'NUEVO', campanaRef: { esWebinar: true } }, contacto }), /webinar/)
  assert.match(motivoNoLlamar({ lead: { etapa: 'NUEVO' }, contacto: { ...contacto, nombre: 'aaaa' } }), /relleno/)
  assert.match(motivoNoLlamar({ lead: { etapa: 'NUEVO' }, contacto: { ...contacto, telefono: '22719959' } }), /celular/)
})

test('motivoMarcado: códigos SIP del teléfono del cliente → texto entendible', () => {
  const { motivoMarcado } = require('../src/lib/autollamada')
  assert.strictEqual(motivoMarcado('dial failed with 480 Temporarily unavailable (SIP 480)'), 'teléfono apagado o sin señal')
  assert.strictEqual(motivoMarcado('dial failed with 486 Busy here (SIP 486)'), 'ocupado o rechazó la llamada')
  assert.strictEqual(motivoMarcado('HTTP 401'), null)
})

test('dentroDeHorario recontacto: sábado solo 11-15', () => {
  const { dentroDeHorario } = require('../src/lib/autollamada')
  assert.strictEqual(dentroDeHorario(new Date('2026-12-05T13:30:00Z'), 'recontacto'), false) // sáb 10:30
  assert.strictEqual(dentroDeHorario(new Date('2026-12-05T14:00:00Z'), 'recontacto'), true)  // sáb 11:00
  assert.strictEqual(dentroDeHorario(new Date('2026-12-05T18:00:00Z'), 'recontacto'), false) // sáb 15:00
  assert.strictEqual(dentroDeHorario(new Date('2026-12-01T22:00:00Z'), 'recontacto'), true)  // mar 19:00
})
