const prisma = require('../lib/prisma')
const { notificarLead } = require('../lib/notifications')
const { puedeAccederLead } = require('../lib/acceso')
const { datosMiDia } = require('../lib/asistente')

const TIPOS_VALIDOS = ['REUNION_COMERCIAL', 'LLAMADA', 'WHATSAPP', 'EMAIL', 'OTRO']

const listarPorLead = async (req, res) => {
  const { leadId } = req.params
  try {
    if (!(await puedeAccederLead(req.usuario, leadId))) {
      return res.status(404).json({ error: 'Lead no encontrado.' })
    }
    const actividades = await prisma.actividad.findMany({
      where: { leadId: Number(leadId) },
      include: { usuario: { select: { nombre: true, apellido: true, rol: true } } },
      orderBy: { fecha: 'desc' }
    })
    res.json(actividades)
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener actividades.' })
  }
}

const crear = async (req, res) => {
  const { leadId, tipo, descripcion, fecha, resultado } = req.body

  if (!leadId || !tipo || !descripcion) {
    return res.status(400).json({ error: 'Lead, tipo y descripción son requeridos.' })
  }
  if (!TIPOS_VALIDOS.includes(tipo)) {
    return res.status(400).json({ error: 'Tipo de actividad inválido.' })
  }

  try {
    if (!(await puedeAccederLead(req.usuario, leadId))) {
      return res.status(404).json({ error: 'Lead no encontrado.' })
    }
    const actividad = await prisma.actividad.create({
      data: {
        leadId: Number(leadId),
        usuarioId: req.usuario.id,
        tipo,
        descripcion,
        ...(resultado !== undefined && { resultado }),
        ...(fecha && { fecha: new Date(fecha) })
      },
      include: { usuario: { select: { nombre: true, apellido: true } } }
    })

    // Notificar al vendedor si fue otro usuario quien registró la actividad
    const lead = await prisma.lead.findUnique({ where: { id: Number(leadId) }, select: { vendedorId: true } })
    if (lead?.vendedorId && lead.vendedorId !== req.usuario.id) {
      await notificarLead({
        leadId: Number(leadId),
        tipo: 'ACTIVIDAD_EN_LEAD',
        mensaje: `${req.usuario.nombre} registró una actividad en tu lead: ${tipo.toLowerCase().replace('_', ' ')} — "${descripcion.substring(0, 80)}"`,
        excluirUsuarioId: req.usuario.id,
        soloAVendedor: true
      }).catch(() => {})
    }

    res.status(201).json(actividad)
  } catch (err) {
    res.status(500).json({ error: 'Error al crear actividad.' })
  }
}

const actualizar = async (req, res) => {
  const { id } = req.params
  const { tipo, descripcion, fecha, resultado } = req.body
  if (tipo && !TIPOS_VALIDOS.includes(tipo)) {
    return res.status(400).json({ error: 'Tipo de actividad inválido.' })
  }
  try {
    const existente = await prisma.actividad.findUnique({ where: { id: Number(id) }, select: { leadId: true } })
    if (!existente || !(await puedeAccederLead(req.usuario, existente.leadId))) {
      return res.status(404).json({ error: 'Actividad no encontrada.' })
    }
    const actividad = await prisma.actividad.update({
      where: { id: Number(id) },
      data: {
        ...(tipo && { tipo }),
        ...(descripcion !== undefined && { descripcion }),
        ...(fecha && { fecha: new Date(fecha) }),
        ...(resultado !== undefined && { resultado })
      },
      include: { usuario: { select: { nombre: true, apellido: true } } }
    })
    res.json(actividad)
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar actividad.' })
  }
}

const eliminar = async (req, res) => {
  const { id } = req.params
  try {
    const existente = await prisma.actividad.findUnique({ where: { id: Number(id) }, select: { leadId: true } })
    if (!existente || !(await puedeAccederLead(req.usuario, existente.leadId))) {
      return res.status(404).json({ error: 'Actividad no encontrada.' })
    }
    await prisma.actividad.delete({ where: { id: Number(id) } })
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar actividad.' })
  }
}

