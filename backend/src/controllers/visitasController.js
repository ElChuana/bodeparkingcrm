const prisma = require('../lib/prisma')
const { puedeAccederLead } = require('../lib/acceso')
const { PIPELINE } = require('../lib/webinar')

const listarPorLead = async (req, res) => {
  const { leadId } = req.params
  try {
    if (!(await puedeAccederLead(req.usuario, leadId))) {
      return res.status(404).json({ error: 'Lead no encontrado.' })
    }
    const visitas = await prisma.visita.findMany({
      where: { leadId: Number(leadId) },
      include: {
        vendedor: { select: { nombre: true, apellido: true } },
        edificio: { select: { id: true, nombre: true } }
      },
      orderBy: { fechaHora: 'desc' }
    })
    res.json(visitas)
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener visitas.' })
  }
}

const listarTodas = async (req, res) => {
  const esGerenciaOJV = ['GERENTE', 'JEFE_VENTAS'].includes(req.usuario.rol)
  const { desde, hasta, vendedorId, edificioId, resultado } = req.query

  // Vendedores solo ven sus propias visitas
  const filtroVendedor = esGerenciaOJV
    ? (vendedorId ? { vendedorId: Number(vendedorId) } : {})
    : { vendedorId: req.usuario.id }

  try {
    const visitas = await prisma.visita.findMany({
      where: {
        ...filtroVendedor,
        ...(desde || hasta ? {
          fechaHora: {
            ...(desde && { gte: new Date(desde) }),
            ...(hasta && { lte: new Date(hasta) })
          }
        } : {}),
        ...(edificioId && { edificioId: Number(edificioId) }),
        // SIN_RESULTADO = visitas que aún no se cierran (resultado en null)
        ...(resultado && (resultado === 'SIN_RESULTADO' ? { resultado: null } : { resultado }))
      },
      include: {
        lead: {
          select: {
            id: true,
            contacto: { select: { nombre: true, apellido: true, telefono: true } }
          }
        },
        vendedor: { select: { id: true, nombre: true, apellido: true } },
        edificio: { select: { id: true, nombre: true } }
      },
      orderBy: { fechaHora: 'desc' }
    })
    res.json(visitas)
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener visitas.' })
  }
}

const crear = async (req, res) => {
  const { leadId, fechaHora, tipo, notas, edificioId, enlace } = req.body

  if (!leadId || !fechaHora || !tipo) {
    return res.status(400).json({ error: 'Lead, fecha/hora y tipo son requeridos.' })
  }

  try {
    if (!(await puedeAccederLead(req.usuario, leadId))) {
      return res.status(404).json({ error: 'Lead no encontrado.' })
    }
    const visita = await prisma.visita.create({
      data: {
        leadId: Number(leadId),
        vendedorId: req.usuario.id,
        edificioId: edificioId ? Number(edificioId) : null,
        fechaHora: new Date(fechaHora),
        tipo,
        notas,
        enlace: enlace?.trim() || null
      }
    })

    // Actualizar etapa del lead automáticamente
    await prisma.lead.update({
      where: { id: Number(leadId) },
      data: { etapa: 'VISITA_AGENDADA' }
    })

    await prisma.actividad.create({
      data: {
        leadId: Number(leadId),
        usuarioId: req.usuario.id,
        tipo: 'REUNION_COMERCIAL',
        descripcion: `Visita agendada para el ${new Date(fechaHora).toLocaleDateString('es-CL')} (${tipo})`,
        fecha: new Date(fechaHora)
      }
    })

    res.status(201).json(visita)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error al crear visita.' })
  }
}

const actualizarResultado = async (req, res) => {
  const { id } = req.params
  const { resultado, notas } = req.body

  try {
    const actual = await prisma.visita.findUnique({ where: { id: Number(id) }, select: { leadId: true } })
    if (!actual || !(await puedeAccederLead(req.usuario, actual.leadId))) {
      return res.status(404).json({ error: 'Visita no encontrada.' })
    }
    const visita = await prisma.visita.update({
      where: { id: Number(id) },
      data: { resultado, notas }
    })

    // Pasa a VISITA_REALIZADA solo si asistió, y sin retroceder un lead que ya va más adelante
    // (antes lo hacía también con NO_ASISTIO)
    const lead = await prisma.lead.findUnique({ where: { id: visita.leadId }, select: { etapa: true } })
    if (resultado === 'ASISTIO' && PIPELINE.indexOf(lead.etapa) < PIPELINE.indexOf('VISITA_REALIZADA')) {
      await prisma.lead.update({
        where: { id: visita.leadId },
        data: { etapa: 'VISITA_REALIZADA' }
      })
    }

    await prisma.actividad.create({
      data: {
        leadId: visita.leadId,
        usuarioId: req.usuario.id,
        tipo: 'REUNION_COMERCIAL',
        descripcion: `Visita realizada. Resultado: ${resultado}. ${notas || ''}`,
        resultado
      }
    })

    res.json(visita)
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Visita no encontrada.' })
    res.status(500).json({ error: 'Error al actualizar visita.' })
  }
}

// Edición completa de una visita (fecha, tipo, notas, edificio, vendedor)
const actualizar = async (req, res) => {
  const { id } = req.params
  const { fechaHora, tipo, notas, edificioId, vendedorId, enlace } = req.body

  try {
    const actual = await prisma.visita.findUnique({ where: { id: Number(id) }, select: { leadId: true } })
    if (!actual || !(await puedeAccederLead(req.usuario, actual.leadId))) {
      return res.status(404).json({ error: 'Visita no encontrada.' })
    }
    const visita = await prisma.visita.update({
      where: { id: Number(id) },
      data: {
        ...(fechaHora !== undefined && { fechaHora: new Date(fechaHora) }),
        ...(tipo !== undefined && { tipo }),
        ...(notas !== undefined && { notas: notas || null }),
        ...(edificioId !== undefined && { edificioId: edificioId ? Number(edificioId) : null }),
        ...(vendedorId !== undefined && { vendedorId: vendedorId ? Number(vendedorId) : null }),
        ...(enlace !== undefined && { enlace: enlace?.trim() || null }),
      },
      include: {
        vendedor: { select: { id: true, nombre: true, apellido: true } },
        edificio: { select: { id: true, nombre: true } }
      }
    })
    res.json(visita)
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Visita no encontrada.' })
    res.status(500).json({ error: 'Error al actualizar visita.' })
  }
}

const eliminar = async (req, res) => {
  const { id } = req.params
  const esGerenciaOJV = ['GERENTE', 'JEFE_VENTAS'].includes(req.usuario.rol)

  try {
    const visita = await prisma.visita.findUnique({
      where: { id: Number(id) }
    })
    if (!visita) return res.status(404).json({ error: 'Visita no encontrada.' })

    // Solo puede eliminar el creador o Gerente/JV
    if (!esGerenciaOJV && visita.vendedorId !== req.usuario.id) {
      return res.status(403).json({ error: 'Sin permiso para eliminar esta visita.' })
    }

    await prisma.visita.delete({ where: { id: Number(id) } })
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar visita.' })
  }
}

module.exports = { listarPorLead, listarTodas, crear, actualizarResultado, actualizar, eliminar }
