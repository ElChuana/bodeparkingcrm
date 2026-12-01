// Llamada automática de Marcela (agente de voz ElevenLabs) a cada lead NUEVO.
//
// - Al crear un lead por POST /api/public/leads (formulario web, conector Meta)
//   se llama al instante si estamos en horario de llamadas. Igual con los
//   REACTIVADOS (lead frío que vuelve a dejar sus datos). Los de WEBINAR no se llaman.
// - Fuera de horario no se llama: el job `autollamadas` (cada 10 min) toma los
//   leads pendientes cuando se abre la ventana.
// - Cada lead se llama UNA sola vez: antes de marcar se deja una NOTA con la
//   marca [Marcela-auto] en su timeline (es el "candado" y queda a la vista).
// - El resultado de la llamada (resumen, no contestó, reunión) lo registra el
//   webhook post-llamada (controllers/vozController.js).
//
// Se activa con VOZ_AUTOLLAMADA=on y necesita ELEVENLABS_API_KEY,
// ELEVENLABS_AGENT_ID y ELEVENLABS_PHONE_NUMBER_ID (número SIP de Zadarma).

const prisma = require('./prisma')
const { esTelefonoChileno, esNombreBasura } = require('./rrss')
const { enviarPrimerContacto } = require('./whatsapp')

const MARCA = '[Marcela-auto]'
const MARCA_MANUAL = '[Marcela-manual]'
const TZ = 'America/Santiago'

// ─── Horario de llamadas (hora de Chile) ──────────────────────────
// directo     = llamada 1 a un lead nuevo/reactivado: L-V 9–20 · sáb 10–19
// recontacto  = llamadas 2 y 3:                     L-V 9–20 · sáb 11–15
// Domingo no se llama. Fuera del horario directo, el lead recibe WhatsApp al instante.
// (gerencia, 1-dic-2026)
const HORARIOS = {
  directo:    { 1: [9, 20], 2: [9, 20], 3: [9, 20], 4: [9, 20], 5: [9, 20], 6: [10, 19] },
  recontacto: { 1: [9, 20], 2: [9, 20], 3: [9, 20], 4: [9, 20], 5: [9, 20], 6: [11, 15] },
}
const HORARIO = HORARIOS.directo

function horaChile(fecha = new Date()) {
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(fecha).map(p => [p.type, p.value]))
  const dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[partes.weekday]
  return { dia, minutos: Number(partes.hour) * 60 + Number(partes.minute) }
}

function dentroDeHorario(fecha = new Date(), tipo = 'directo') {
  const { dia, minutos } = horaChile(fecha)
  const v = HORARIOS[tipo][dia]
  return !!v && minutos >= v[0] * 60 && minutos < v[1] * 60
}

// "+56 9 7641 7336" / "976417336" / "56976417336" → "+56976417336"; null si no es celular chileno
function aE164Chile(tel) {
  if (!esTelefonoChileno(tel)) return null
  return '+56' + String(tel).replace(/\D/g, '').slice(-9)
}

const ETAPAS_LLAMABLES = ['NUEVO', 'REACTIVADO']
const TEXTO_REACTIVADO = 'Lead REACTIVADO' // nota que deja el reingreso (publicController)

// ¿Es llamable este lead? Devuelve el motivo si no.
function motivoNoLlamar({ lead, contacto }) {
  if (!lead || !contacto) return 'sin lead'
  // NUEVO = primera vez · REACTIVADO = estaba frío (perdido/no contesta) y volvió a dejar sus datos
  if (!ETAPAS_LLAMABLES.includes(lead.etapa)) return `etapa ${lead.etapa}`
  // Los leads de webinar NO se llaman (decisión de gerencia, 30-nov-2026)
  if (lead.campanaRef?.esWebinar || /webinar/i.test(lead.campana || '')) return 'lead de webinar'
  if (!aE164Chile(contacto.telefono)) return 'teléfono no es celular chileno'
  if (esNombreBasura(contacto.nombre)) return 'nombre de relleno'
  return null
}

const activa = () => process.env.VOZ_AUTOLLAMADA === 'on'
  && process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_AGENT_ID && process.env.ELEVENLABS_PHONE_NUMBER_ID

