// Job RRSS → Meta Conversions API. Detecta los leads que avanzaron en el CRM en los últimos 7 días y le avisa a Meta
// (Interesado / Cotizó / Visitó / Compró). Solo LEE leads, interacciones, actividades, cotizaciones, visitas y ventas;
// escribe únicamente en rrss_capi_log. Nunca modifica leads ni contactos.
const prisma = require('../lib/prisma')
const { Prisma } = require('@prisma/client')
const capi = require('../lib/metaCapi')


// Hechos del CRM que generan evento, por lead, con la fecha en que ocurrieron por primera vez.
// - Interesado: primera vez que (a) la etapa llegó a INTERESADO / COTIZACION_ENVIADA / una posterior (nota
//   "Etapa cambiada: X → Y" del historial), o (b) una llamada de Marcela contestada quedó interesado / reunion_agendada
//   (campo actividades.categoria con fuente reglas|ia, nunca 'respaldo'; llamadas viejas: texto "Categoría: 👍 Interesado"), o (c) hubo cotización, visita realizada o venta (si saltó etapas igual se manda).
// - Cotizó: registro de cotización o etapa COTIZACION_ENVIADA (lo primero).
// - Visitó: visita presencial con resultado ASISTIO o etapa VISITA_REALIZADA (lo primero).
// - Compró: venta no anulada (fecha de reserva).
// Devuelve [{ leadId, evento, fecha, metaLeadId, email, telefono, valorCLP }] con fecha dentro de [desde, ahora].
async function candidatosCapi({ desde, leadId = null } = {}) {
  const ahora = new Date()
  const desdeF = desde || new Date(ahora.getTime() - capi.VENTANA_DIAS * 86400000)
  const interes = Prisma.join(capi.ETAPAS_INTERES)
  // Llamadas de Marcela que cuentan como interés (misma regla que capi.esLlamadaInteres): campo estructurado si existe,
  // regex sobre la descripción para las llamadas anteriores a dic-2026. 'respaldo' (Groq falló) nunca cuenta.
  const catInteres = Prisma.join(capi.CATEGORIAS_LLAMADA_INTERES)
  const reCategoria = `Categoría: \\S+ (${capi.ETIQUETAS_LLAMADA_INTERES.join('|')})\\M`
  const filtroLead = leadId ? Prisma.sql`AND l.id = ${Number(leadId)}` : Prisma.empty
  // Cotizó = cotización enviada (≠ BORRADOR) o correo "Cotización…" mandado desde el CRM (capi.esEmailCotizacion). La etapa COTIZACION_ENVIADA cuenta aparte.
  const estadosCot = Prisma.join(capi.ESTADOS_COTIZACION_ENVIADA)
  const filas = await prisma.$queryRaw`
    WITH etapas AS (
      SELECT "leadId", fecha, (regexp_match(descripcion, '^Etapa cambiada:\\s*[A-Z_0-9]+\\s*→\\s*([A-Z_0-9]+)'))[1] AS etapa
      FROM interacciones WHERE descripcion LIKE 'Etapa cambiada:%'
    ),
    cot AS (
      SELECT "leadId", MIN(fecha) AS fecha FROM (
        SELECT "leadId", "creadoEn" AS fecha FROM cotizaciones WHERE estado::text IN (${estadosCot})
        UNION ALL SELECT "leadId", fecha FROM actividades WHERE tipo = 'EMAIL' AND descripcion ~* ${capi.RE_EMAIL_COTIZACION_SQL}
      ) q GROUP BY "leadId"
    ),
    vis AS (SELECT "leadId", MIN("fechaHora") AS fecha FROM visitas WHERE tipo = 'presencial' AND resultado = 'ASISTIO' GROUP BY "leadId"),
    ven AS (
      SELECT "leadId", MIN(COALESCE("fechaReserva", "creadoEn")) AS fecha, SUM("precioFinalUF") AS uf
      FROM ventas WHERE estado <> 'ANULADO' GROUP BY "leadId"
    ),
    llamada_interes AS (
      SELECT "leadId", MIN(fecha) AS fecha FROM actividades
      WHERE tipo = 'LLAMADA' AND resultado = 'CONTESTO' AND (
        (categoria IS NOT NULL AND categoria IN (${catInteres}) AND COALESCE("categoriaFuente", '') <> 'respaldo')
        OR (categoria IS NULL AND descripcion ~ ${reCategoria}))
      GROUP BY "leadId"
    ),
    hechos AS (
      SELECT 'Interesado' AS evento, "leadId", MIN(fecha) AS fecha FROM (
        SELECT "leadId", fecha FROM etapas WHERE etapa IN (${interes})
        UNION ALL SELECT "leadId", fecha FROM llamada_interes
        UNION ALL SELECT "leadId", fecha FROM cot
        UNION ALL SELECT "leadId", fecha FROM vis
        UNION ALL SELECT "leadId", fecha FROM ven
      ) i GROUP BY "leadId"
      UNION ALL
      SELECT 'Cotizó', "leadId", MIN(fecha) FROM (
        SELECT "leadId", fecha FROM cot
        UNION ALL SELECT "leadId", fecha FROM etapas WHERE etapa = 'COTIZACION_ENVIADA'
      ) c GROUP BY "leadId"
      UNION ALL
      SELECT 'Visitó', "leadId", MIN(fecha) FROM (
        SELECT "leadId", fecha FROM vis
        UNION ALL SELECT "leadId", fecha FROM etapas WHERE etapa = 'VISITA_REALIZADA'
      ) v GROUP BY "leadId"
      UNION ALL
      SELECT 'Compró', "leadId", fecha FROM ven
    )
    SELECT h.evento, h."leadId", h.fecha,
      COALESCE(ml."metaLeadId", l."metaLeadId") AS "metaLeadId",
      c.email, c.telefono,
      CASE WHEN h.evento = 'Compró' THEN ROUND(ven.uf * uf."valorPesos") ELSE NULL END::float AS "valorCLP"
    FROM hechos h
    JOIN leads l ON l.id = h."leadId"
    JOIN contactos c ON c.id = l."contactoId"
    LEFT JOIN LATERAL (SELECT "metaLeadId" FROM rrss_meta_leads WHERE "leadId" = l.id ORDER BY "creadoMeta" DESC LIMIT 1) ml ON true
    LEFT JOIN ven ON ven."leadId" = h."leadId"
    LEFT JOIN LATERAL (SELECT "valorPesos" FROM uf_diaria WHERE fecha <= h.fecha ORDER BY fecha DESC LIMIT 1) uf ON true
    WHERE h.fecha >= ${desdeF} AND h.fecha <= ${new Date(ahora.getTime() + 5 * 60000)} ${filtroLead}
    ORDER BY h.fecha ASC`
  return filas.map(f => ({
    leadId: f.leadId, evento: f.evento, fecha: f.fecha, metaLeadId: f.metaLeadId || null,
    email: f.email, telefono: f.telefono, valorCLP: f.valorCLP != null ? Number(f.valorCLP) : null,
  }))
}

