// Reclasifica las llamadas pasadas de Marcela en que el cliente CONTESTÓ y cortó
// sin hablar ("contestó y colgó sin hablar") como `corto_ia`, y mueve esos leads
// a la etapa NO_GUSTO_IA si siguen en el ciclo de Marcela (o quedaron PERDIDO
// automático por "no contesta") y nunca conversaron con ella.
//
// Por defecto solo muestra qué haría. Con --ejecutar escribe.
//   DATABASE_URL=... node scripts/marcela-backfill-no-gusto-ia.js [--ejecutar]

const prisma = require('../src/lib/prisma')

const EJECUTAR = process.argv.includes('--ejecutar')
const CICLO = ['NUEVO', 'REACTIVADO', 'NO_CONTESTA', 'CONTACTO_INICIAL', 'RECONTACTO_2', 'RECONTACTO_3']
const TEXTO_SILENCIO = 'contestó y colgó sin hablar'

async function main() {
  const silenciosas = await prisma.actividad.findMany({
    where: { tipo: 'LLAMADA', descripcion: { contains: TEXTO_SILENCIO } },
    select: { id: true, leadId: true, categoria: true },
  })
  const porLead = new Map()
  for (const a of silenciosas) porLead.set(a.leadId, [...(porLead.get(a.leadId) || []), a])

  let actividades = 0, leadsMovidos = 0
  for (const [leadId, acts] of porLead) {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, etapa: true, perdidaAutomatica: true, motivoPerdidaCat: true, contacto: { select: { nombre: true, apellido: true } } },
    })
    if (!lead) continue
    // ¿Conversó alguna vez con Marcela (llamada o chat con categoría distinta de sin respuesta)?
    const converso = await prisma.actividad.findFirst({
      where: { leadId, tipo: { in: ['LLAMADA', 'WHATSAPP'] }, resultado: 'CONTESTO', descripcion: { contains: '[ElevenLabs' }, NOT: { descripcion: { contains: TEXTO_SILENCIO } } },
      select: { id: true },
    })
    const perdidoAuto = lead.etapa === 'PERDIDO' && lead.perdidaAutomatica && lead.motivoPerdidaCat === 'NO_CONTESTA'
    const mover = !converso && (CICLO.includes(lead.etapa) || perdidoAuto)
    const nombre = `${lead.contacto?.nombre || ''} ${lead.contacto?.apellido || ''}`.trim()
    console.log(`${mover ? 'MOVER ' : 'dejar '} lead ${leadId} (${nombre}) · ${lead.etapa}${converso ? ' · ya conversó' : ''} · ${acts.length} llamada(s) cortada(s)`)

    if (!EJECUTAR) { actividades += acts.length; if (mover) leadsMovidos++; continue }
    await prisma.actividad.updateMany({
      where: { id: { in: acts.map(a => a.id) } },
      data: { categoria: 'corto_ia', categoriaFuente: 'reglas', resultado: 'CONTESTO' },
    })
    actividades += acts.length
    if (mover) {
      await prisma.lead.update({ where: { id: leadId }, data: { etapa: 'NO_GUSTO_IA' } })
      await prisma.interaccion.create({
        data: { leadId, tipo: 'NOTA', descripcion: `Etapa cambiada: ${lead.etapa} → NO_GUSTO_IA. Motivo: Marcela (IA) — contestó y le cortó a la IA (reclasificación de llamadas anteriores)` },
      })
      leadsMovidos++
    }
  }
  console.log(`\n${EJECUTAR ? 'Hecho' : 'Simulación'}: ${actividades} llamada(s) → corto_ia · ${leadsMovidos} lead(s) → NO_GUSTO_IA`)
  if (!EJECUTAR) console.log('Para aplicar: --ejecutar')
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
