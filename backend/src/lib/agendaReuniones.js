// Reglas de agenda de las reuniones que agenda Marcela (IA):
//   1. Cada reunión ocupa 1 hora del vendedor: no puede haber otra que empiece a
//      menos de 60 min (antes se juntaban 4–6 a la misma hora). Varias por día sí.
//   2. Mínimo 2 horas de anticipación (no se agenda para "en 1 hora").
//   3. Nunca en feriados, sábados ni domingos; solo L-V 10:00–18:00 (hora de inicio).
// Las funciones puras (motivoRechazo, diasDisponibles) se testean sin BD.

const prisma = require('./prisma')

const TZ = 'America/Santiago'
const PRIMERA_HORA = 10 * 60       // 10:00
const ULTIMA_HORA = 18 * 60        // 18:00 (último inicio: la reunión termina a las 19:00)
const ANTICIPACION_MIN = 120       // 2 horas
const DURACION_MIN = 60            // cada reunión bloquea 1 hora
const PASO_MIN = 60                // las horas que se ofrecen: 10:00, 11:00 … 18:00

// Feriados nacionales de Chile (fuente: api.boostr.cl/holidays, verificado 7-dic-2026).
// Para años que no estén aquí se consulta la API y se cachea (ver cargarFeriados).
const FERIADOS = {
  '2026-01-01': 'Año Nuevo', '2026-04-03': 'Viernes Santo', '2026-04-04': 'Sábado Santo',
  '2026-05-01': 'Día del Trabajo', '2026-05-21': 'Glorias Navales', '2026-06-21': 'Día de los Pueblos Indígenas',
  '2026-06-29': 'San Pedro y San Pablo', '2026-07-16': 'Virgen del Carmen', '2026-08-15': 'Asunción de la Virgen',
  '2026-09-18': 'Independencia Nacional', '2026-09-19': 'Glorias del Ejército', '2026-10-12': 'Encuentro de Dos Mundos',
  '2026-10-31': 'Día de las Iglesias Evangélicas', '2026-11-01': 'Todos los Santos',
  '2026-12-08': 'Inmaculada Concepción', '2026-12-25': 'Navidad',
  '2027-01-01': 'Año Nuevo', '2027-03-26': 'Viernes Santo', '2027-03-27': 'Sábado Santo',
  '2027-05-01': 'Día del Trabajo', '2027-05-21': 'Glorias Navales', '2027-06-21': 'Día de los Pueblos Indígenas',
  '2027-06-28': 'San Pedro y San Pablo', '2027-07-16': 'Virgen del Carmen', '2027-08-15': 'Asunción de la Virgen',
  '2027-09-17': 'Feriado adicional Fiestas Patrias', '2027-09-18': 'Independencia Nacional',
  '2027-09-19': 'Glorias del Ejército', '2027-10-11': 'Encuentro de Dos Mundos',
  '2027-10-31': 'Día de las Iglesias Evangélicas', '2027-11-01': 'Todos los Santos',
  '2027-12-08': 'Inmaculada Concepción', '2027-12-25': 'Navidad',
}
const aniosCargados = new Set([2026, 2027])

// Trae de la API los feriados de un año que no está en la lista fija. Nunca lanza.
async function cargarFeriados(anio) {
  if (aniosCargados.has(anio)) return
  try {
    const r = await fetch(`https://api.boostr.cl/holidays/${anio}.json`, { signal: AbortSignal.timeout(5000) })
    const j = await r.json()
    for (const h of j.data || []) if (h.date) FERIADOS[h.date] = h.title
    aniosCargados.add(anio)
  } catch (err) {
    console.error(`[Agenda] no pude cargar los feriados de ${anio}:`, err.message)
  }
}