// Candidatos que todavía no se aceptaron (ok=true) en el modo correspondiente (real o test).
async function pendientesCapi({ test = false, leadId = null } = {}) {
  const cands = await candidatosCapi({ leadId })
  if (!cands.length) return { pendientes: [], omitidos: 0 }
  const ids = cands.map(c => capi.eventId(c.leadId, c.evento))
  const hechos = await prisma.rrssCapiLog.findMany({ where: { eventId: { in: ids }, test, ok: true }, select: { eventId: true } })
  const ya = new Set(hechos.map(h => h.eventId))
  const { sinMetaId } = capi.configCapi()
  let omitidos = 0
  const pendientes = cands.filter(c => {
    if (ya.has(capi.eventId(c.leadId, c.evento))) return false
    if (!c.metaLeadId && sinMetaId !== 'hash') { omitidos++; return false }
    return true
  })
  return { pendientes, omitidos }
}

async function registrar(cand, { ok, test, respuesta, error }) {
  const eventId = capi.eventId(cand.leadId, cand.evento)
  const data = { evento: cand.evento, leadId: cand.leadId, metaLeadId: cand.metaLeadId, eventTime: cand.fecha, enviadoEn: new Date(),
    ok, respuesta: respuesta ?? Prisma.JsonNull, error: error || null, valorCLP: cand.valorCLP != null ? Math.round(cand.valorCLP) : null }
  await prisma.rrssCapiLog.upsert({
    where: { eventId_test: { eventId, test } },
    create: { eventId, test, ...data },
    update: { ...data, intentos: { increment: 1 } },
  })
}

