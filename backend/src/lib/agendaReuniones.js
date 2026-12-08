// Reglas de agenda de las reuniones que agenda Marcela (IA):
//   1. Máximo UNA reunión por día por vendedor (antes se juntaban 4–6 a la misma hora).
//   2. Mínimo 2 horas de anticipación (no se agenda para "en 1 hora").
//   3. Nunca en feriados, sábados ni domingos; solo L-V 10:00–18:30 (hora de inicio).
// Las funciones puras (motivoRechazo, diasDisponibles) se testean sin BD.

const prisma = require('./prisma')

const TZ = 'America/Santiago'
const PRIMERA_HORA = 10 * 60       // 10:00
const ULTIMA_HORA = 18 * 60 + 30   // 18:30 (último inicio: la reunión termina ~19:00)
const ANTICIPACION_MIN = 120       // 2 horas
const PASO_MIN = 30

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

/**
 * ¿Por qué NO se puede agendar a esa hora? null = se puede.
 * @param {Date} fechaHora  inicio de la reunión
 * @param {Date} ahora
 * @param {Set<string>} ocupados  días (AAAA-MM-DD Chile) en que el vendedor ya tiene reunión
 */
function motivoRechazo(fechaHora, ahora, ocupados = new Set()) {
  const p = partesChile(fechaHora)
  if (FERIADOS[p.clave]) return { codigo: 'feriado', mensaje: `El ${textoDia(fechaHora)} es feriado (${FERIADOS[p.clave]}): no se agendan reuniones.` }
  if (p.dow === 0 || p.dow === 6) return { codigo: 'fin_de_semana', mensaje: 'Las reuniones son solo de lunes a viernes.' }
  if (p.min < PRIMERA_HORA || p.min > ULTIMA_HORA) return { codigo: 'fuera_de_horario', mensaje: `Las reuniones son entre las ${hhmm(PRIMERA_HORA)} y las ${hhmm(ULTIMA_HORA)}.` }
  if (fechaHora.getTime() - ahora.getTime() < ANTICIPACION_MIN * 60_000) return { codigo: 'muy_pronto', mensaje: 'Las reuniones se agendan con al menos 2 horas de anticipación.' }
  if (ocupados.has(p.clave)) return { codigo: 'dia_ocupado', mensaje: `El ${textoDia(fechaHora)} el asesor ya tiene una reunión: se agenda una sola por día.` }
  return null
}

/**
 * Próximos días en que se puede agendar, con la primera hora posible.
 * @returns {{fecha:string, dia:string, desde:string, hasta:string}[]}
 */
function diasDisponibles(ahora, ocupados = new Set(), n = 5, maxDias = 30) {
  const res = []
  const hoy = partesChile(ahora)
  for (let i = 0; i < maxDias && res.length < n; i++) {
    const d = new Date(ahora.getTime() + i * 86_400_000)
    const p = partesChile(d)
    if (FERIADOS[p.clave] || p.dow === 0 || p.dow === 6 || ocupados.has(p.clave)) continue
    let desde = PRIMERA_HORA
    if (p.clave === hoy.clave) {
      desde = Math.max(desde, Math.ceil((hoy.min + ANTICIPACION_MIN) / PASO_MIN) * PASO_MIN)
      if (desde > ULTIMA_HORA) continue
    }
    res.push({ fecha: p.clave, dia: textoDia(d), desde: hhmm(desde), hasta: hhmm(ULTIMA_HORA) })
  }
  return res
}

/**
 * Días (clave Chile) con reunión del vendedor entre `desde` y +45 días.
 * Excluye las del propio lead: si reagenda, su cita se mueve (no se suma).
 */
async function diasOcupados(vendedorId, desde = new Date(), excluirLeadId = null) {
  const visitas = await prisma.visita.findMany({
    where: {
      vendedorId: Number(vendedorId),
      fechaHora: { gte: new Date(desde.getTime() - 86_400_000), lte: new Date(desde.getTime() + 45 * 86_400_000) },
      ...(excluirLeadId ? { leadId: { not: Number(excluirLeadId) } } : {}),
    },
    select: { fechaHora: true },
  })
  return new Set(visitas.map(v => claveDia(v.fechaHora)))
}

async function asegurarFeriados(ahora = new Date()) {
  const a = partesChile(ahora).anio
  await cargarFeriados(a)
  await cargarFeriados(a + 1)
}

module.exports = {
  FERIADOS, ANTICIPACION_MIN, PRIMERA_HORA, ULTIMA_HORA,
  claveDia, motivoRechazo, diasDisponibles, diasOcupados, asegurarFeriados,
}