// OJO: la API de ElevenLabs NO responde al marcar; responde cuando el cliente
// CONTESTA (o cuando falla: ocupado, no disponible). Mientras suena, la llamada
// ya está en curso. Por eso el timeout es largo y un timeout NO es una falla.
const ESPERA_MS = 90_000

async function iniciarLlamada(numero) {
  let r
  try {
    r = await fetch('https://api.elevenlabs.io/v1/convai/sip-trunk/outbound-call', {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agent_id: process.env.ELEVENLABS_AGENT_ID,
      agent_phone_number_id: process.env.ELEVENLABS_PHONE_NUMBER_ID,
      to_number: numero,
    }),
    signal: AbortSignal.timeout(ESPERA_MS),
  })
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return { ok: true, sinConfirmar: true, conversationId: null, mensaje: 'sonó más de 90 s sin respuesta de ElevenLabs' }
    }
    throw err
  }
  const d = await r.json().catch(() => ({}))
  return { ok: r.ok && d.success !== false, conversationId: d.conversation_id || null, mensaje: d.message || `HTTP ${r.status}` }
}

const enCurso = new Set() // evita doble disparo dentro del mismo proceso

// ─── Reintentos: hasta 3 llamadas automáticas por entrada del lead ──
const MAX_INTENTOS = 3
// Espera mínima desde el intento anterior: el 2º el mismo día (≥ 3 h), el 3º otro día (≥ 20 h)
const ESPERA_INTENTO = { 2: 3 * 3600_000, 3: 20 * 3600_000 }
// Tras el WhatsApp de primer contacto se espera 3 h antes de volver a llamar
const ESPERA_TRAS_WHATSAPP = 3 * 3600_000

// "dial failed with 480 Temporarily unavailable (SIP 480)" → texto entendible
function motivoMarcado(mensaje) {
  const m = String(mensaje || '')
  if (/\b480\b/.test(m)) return 'teléfono apagado o sin señal'
  if (/\b486\b/.test(m)) return 'ocupado o rechazó la llamada'
  if (/\b603\b/.test(m)) return 'rechazó la llamada'
  if (/\b(404|484|604)\b/.test(m)) return 'el número no existe'
  if (/\b(408|487)\b/.test(m)) return 'sonó y no contestó'
  return null // no es del teléfono del cliente: error real
}

// Nota-candado ANTES de marcar (así nunca se llama dos veces) y luego el resultado del disparo
async function marcarConNota(leadId, numero, intento) {
  const tag = `(intento ${intento}/${MAX_INTENTOS})`
  const nota = await prisma.interaccion.create({
    data: { leadId, tipo: 'NOTA', descripcion: `📞 Marcela (IA) llamando automáticamente al ${numero} ${tag}… ${MARCA}` },
  })
  let res
  try { res = await iniciarLlamada(numero) } catch (err) { res = { ok: false, mensaje: err.message } }
  const delCliente = !res.ok && motivoMarcado(res.mensaje)
  await prisma.interaccion.update({
    where: { id: nota.id },
    data: {
      descripcion: res.ok
        ? `📞 Marcela (IA) llamó automáticamente al ${numero} ${tag}. El resultado queda en la actividad de la llamada. ${MARCA}`
        : delCliente
          ? `📞 Marcela (IA) llamó al ${numero} ${tag}: ${delCliente}. ${MARCA}`
          : `⚠️ Marcela (IA) no pudo llamar al ${numero} ${tag}: ${res.mensaje}. ${MARCA}`,
    },
  })
  return res
}

/**
 * Llama al lead si corresponde. Nunca lanza: los errores quedan en la nota.
 * @returns {Promise<string>} qué pasó (para logs)
 */