// Envía un lote; si Meta lo rechaza y había más de un evento, reintenta uno por uno para aislar el malo.
async function enviarLote(cands, { testEventCode, test }) {
  const eventos = cands.map(c => capi.armarEvento(c))
  try {
    const r = await capi.enviarEventos(eventos, { testEventCode })
    for (const c of cands) await registrar(c, { ok: true, test, respuesta: r.respuesta })
    return { aceptados: cands.length, rechazados: 0 }
  } catch (err) {
    if (cands.length > 1) {
      let aceptados = 0, rechazados = 0
      for (const c of cands) { const r = await enviarLote([c], { testEventCode, test }); aceptados += r.aceptados; rechazados += r.rechazados }
      return { aceptados, rechazados }
    }
    await registrar(cands[0], { ok: false, test, respuesta: err.respuesta, error: err.message })
    return { aceptados: 0, rechazados: 1 }
  }
}

// Corrida completa. testEventCode → los eventos van a "Eventos de prueba" de Events Manager y se registran con test=true.
// dryRun → solo cuenta y devuelve qué mandaría, sin tocar Meta ni la bitácora.
async function rrssCapiEnviar({ testEventCode = null, dryRun = false, leadId = null } = {}) {
  if (!capi.capiDisponible()) {
    console.log('[rrss] META_CAPI_TOKEN no configurado — se omite la Conversions API')
    return null
  }
  const test = !!testEventCode
  const { pendientes, omitidos } = await pendientesCapi({ test, leadId })
  const sinUsuario = pendientes.filter(c => !capi.armarEvento(c))
  const enviables = pendientes.filter(c => capi.armarEvento(c))
  const porEvento = {}
  for (const c of enviables) porEvento[c.evento] = (porEvento[c.evento] || 0) + 1
  const resumen = { test, dryRun, candidatos: pendientes.length + omitidos, omitidosSinMetaId: omitidos, sinDatosDeUsuario: sinUsuario.length, porEvento, aceptados: 0, rechazados: 0 }
  if (dryRun) return { ...resumen, eventos: enviables.map(c => ({ leadId: c.leadId, evento: c.evento, fecha: c.fecha, conMetaId: !!c.metaLeadId, valorCLP: c.valorCLP })) }
  for (let i = 0; i < enviables.length; i += capi.LOTE) {
    const r = await enviarLote(enviables.slice(i, i + capi.LOTE), { testEventCode, test })
    resumen.aceptados += r.aceptados; resumen.rechazados += r.rechazados
  }
  if (enviables.length) console.log('[rrss] CAPI', JSON.stringify(resumen))
  return resumen
}

// Estado para la pantalla Configuración: último envío real, aceptados/rechazados de la semana, pendientes y bitácora.
async function estadoCapi() {
  const { datasetId, sinMetaId } = capi.configCapi()
  const hace7 = new Date(Date.now() - 7 * 86400000)
  const [ultimo, aceptados7d, rechazados7d, porEvento, ultimos, pend] = await Promise.all([
    prisma.rrssCapiLog.findFirst({ where: { test: false }, orderBy: { enviadoEn: 'desc' }, select: { enviadoEn: true, ok: true } }),
    prisma.rrssCapiLog.count({ where: { test: false, ok: true, enviadoEn: { gte: hace7 } } }),
    prisma.rrssCapiLog.count({ where: { test: false, ok: false, enviadoEn: { gte: hace7 } } }),
    prisma.rrssCapiLog.groupBy({ by: ['evento'], where: { test: false, ok: true }, _count: { _all: true } }),
    prisma.rrssCapiLog.findMany({ orderBy: { enviadoEn: 'desc' }, take: 30,
      include: { lead: { select: { id: true, contacto: { select: { nombre: true, apellido: true } } } } } }),
    capi.capiDisponible() ? pendientesCapi({ test: false }) : Promise.resolve({ pendientes: [], omitidos: 0 }),
  ])
  return {
    configurada: capi.capiDisponible(), datasetId, modoSinMetaId: sinMetaId,
    ultimoEnvio: ultimo?.enviadoEn || null, ultimoOk: ultimo?.ok ?? null, aceptados7d, rechazados7d,
    totalPorEvento: Object.fromEntries(capi.ORDEN_EVENTOS.map(e => [e, porEvento.find(p => p.evento === e)?._count._all || 0])),
    pendientes: pend.pendientes.length, omitidosSinMetaId: pend.omitidos,
    ultimos: ultimos.map(u => ({ id: u.id, evento: u.evento, leadId: u.leadId, nombre: u.lead ? `${u.lead.contacto.nombre} ${u.lead.contacto.apellido}`.trim() : null,
      conMetaId: !!u.metaLeadId, eventTime: u.eventTime, enviadoEn: u.enviadoEn, ok: u.ok, test: u.test, intentos: u.intentos, valorCLP: u.valorCLP, error: u.error })),
  }
}

module.exports = { rrssCapiEnviar, candidatosCapi, pendientesCapi, estadoCapi }
