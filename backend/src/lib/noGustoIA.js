// Leads en la columna "No gustó IA": contestaron la llamada de Marcela (IA) y
// cortaron sin conversar. Marcela no los vuelve a llamar; el jefe de ventas los
// asigna a un vendedor y al asignarlos se le deja la tarea de llamarlos.

const prisma = require('./prisma')
const { proximoSeguimiento } = require('./voz')

const ETAPA = 'NO_GUSTO_IA'
const MARCA = '[no-gusto-ia]'

/**
 * Crea la tarea "📞 Llamar al cliente" para el vendedor recién asignado,
 * solo en leads que están en NO_GUSTO_IA. Idempotente: si el lead ya tiene una
 * tarea de llamada pendiente para ese vendedor, no la duplica. Nunca lanza.
 * @returns {Promise<number>} tareas creadas
 */
async function tareasAlAsignar(leadIds, vendedorId, ahora = new Date()) {
  try {
    const ids = (leadIds || []).map(Number).filter(Boolean)
    if (!ids.length || !vendedorId) return 0
    const leads = await prisma.lead.findMany({
      where: { id: { in: ids }, etapa: ETAPA },
      include: { contacto: { select: { nombre: true, apellido: true } } },
    })
    let creadas = 0
    for (const lead of leads) {
      const ya = await prisma.actividad.findFirst({
        where: { leadId: lead.id, usuarioId: Number(vendedorId), tipo: 'LLAMADA', fecha: { gte: ahora }, descripcion: { contains: MARCA } },
        select: { id: true },
      })
      if (ya) continue
      const fecha = proximoSeguimiento(ahora)
      await prisma.actividad.create({
        data: {
          leadId: lead.id, usuarioId: Number(vendedorId), tipo: 'LLAMADA', fecha,
          descripcion: `📞 Llamar al cliente — contestó la llamada de Marcela (IA) y cortó sin conversar. Llámalo tú: preséntate como persona. ${MARCA}`,
        },
      })
      const nombre = `${lead.contacto?.nombre || ''} ${lead.contacto?.apellido || ''}`.trim()
      await prisma.notificacion.create({
        data: {
          usuarioId: Number(vendedorId), tipo: 'ACTIVIDAD_EN_LEAD', referenciaId: lead.id, referenciaTipo: 'lead',
          mensaje: `📞 Te asignaron a ${nombre} (No gustó IA): le cortó a Marcela, llámalo tú`,
        },
      })
      creadas++
    }
    return creadas
  } catch (err) {
    console.error('[No gustó IA] tareas al asignar', err)
    return 0
  }
}

module.exports = { ETAPA, MARCA, tareasAlAsignar }
