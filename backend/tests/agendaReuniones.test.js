const test = require('node:test')
const assert = require('node:assert')
const { motivoRechazo, diasDisponibles } = require('../src/lib/agendaReuniones')
const { desdeHoraChile } = require('../src/lib/fechaChile')

// Lunes 7-dic-2026 15:00 Chile
const ahora = desdeHoraChile(2026, 12, 7, 15, 0)

test('feriado: 8 de diciembre no se agenda', () => {
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 8, 12, 0), ahora).codigo, 'feriado')
})
test('fin de semana y fuera de horario', () => {
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 12, 12, 0), ahora).codigo, 'fin_de_semana')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 9, 0), ahora).codigo, 'fuera_de_horario')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 19, 0), ahora).codigo, 'fuera_de_horario')
})
test('menos de 2 horas de anticipación', () => {
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 7, 16, 30), ahora).codigo, 'muy_pronto')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 7, 17, 0), ahora), null)
})
test('un día con reunión queda ocupado', () => {
  const ocupados = new Set(['2026-12-09'])
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 9, 17, 0), ahora, ocupados).codigo, 'dia_ocupado')
  assert.equal(motivoRechazo(desdeHoraChile(2026, 12, 10, 17, 0), ahora, ocupados), null)
})
test('días disponibles saltan feriado, ocupados y fin de semana', () => {
  const dias = diasDisponibles(ahora, new Set(['2026-12-09']), 4)
  assert.deepEqual(dias.map(d => d.fecha), ['2026-12-07', '2026-12-10', '2026-12-11', '2026-12-14'])
  assert.equal(dias[0].desde, '17:00')
})
test('hoy no aparece si ya no hay 2 horas antes del cierre', () => {
  const tarde = desdeHoraChile(2026, 12, 7, 17, 0)
  assert.equal(diasDisponibles(tarde, new Set(), 1)[0].fecha, '2026-12-09')
})
test('Navidad y Año Nuevo', () => {
  const d = diasDisponibles(desdeHoraChile(2026, 12, 24, 18, 0), new Set(), 2)
  assert.deepEqual(d.map(x => x.fecha), ['2026-12-28', '2026-12-29'])
  assert.equal(motivoRechazo(desdeHoraChile(2027, 1, 1, 12, 0), ahora).codigo, 'feriado')
})
