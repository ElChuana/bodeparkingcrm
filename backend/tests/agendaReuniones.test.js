const test = require('node:test')
const assert = require('node:assert')
const { motivoRechazo, diasDisponibles } = require('../src/lib/agendaReuniones')
const { desdeHoraChile } = require('../src/lib/fechaChile')

// Lunes 7-dic-2026 15:00 Chile
const ahora = desdeHoraChile(2026, 12, 7, 15, 0)

test('feriado: 8 de diciembre no se agenda', () => {
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 8, 12, 0), ahora).codigo, 'feriado')
})
const H = (y, m, d, h, mi = 0) => desdeHoraChile(y, m, d, h, mi).getTime()

test('fin de semana y fuera de horario', () => {
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 12, 12, 0), ahora).codigo, 'fin_de_semana')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 9, 0), ahora).codigo, 'fuera_de_horario')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 18, 30), ahora).codigo, 'fuera_de_horario')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 18, 0), ahora), null)
})
test('menos de 2 horas de anticipación', () => {
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 7, 16, 30), ahora).codigo, 'muy_pronto')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 7, 17, 0), ahora), null)
})
test('cada reunión bloquea 1 hora; varias por día sí', () => {
  const ocupadas = [H(2026, 12, 9, 17)]
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 17, 0), ahora, ocupadas).codigo, 'hora_ocupada')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 16, 30), ahora, ocupadas).codigo, 'hora_ocupada')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 16, 0), ahora, ocupadas), null)
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 18, 0), ahora, ocupadas), null)
})
test('horas disponibles saltan feriado, ocupadas y fin de semana', () => {
  const dias = diasDisponibles(ahora, [H(2026, 12, 9, 12), H(2026, 12, 9, 13, 15)], 4)
  assert.deepEqual(dias.map(d => d.fecha), ['2026-12-07', '2026-12-09', '2026-12-10', '2026-12-11'])
  assert.deepEqual(dias[0].horas, ['17:00', '18:00'])
  assert.deepEqual(dias[1].horas, ['10:00', '11:00', '15:00', '16:00', '17:00', '18:00'])
  assert.equal(dias[2].horas.length, 9)
})
test('hoy no aparece si ya no hay 2 horas antes del cierre', () => {
  const tarde = desdeHoraChile(2026, 12, 7, 16, 30)
  assert.equal(diasDisponibles(tarde, [], 1)[0].fecha, '2026-12-09')
})
test('Navidad y Año Nuevo', () => {
  const d = diasDisponibles(desdeHoraChile(2026, 12, 24, 18, 0), [], 2)
  assert.deepEqual(d.map(x => x.fecha), ['2026-12-28', '2026-12-29'])
  assert.equal(motivoRechazo(desdeHoraChile(2027, 1, 1, 12, 0), ahora).codigo, 'feriado')
})
