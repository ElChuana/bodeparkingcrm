// Dashboard del agente de voz Marcela — GET /api/voz/dashboard?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
// Todo sale del CRM (no consulta ElevenLabs):
//   - llamadas  = Actividad LLAMADA con la marca [ElevenLabs <conv>] (webhook post-llamada)
//   - reuniones = NOTA "Cita agendada vía <key del agente>" (la deja /voz/agendar → webhookWebinar)
//   - autollamadas = NOTA [Marcela-auto] (lib/autollamada.js), para medir el tiempo de respuesta
const prisma = require('../lib/prisma')
const { VOZ_API_KEY_NOMBRE } = require('../config')
const { MARCA } = require('../lib/autollamada')
const { CATEGORIAS } = require('../lib/clasificarLlamada')

const TZ = 'America/Santiago'
const diaChile = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d) // YYYY-MM-DD

// "🤖 Llamada de Marcela (IA) · 2 min 15 s" → 135
function duracionSeg(desc) {
  const m = String(desc || '').match(/[·(]\s*(?:(\d+)\s*min\s*)?(\d+)\s*s\b/)
  return m ? Number(m[1] || 0) * 60 + Number(m[2]) : null
}
const resumenDe = (desc) => String(desc || '').match(/Resumen:\s*(.+)/)?.[1]?.trim() || null
// Categoría que dejó el CRM en la actividad ("Categoría: 👍 Interesado — …");
// sin conversación = sin_respuesta. Llamadas antiguas sin categoría → null.
function categoriaDe(desc, contesto) {
  const linea = String(desc || '').match(/Categoría:\s*([^\n—]+)/)?.[1]?.trim()
  if (linea) {
    if (linea === '💬 Sin conversación') return 'sin_respuesta'
    const k = Object.keys(CATEGORIAS).find(c => CATEGORIAS[c].etiqueta === linea)
    if (k) return k
  }
  return contesto ? null : 'sin_respuesta'
}
const convDe = (desc) => String(desc || '').match(/\[ElevenLabs ([^\]]+)\]/)?.[1] || null

function rango(q) {
  const hasta = q.hasta ? new Date(`${q.hasta}T23:59:59-03:00`) : new Date()
  const desde = q.desde ? new Date(`${q.desde}T00:00:00-03:00`) : new Date(hasta.getTime() - 30 * 864e5)
  return { desde, hasta }
}