async function autollamarLead(leadId) {
  if (!activa()) return 'desactivada'
  if (!dentroDeHorario()) {
    // Fuera de horario no se llama (el job lo llama al abrir la ventana), pero
    // se le escribe por WhatsApp al instante para que no espere sin respuesta
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { contacto: true, campanaRef: { select: { esWebinar: true } } } })
    if (motivoNoLlamar({ lead, contacto: lead?.contacto })) return 'fuera de horario'
    const wa = await enviarPrimerContacto(leadId, 'entró fuera del horario de llamadas', new Date(Date.now() - 3 * 24 * 3600_000))
    return `fuera de horario · ${wa}`
  }
  if (enCurso.has(leadId)) return 'en curso'
  enCurso.add(leadId)
  try {
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { contacto: true, campanaRef: { select: { esWebinar: true } } } })
    const motivo = motivoNoLlamar({ lead, contacto: lead?.contacto })
    if (motivo) return `no se llama: ${motivo}`

    // Una llamada por ENTRADA: un NUEVO se llama una vez; un REACTIVADO se
    // vuelve a llamar solo si no se llamó después de su última reactivación.
    let desde = new Date(0)
    if (lead.etapa === 'REACTIVADO') {
      const reac = await prisma.interaccion.findFirst({
        where: { leadId, descripcion: { contains: TEXTO_REACTIVADO } },
        orderBy: { fecha: 'desc' }, select: { fecha: true },
      })
      if (!reac) return 'no se llama: reactivado sin nota de reingreso'
      desde = reac.fecha
    }
    const ya = await prisma.interaccion.findFirst({ where: { leadId, descripcion: { contains: MARCA }, fecha: { gte: desde } }, select: { id: true } })
    if (ya) return 'ya llamado'  // los intentos 2 y 3 los hace reintentarNoContesta()

    const res = await marcarConNota(leadId, aE164Chile(lead.contacto.telefono), 1)
    return res.ok ? `llamando (${res.conversationId})` : `falló: ${res.mensaje}`
  } catch (err) {
    console.error('[Autollamada]', leadId, err)
    return `error: ${err.message}`
  } finally {
    enCurso.delete(leadId)
  }
}

/**
 * Intentos 2 y 3 para leads que Marcela llamó y no contestaron (etapa NO_CONTESTA).
 * Se detiene si: ya hubo 3 intentos; el cliente conversó con Marcela; un
 * vendedor registró actividad propia; o el lead cambió de etapa.
 * @returns {Promise<string[]>} log de lo que hizo
 */
async function reintentarNoContesta(limite = 3) {
  if (!activa() || !dentroDeHorario(new Date(), 'recontacto')) return []
  const ventana = new Date(Date.now() - 5 * 24 * 3600_000)
  const corte = new Date(process.env.VOZ_AUTOLLAMADA_DESDE || 0)
  const desde = ventana > corte ? ventana : corte
  // Intentos = llamadas de Marcela (automáticas o con el botón) en la ventana
  const INTENTO = { OR: [{ descripcion: { contains: MARCA } }, { descripcion: { contains: MARCA_MANUAL } }], fecha: { gte: desde } }
  const candidatos = await prisma.lead.findMany({
    // Contacto inicial / Recontacto 2 = van en el ciclo de 3; No contesta = leads de antes del cambio
    where: { etapa: { in: ['NO_CONTESTA', 'CONTACTO_INICIAL', 'RECONTACTO_2'] }, interacciones: { some: INTENTO } }, // tras el 3º sin respuesta queda PERDIDO
    select: {
      id: true, etapa: true, contacto: { select: { telefono: true } },
      interacciones: { where: INTENTO, orderBy: { fecha: 'asc' }, select: { fecha: true } },
    },
    take: 50,
  })
  const log = []
  for (const l of candidatos) {
    if (log.length >= limite) break
    const intentos = l.interacciones.length
    if (intentos >= MAX_INTENTOS) continue
    const primero = l.interacciones[0].fecha
    const ultimo = l.interacciones[intentos - 1].fecha
    const siguiente = intentos + 1
    // Si alguien movió el lead a otra etapa del ciclo, se respeta (p.ej. Contacto inicial tras conversar)
    const esperada = ['CONTACTO_INICIAL', 'RECONTACTO_2'][intentos - 1]
    if (l.etapa !== 'NO_CONTESTA' && l.etapa !== esperada) continue
    if (Date.now() - ultimo.getTime() < ESPERA_INTENTO[siguiente]) continue
    // Si se le mandó WhatsApp hace menos de 3 h, se espera: puede estar chateando
    // (el chat recién llega al CRM 15 min después de que termina)
    const waReciente = await prisma.interaccion.findFirst({
      where: { leadId: l.id, descripcion: { contains: '[Marcela-wa]' }, fecha: { gte: new Date(Date.now() - ESPERA_TRAS_WHATSAPP) } },
      select: { id: true },
    })
    if (waReciente) continue
    // ¿Conversó con Marcela o la gestionó un vendedor desde el primer intento?
    const [hablo, vendedor] = await Promise.all([
      prisma.actividad.findFirst({ where: { leadId: l.id, tipo: { in: ['LLAMADA', 'WHATSAPP'] }, resultado: 'CONTESTO', fecha: { gte: primero } }, select: { id: true } }), // respondió por llamada o WhatsApp
      prisma.actividad.findFirst({ where: { leadId: l.id, usuarioId: { not: null }, creadoEn: { gte: primero }, fecha: { lte: new Date() } }, select: { id: true } }),
    ])
    if (hablo || vendedor) continue
    const numero = aE164Chile(l.contacto.telefono)
    if (!numero || enCurso.has(l.id)) continue
    enCurso.add(l.id)
    try {
      const res = await marcarConNota(l.id, numero, siguiente)
      log.push(`${l.id}: intento ${siguiente} ${res.ok ? 'llamando' : res.mensaje}`)
    } catch (err) {
      log.push(`${l.id}: error ${err.message}`)
    } finally {
      enCurso.delete(l.id)
    }
  }
  return log
}