// ─── Fecha/hora en Chile ─────────────────────────────────────────
function partesChile(d) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, hourCycle: 'h23', weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {})
  const dow = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday]
  return { clave: `${p.year}-${p.month}-${p.day}`, dow, min: +p.hour * 60 + +p.minute, anio: +p.year }
}
const claveDia = (d) => partesChile(d).clave
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const textoDia = (d) => d.toLocaleDateString('es-CL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })

// ¿Choca con alguna reunión del vendedor? (empiezan a menos de 1 hora)
const choca = (t, ocupadas) => ocupadas.some(o => Math.abs(o - t) < DURACION_MIN * 60_000)

/**
 * ¿Por qué NO se puede agendar a esa hora? null = se puede.
 * @param {Date} fechaHora  inicio de la reunión
 * @param {Date} ahora
 * @param {number[]} ocupadas  inicios (ms) de las reuniones que ya tiene el vendedor
 */
function motivoRechazo(fechaHora, ahora, ocupadas = []) {
  const p = partesChile(fechaHora)
  if (FERIADOS[p.clave]) return { codigo: 'feriado', mensaje: `El ${textoDia(fechaHora)} es feriado (${FERIADOS[p.clave]}): no se agendan reuniones.` }
  if (p.dow === 0 || p.dow === 6) return { codigo: 'fin_de_semana', mensaje: 'Las reuniones son solo de lunes a viernes.' }
  if (p.min < PRIMERA_HORA || p.min > ULTIMA_HORA) return { codigo: 'fuera_de_horario', mensaje: `Las reuniones son entre las ${hhmm(PRIMERA_HORA)} y las ${hhmm(ULTIMA_HORA)}.` }
  if (fechaHora.getTime() - ahora.getTime() < ANTICIPACION_MIN * 60_000) return { codigo: 'muy_pronto', mensaje: 'Las reuniones se agendan con al menos 2 horas de anticipación.' }
  if (choca(fechaHora.getTime(), ocupadas)) return { codigo: 'hora_ocupada', mensaje: `El asesor ya tiene una reunión cerca de esa hora el ${textoDia(fechaHora)}: cada reunión dura 1 hora.` }
  return null
}

/**
 * Próximos días con horas libres (en punto, 10:00–18:00) que no chocan con
 * reuniones del vendedor ni rompen la anticipación de 2 h.
 * @returns {{fecha:string, dia:string, horas:string[]}[]}
 */
function diasDisponibles(ahora, ocupadas = [], n = 5, maxDias = 30) {
  const { desdeHoraChile } = require('./fechaChile')
  const res = []
  for (let i = 0; i < maxDias && res.length < n; i++) {
    const d = new Date(ahora.getTime() + i * 86_400_000)
    const p = partesChile(d)
    if (FERIADOS[p.clave] || p.dow === 0 || p.dow === 6) continue
    const [y, m, dd] = p.clave.split('-').map(Number)
    const horas = []
    for (let min = PRIMERA_HORA; min <= ULTIMA_HORA; min += PASO_MIN) {
      const t = desdeHoraChile(y, m, dd, Math.floor(min / 60), min % 60)
      if (!motivoRechazo(t, ahora, ocupadas)) horas.push(hhmm(min))
    }
    if (horas.length) res.push({ fecha: p.clave, dia: textoDia(d), horas })
  }
  return res
}

/**
 * Inicios (ms) de las reuniones del vendedor entre `desde` y +45 días.
 * Excluye las del propio lead: si reagenda, su cita se mueve (no se suma).
 */
async function horasOcupadas(vendedorId, desde = new Date(), excluirLeadId = null) {
  const visitas = await prisma.visita.findMany({
    where: {
      vendedorId: Number(vendedorId),
      fechaHora: { gte: new Date(desde.getTime() - 86_400_000), lte: new Date(desde.getTime() + 45 * 86_400_000) },
      ...(excluirLeadId ? { leadId: { not: Number(excluirLeadId) } } : {}),
    },
    select: { fechaHora: true },
  })
  return visitas.map(v => v.fechaHora.getTime())
}

async function asegurarFeriados(ahora = new Date()) {
  const a = partesChile(ahora).anio
  await cargarFeriados(a)
  await cargarFeriados(a + 1)
}

module.exports = {
  FERIADOS, ANTICIPACION_MIN, DURACION_MIN, PRIMERA_HORA, ULTIMA_HORA,
  claveDia, motivoRechazo, diasDisponibles, horasOcupadas, asegurarFeriados,
}