// Pantalla "Hoy" del celular: lo que el usuario tiene que hacer hoy (siempre lo propio)
const miDia = async (req, res) => {
  try {
    res.json(await datosMiDia(req.usuario))
  } catch (err) {
    console.error('[mi-dia]', err)
    res.status(500).json({ error: 'Error al obtener tu día.' })
  }
}

const listarTodas = async (req, res) => {
  const esGerenciaOJV = ['GERENTE', 'JEFE_VENTAS'].includes(req.usuario.rol)
  const { desde, hasta, usuarioId } = req.query
  const filtroUsuario = esGerenciaOJV
    ? (usuarioId ? { usuarioId: Number(usuarioId) } : {})
    : { usuarioId: req.usuario.id }
  try {
    const actividades = await prisma.actividad.findMany({
      where: {
        ...(desde || hasta ? {
          fecha: {
            ...(desde && { gte: new Date(desde) }),
            ...(hasta && { lte: new Date(hasta) })
          }
        } : {}),
        ...filtroUsuario
      },
      include: {
        lead: {
          select: {
            id: true,
            contacto: { select: { nombre: true, apellido: true } }
          }
        },
        usuario: { select: { id: true, nombre: true, apellido: true } }
      },
      orderBy: { fecha: 'desc' }
    })
    res.json(actividades)
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener actividades.' })
  }
}

// ─── GET /api/actividades/pendientes ──────────────────────────────
// Tareas abiertas del equipo: actividades AGENDADAS (fecha posterior a su
// creación) con responsable y sin resultado. Incluye las atrasadas de los
// últimos 30 días y las próximas 30. Gerencia/JV ven todo (o filtran por
// usuarioId); un vendedor solo las suyas. Cerrar = PATCH resultado 'HECHO'.
const AGENDADA_MIN_MS = 5 * 60_000 // separa una tarea de un registro "lo hice ahora"

function esTareaAgendada(a) {
  return a.fecha.getTime() - a.creadoEn.getTime() > AGENDADA_MIN_MS
}

const listarPendientes = async (req, res) => {
  const esGerenciaOJV = ['GERENTE', 'JEFE_VENTAS'].includes(req.usuario.rol)
  const { usuarioId } = req.query
  const filtroUsuario = esGerenciaOJV
    ? (usuarioId ? { usuarioId: Number(usuarioId) } : { usuarioId: { not: null } })
    : { usuarioId: req.usuario.id }
  const ahora = Date.now()
  try {
    const filas = await prisma.actividad.findMany({
      where: {
        resultado: null,
        fecha: { gte: new Date(ahora - 30 * 864e5), lte: new Date(ahora + 30 * 864e5) },
        ...filtroUsuario,
      },
      include: {
        usuario: { select: { id: true, nombre: true, apellido: true } },
        lead: { select: { id: true, etapa: true, contacto: { select: { nombre: true, apellido: true, telefono: true } } } },
      },
      orderBy: { fecha: 'asc' },
    })
    res.json(filas.filter(esTareaAgendada).map(a => ({
      id: a.id, leadId: a.leadId, tipo: a.tipo, fecha: a.fecha, descripcion: a.descripcion,
      atrasada: a.fecha.getTime() < ahora,
      responsable: a.usuario ? `${a.usuario.nombre} ${a.usuario.apellido || ''}`.trim() : null,
      responsableId: a.usuario?.id || null,
      cliente: `${a.lead.contacto.nombre || ''} ${a.lead.contacto.apellido || ''}`.trim(),
      telefono: a.lead.contacto.telefono,
      etapa: a.lead.etapa,
    })))
  } catch (err) {
    console.error('[Actividades pendientes]', err)
    res.status(500).json({ error: 'Error al obtener las tareas pendientes.' })
  }
}

module.exports = {
  listarPendientes, esTareaAgendada, listarPorLead, listarTodas, crear, actualizar, eliminar, miDia }