// ─── Llamada manual (botón "Llamar con Marcela" en la ficha del lead) ───
// Sin filtro de etapa ni de horario (lo decide quien aprieta el botón), pero
// con celular chileno válido y sin repetir si ya se llamó en los últimos 5 min.

async function llamarManual(leadId, usuario) {
  if (!(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_AGENT_ID && process.env.ELEVENLABS_PHONE_NUMBER_ID)) {
    return { ok: false, status: 503, error: 'Marcela no está configurada en el servidor.' }
  }
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { contacto: true } })
  if (!lead) return { ok: false, status: 404, error: 'Lead no encontrado.' }
  const numero = aE164Chile(lead.contacto.telefono)
  if (!numero) return { ok: false, status: 400, error: 'El lead no tiene un celular chileno válido.' }

  const reciente = await prisma.interaccion.findFirst({
    where: { leadId, descripcion: { contains: MARCA_MANUAL }, fecha: { gte: new Date(Date.now() - 5 * 60_000) } },
    select: { id: true },
  })
  if (reciente || enCurso.has(leadId)) return { ok: false, status: 409, error: 'Marcela ya llamó a este lead hace menos de 5 minutos.' }

  enCurso.add(leadId)
  const quien = usuario?.nombre || 'Gerencia'
  let nota
  try {
    nota = await prisma.interaccion.create({
      data: { leadId, usuarioId: usuario?.id || null, tipo: 'NOTA', descripcion: `📞 ${quien} pidió a Marcela (IA) llamar al ${numero}… ${MARCA_MANUAL}` },
    })
  } catch (err) {
    enCurso.delete(leadId)
    throw err
  }
  // La API de ElevenLabs recién responde cuando el cliente contesta: el botón
  // no espera; el resultado del disparo queda en la nota y el de la
  // conversación en la actividad (webhook post-llamada).
  ;(async () => {
    let res
    try { res = await iniciarLlamada(numero) } catch (err) { res = { ok: false, mensaje: err.message } }
    await prisma.interaccion.update({
      where: { id: nota.id },
      data: {
        descripcion: res.ok
          ? `📞 ${quien} pidió a Marcela (IA) llamar al ${numero}. El resultado queda en la actividad de la llamada. ${MARCA_MANUAL}`
          : motivoMarcado(res.mensaje)
            ? `📞 Marcela (IA) llamó al ${numero}: ${motivoMarcado(res.mensaje)}. ${MARCA_MANUAL}`
            : `⚠️ Marcela (IA) no pudo llamar al ${numero}: ${res.mensaje}. ${MARCA_MANUAL}`,
      },
    }).catch(e => console.error('[Llamada manual] nota', e))
  })().finally(() => enCurso.delete(leadId))

  return { ok: true, numero }
}