const dashboard = async (req, res) => {
  try {
    const { desde, hasta } = rango(req.query)
    const enRango = { gte: desde, lte: hasta }
    const leadSel = { select: { id: true, etapa: true, campana: true, creadoEn: true,
      contacto: { select: { nombre: true, apellido: true, telefono: true } },
      vendedor: { select: { nombre: true } } } }

    const [acts, citas, autos] = await Promise.all([
      prisma.actividad.findMany({
        where: { tipo: { in: ['LLAMADA', 'WHATSAPP'] }, descripcion: { contains: '[ElevenLabs ' }, fecha: enRango },
        orderBy: { fecha: 'desc' },
        include: { lead: leadSel },
      }),
      prisma.interaccion.findMany({
        where: { tipo: 'NOTA', descripcion: { startsWith: 'Cita' }, AND: [{ descripcion: { contains: `vía ${VOZ_API_KEY_NOMBRE}` } }], fecha: enRango },
        orderBy: { fecha: 'desc' },
        include: { lead: { ...leadSel, select: { ...leadSel.select, visitas: { select: { fechaHora: true, tipo: true }, orderBy: { fechaHora: 'desc' }, take: 1 } } } },
      }),
      prisma.interaccion.findMany({
        where: { tipo: 'NOTA', descripcion: { contains: MARCA }, fecha: enRango },
        select: { fecha: true, descripcion: true, lead: { select: { creadoEn: true } } },
      }),
    ])

    const llamadas = acts.map(a => ({
      id: a.id,
      fecha: a.fecha,
      leadId: a.leadId,
      cliente: `${a.lead.contacto.nombre || ''} ${a.lead.contacto.apellido || ''}`.trim(),
      telefono: a.lead.contacto.telefono,
      campana: a.lead.campana,
      etapa: a.lead.etapa,
      vendedor: a.lead.vendedor?.nombre || null,
      canal: a.tipo === 'WHATSAPP' ? 'whatsapp' : 'llamada',
      contesto: a.resultado === 'CONTESTO',
      categoria: categoriaDe(a.descripcion, a.resultado === 'CONTESTO'),
      duracionSeg: duracionSeg(a.descripcion),
      resumen: resumenDe(a.descripcion) || a.descripcion.split('\n')[0].replace(/\s*\[ElevenLabs[^\]]*\]/, ''),
      motivoCategoria: String(a.descripcion || '').match(/Categoría:[^—\n]*—\s*(.+)/)?.[1]?.trim() || null,
      conversationId: convDe(a.descripcion),
    }))

    const soloLlamadas = llamadas.filter(l => l.canal === 'llamada')
    const chats = llamadas.filter(l => l.canal === 'whatsapp')
    const contestadas = soloLlamadas.filter(l => l.contesto)
    const segs = contestadas.map(l => l.duracionSeg).filter(Number.isFinite)
    const autosOk = autos.filter(a => !a.descripcion.startsWith('⚠️'))
    const respuestaMin = autosOk
      .map(a => (a.fecha - a.lead.creadoEn) / 60000)
      .filter(m => Number.isFinite(m) && m >= 0 && m <= 1440) // reactivados: creadoEn es antiguo, no mide respuesta
      .sort((a, b) => a - b)

    // Serie diaria
    const porDia = {}
    const dia = (k) => (porDia[k] ||= { dia: k, llamadas: 0, contestadas: 0, reuniones: 0 })
    for (const l of llamadas) { const d = dia(diaChile(l.fecha)); d.llamadas++; if (l.contesto) d.contestadas++ }
    for (const c of citas) dia(diaChile(c.fecha)).reuniones++

    res.json({
      desde, hasta,
      kpis: {
        llamadas: soloLlamadas.length,
        contestadas: contestadas.length,
        tasaContacto: soloLlamadas.length ? contestadas.length / soloLlamadas.length : null,
        chatsWhatsapp: chats.length,
        chatsConRespuesta: chats.filter(c => c.contesto).length,
        reuniones: citas.length,
        tasaReunion: contestadas.length ? citas.length / contestadas.length : null,
        minutos: Math.round(llamadas.reduce((s, l) => s + (l.duracionSeg || 0), 0) / 60),
        duracionPromedioSeg: segs.length ? Math.round(segs.reduce((a, b) => a + b, 0) / segs.length) : null,
        autollamadas: autos.length,
        autollamadasFallidas: autos.length - autosOk.length,
        respuestaMedianaMin: respuestaMin.length ? respuestaMin[Math.floor(respuestaMin.length / 2)] : null,
      },
      porCategoria: Object.keys(CATEGORIAS).map(c => ({
        categoria: c, etiqueta: CATEGORIAS[c].etiqueta, cantidad: llamadas.filter(l => l.categoria === c).length,
      })).filter(x => x.cantidad > 0),
      serie: Object.values(porDia).sort((a, b) => a.dia.localeCompare(b.dia)),
      llamadas,
      reuniones: citas.map(c => ({
        fecha: c.fecha,
        leadId: c.leadId,
        cliente: `${c.lead.contacto.nombre || ''} ${c.lead.contacto.apellido || ''}`.trim(),
        vendedor: c.lead.vendedor?.nombre || null,
        cita: c.lead.visitas[0]?.fechaHora || null,
        tipo: c.lead.visitas[0]?.tipo || null,
        etapa: c.lead.etapa,
      })),
      config: {
        autollamadaActiva: process.env.VOZ_AUTOLLAMADA === 'on',
        horario: 'Llamada 1: L-V 9–20, sáb 10–19 · Recontactos: L-V 9–20, sáb 11–15 · WhatsApp: inmediato fuera de horario (hora de Chile)',
      },
    })
  } catch (err) {
    console.error('[Voz dashboard]', err)
    res.status(500).json({ error: 'Error al armar el dashboard de Marcela.' })
  }
}

module.exports = { dashboard, duracionSeg }