// ─── Estado de la última llamada manual (para el indicador del botón) ───
// La API de ElevenLabs no dice el teléfono en el listado: se revisan las
// conversaciones que partieron después del clic y se busca la del número.
async function elevenGet(ruta) {
  const r = await fetch(`https://api.elevenlabs.io/v1/convai/${ruta}`, {
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new Error(`ElevenLabs HTTP ${r.status}`)
  return JSON.parse(await r.text())
}

async function estadoLlamadaManual(leadId) {
  const nota = await prisma.interaccion.findFirst({
    where: { leadId, descripcion: { contains: MARCA_MANUAL }, fecha: { gte: new Date(Date.now() - 20 * 60_000) } },
    orderBy: { fecha: 'desc' }, select: { fecha: true, descripcion: true },
  })
  if (!nota) return { estado: 'ninguna' }
  if (nota.descripcion.startsWith('⚠️')) return { estado: 'fallo', mensaje: nota.descripcion.replace(MARCA_MANUAL, '').trim() }

  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { contacto: { select: { telefono: true } } } })
  const numero = aE164Chile(lead?.contacto?.telefono)
  const desde = Math.floor(nota.fecha.getTime() / 1000) - 60
  const lista = await elevenGet(`conversations?agent_id=${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID)}&page_size=10`)
  const candidatas = (lista.conversations || []).filter(c => c.start_time_unix_secs >= desde)
  for (const c of candidatas.slice(0, 4)) {
    const d = await elevenGet(`conversations/${c.conversation_id}`)
    if (d.metadata?.phone_call?.external_number !== numero) continue
    const turnos = d.transcript || []
    const contesto = turnos.some(t => t.role === 'user' && String(t.message || '').trim())
    const dur = d.metadata?.call_duration_secs || 0
    let estado
    if (d.status === 'failed') estado = 'fallo'
    else if (d.status === 'done') estado = 'terminada'
    else if (d.status === 'processing') estado = 'procesando'
    else estado = turnos.length ? 'en_curso' : 'sonando'
    return {
      estado, contesto, duracionSeg: dur,
      inicio: (d.metadata?.start_time_unix_secs || 0) * 1000,
      resumen: d.analysis?.transcript_summary || null,
      mensaje: d.metadata?.error?.reason || null,
    }
  }
  return { estado: 'marcando' }
}

// Para usar justo después de crear un lead: no bloquea la respuesta HTTP
function autollamarEnSegundoPlano(leadId) {
  setImmediate(() => autollamarLead(leadId).then(r => console.log('[Autollamada]', leadId, r)))
}

// Leads por llamar (para el job): NUEVOS de los últimos 3 días y REACTIVADOS
// cuya reactivación fue en los últimos 3 días. autollamarLead revisa el resto
// (webinar, teléfono, si ya se llamó después de la reactivación).
async function leadsPendientes(limite = 3) {
  const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000)
  const creadoDesde = new Date(process.env.VOZ_AUTOLLAMADA_DESDE || 0)
  const corte = desde > creadoDesde ? desde : creadoDesde
  const noWebinar = {
    // OR con null explícito: NOT(campana ILIKE …) descarta las filas con campana NULL
    OR: [{ campana: null }, { NOT: { campana: { contains: 'webinar', mode: 'insensitive' } } }],
    NOT: { campanaRef: { esWebinar: true } },
    contacto: { telefono: { not: null } },
  }
  const [nuevos, reactivados] = await Promise.all([
    prisma.lead.findMany({
      where: { ...noWebinar, etapa: 'NUEVO', creadoEn: { gte: corte }, interacciones: { none: { descripcion: { contains: MARCA } } } },
      orderBy: { creadoEn: 'asc' }, take: limite, select: { id: true },
    }),
    prisma.lead.findMany({
      where: { ...noWebinar, etapa: 'REACTIVADO', interacciones: { some: { descripcion: { contains: TEXTO_REACTIVADO }, fecha: { gte: corte } } } },
      orderBy: { actualizadoEn: 'asc' }, take: limite * 3, select: { id: true },
    }),
  ])
  // Los reactivados ya llamados los descarta autollamarLead ('ya llamado'); aquí solo se limita el lote
  return [...nuevos, ...reactivados].slice(0, limite * 2)
}

module.exports = {
  MARCA, HORARIO, HORARIOS, horaChile, dentroDeHorario, aE164Chile, motivoNoLlamar,
  autollamarLead, autollamarEnSegundoPlano, leadsPendientes, llamarManual, estadoLlamadaManual,
  reintentarNoContesta, motivoMarcado, MAX_INTENTOS,
}
