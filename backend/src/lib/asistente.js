// Asistente del vendedor (chat con IA dentro del CRM). Piloto: solo Felix.
// El LLM (lib/llmChat) nunca toca la BD: pide herramientas y el CRM las ejecuta
// con los permisos del usuario. Las de LECTURA corren al tiro; las de ESCRITURA
// quedan como "propuesta" y solo se ejecutan cuando el usuario aprieta Confirmar
// (POST /api/asistente/confirmar). Así un malentendido de la IA no ensucia datos.

const crypto = require('crypto')
const prisma = require('./prisma')
const { filtroAcceso, puedeAccederLead } = require('./acceso')
const { desdeHoraChile } = require('./fechaChile')
const { claveDia } = require('./agendaReuniones')
const { PIPELINE } = require('./webinar')
const { chat } = require('./llmChat')
const { ufVigente } = require('./uf')
const { calcularDescuentoPromocion } = require('./promociones')

const TZ = 'America/Santiago'
const MAX_VUELTAS = 6
const DIA_MS = 86_400_000

// Quiénes lo tienen habilitado (ids de usuario). Piloto: Felix (8) y Juan (7) para probar.
const usuariosHabilitados = () =>
  String(process.env.ASISTENTE_USUARIOS || '8,7').split(',').map(s => Number(s.trim())).filter(Boolean)
const habilitado = (usuario) => !!usuario && (usuario.rol === 'GERENTE' || usuariosHabilitados().includes(usuario.id))

// Gerencia puede "ver como" un vendedor (solo lectura). Devuelve el usuario a simular o null.
const ROLES_SIMULABLES = ['VENDEDOR', 'JEFE_VENTAS', 'GERENTE']
async function usuarioParaSimular(observador, comoUsuarioId) {
  if (observador?.rol !== 'GERENTE' || !Number(comoUsuarioId) || Number(comoUsuarioId) === observador.id) return null
  const u = await prisma.usuario.findUnique({
    where: { id: Number(comoUsuarioId) },
    select: { id: true, nombre: true, apellido: true, rol: true, activo: true, campanasFiltro: true, edificiosFiltro: true, leadsIndividualesFiltro: true },
  })
  return u?.activo && ROLES_SIMULABLES.includes(u.rol) ? u : null
}
async function vendedoresSimulables() {
  return prisma.usuario.findMany({ where: { activo: true, rol: { in: ['VENDEDOR', 'JEFE_VENTAS'] } }, select: { id: true, nombre: true, apellido: true, rol: true }, orderBy: { nombre: 'asc' } })
}

// ─── Utilidades ──────────────────────────────────────────────────
const txtFecha = (d) => d
  ? new Date(d).toLocaleString('es-CL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : null
const nombreDe = (c) => `${c?.nombre || ''} ${c?.apellido || ''}`.trim() || 'Sin nombre'
const corto = (s, n = 220) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t }

function inicioDiaChile(d = new Date()) {
  const [y, m, dd] = claveDia(d).split('-').map(Number)
  return desdeHoraChile(y, m, dd, 0, 0)
}

// "AAAA-MM-DDTHH:MM" (hora Chile) → Date, o null
function parsearFechaChile(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/)
  if (!m) return null
  return desdeHoraChile(+m[1], +m[2], +m[3], m[4] ? +m[4] : 10, m[5] ? +m[5] : 0)
}

// ─── Herramientas de LECTURA ─────────────────────────────────────
// Datos crudos de "mi día" (fechas como Date). Los usan el asistente (miDia, en texto
// para el LLM) y la pantalla "Hoy" del celular (GET /api/actividades/mi-dia).
async function datosMiDia(usuario) {
  const ahora = new Date()
  const hoy0 = inicioDiaChile(ahora)
  const manana0 = new Date(hoy0.getTime() + DIA_MS)
  const hace30 = new Date(ahora.getTime() - 30 * DIA_MS)
  const contacto = { select: { nombre: true, apellido: true, telefono: true } }
  const incLead = { lead: { select: { id: true, etapa: true, contacto } } }
  const incVisita = { ...incLead, edificio: { select: { nombre: true, direccion: true, comuna: true } } }

  const [reunionesHoy, reunionesSinResultado, tareas, nuevos] = await Promise.all([
    prisma.visita.findMany({ where: { vendedorId: usuario.id, fechaHora: { gte: hoy0, lt: manana0 } }, include: incVisita, orderBy: { fechaHora: 'asc' } }),
    prisma.visita.findMany({ where: { vendedorId: usuario.id, resultado: null, fechaHora: { gte: hace30, lt: ahora } }, include: incVisita, orderBy: { fechaHora: 'desc' }, take: 15 }),
    prisma.actividad.findMany({ where: { usuarioId: usuario.id, resultado: null, fecha: { gte: hace30, lt: manana0 } }, include: incLead, orderBy: { fecha: 'asc' } }),
    // Leads asignados que todavía nadie contactó
    prisma.lead.findMany({ where: { vendedorId: usuario.id, etapa: { in: ['NUEVO', 'REACTIVADO'] } }, select: { id: true, etapa: true, campana: true, creadoEn: true, contacto }, orderBy: { creadoEn: 'desc' }, take: 20 }),
  ])
  // Solo tareas AGENDADAS (fecha posterior a su creación), igual que /actividades/pendientes
  const pendientes = tareas.filter(a => a.fecha.getTime() - a.creadoEn.getTime() > 5 * 60_000)

  // Leads calientes avisados en 7 días que nadie tocó después
  const avisos = await prisma.notificacion.findMany({
    where: { usuarioId: usuario.id, referenciaTipo: 'lead', creadoEn: { gte: new Date(ahora.getTime() - 7 * DIA_MS) },
      OR: [{ mensaje: { startsWith: '🔥' } }, { mensaje: { contains: 'volvió a dejar' } }, { mensaje: { startsWith: '📞 Llamar a' } }, { mensaje: { contains: 'pidió que lo llamen' } }] },
    orderBy: { creadoEn: 'desc' }, take: 40,
  })
  const calientes = []
  const vistos = new Set()
  for (const n of avisos) {
    if (vistos.has(n.referenciaId)) continue
    vistos.add(n.referenciaId)
    const tocado = await prisma.actividad.findFirst({
      where: { leadId: n.referenciaId, usuarioId: usuario.id, creadoEn: { gt: n.creadoEn }, OR: [{ resultado: { not: null } }, { tipo: { in: ['EMAIL', 'WHATSAPP'] } }] },
      select: { id: true },
    }) || await prisma.interaccion.findFirst({
      where: { leadId: n.referenciaId, usuarioId: usuario.id, fecha: { gt: n.creadoEn }, NOT: { descripcion: { startsWith: 'Cita' } } },
      select: { id: true },
    })
    if (!tocado) calientes.push({ leadId: n.referenciaId, aviso: n.mensaje, avisadoEn: n.creadoEn })
    if (calientes.length >= 10) break
  }
  const leadsCalientes = calientes.length
    ? await prisma.lead.findMany({ where: { id: { in: calientes.map(c => c.leadId) } }, select: { id: true, etapa: true, contacto } })
    : []
  const porId = new Map(leadsCalientes.map(l => [l.id, l]))

  return {
    ahora,
    reunionesHoy,
    reunionesSinResultado,
    tareas: pendientes,
    calientes: calientes.filter(c => porId.has(c.leadId)).map(c => ({ ...c, lead: porId.get(c.leadId) })),
    nuevos,
  }
}

async function miDia(usuario) {
  const d = await datosMiDia(usuario)
  const fila = (v) => ({ visita_id: v.id, lead_id: v.lead.id, cliente: nombreDe(v.lead.contacto), telefono: v.lead.contacto.telefono, cuando: txtFecha(v.fechaHora), tipo: v.tipo, resultado: v.resultado })
  return {
    ahora: txtFecha(d.ahora),
    reuniones_hoy: d.reunionesHoy.map(fila),
    reuniones_pasadas_sin_resultado: d.reunionesSinResultado.map(fila),
    tareas_pendientes: d.tareas.slice(0, 20).map(a => ({
      actividad_id: a.id, lead_id: a.lead.id, cliente: nombreDe(a.lead.contacto), telefono: a.lead.contacto.telefono,
      tipo: a.tipo, para: txtFecha(a.fecha), atrasada: a.fecha < d.ahora, que: corto(a.descripcion, 160),
    })),
    tareas_pendientes_total: d.tareas.length,
    leads_calientes_sin_tocar: d.calientes.map(c => ({ lead_id: c.leadId, aviso: corto(c.aviso, 140), avisado: txtFecha(c.avisadoEn) })),
  }
}

async function buscarLead(usuario, { texto }) {
  const t = String(texto || '').trim()
  if (t.length < 2) return { error: 'Escribe al menos 2 letras o dígitos.' }
  const digitos = t.replace(/\D/g, '')
  const palabras = t.split(/\s+/).filter(w => w.length > 1).slice(0, 3)
  const where = {
    ...filtroAcceso(usuario),
    contacto: digitos.length >= 6
      ? { telefono: { contains: digitos.slice(-8) } }
      : { AND: palabras.map(w => ({ OR: [{ nombre: { contains: w, mode: 'insensitive' } }, { apellido: { contains: w, mode: 'insensitive' } }] })) },
  }
  const leads = await prisma.lead.findMany({
    where, take: 8, orderBy: { actualizadoEn: 'desc' },
    include: { contacto: { select: { nombre: true, apellido: true, telefono: true } }, vendedor: { select: { nombre: true } } },
  })
  return { resultados: leads.map(l => ({ lead_id: l.id, cliente: nombreDe(l.contacto), telefono: l.contacto.telefono, etapa: l.etapa, vendedor: l.vendedor?.nombre || null, campana: l.campana })) }
}

async function verLead(usuario, { lead_id }) {
  const id = Number(lead_id)
  if (!id || !(await puedeAccederLead(usuario, id))) return { error: 'No encontré ese lead o no tienes acceso.' }
  const l = await prisma.lead.findUnique({
    where: { id },
    include: {
      contacto: { select: { nombre: true, apellido: true, telefono: true, email: true } },
      vendedor: { select: { nombre: true } },
      unidadInteres: { select: { numero: true, tipo: true, edificio: { select: { nombre: true } } } },
      visitas: { orderBy: { fechaHora: 'desc' }, take: 5 },
    },
  })
  const [acts, notas] = await Promise.all([
    prisma.actividad.findMany({ where: { leadId: id }, orderBy: { fecha: 'desc' }, take: 6, include: { usuario: { select: { nombre: true } } } }),
    prisma.interaccion.findMany({ where: { leadId: id }, orderBy: { fecha: 'desc' }, take: 6, include: { usuario: { select: { nombre: true } } } }),
  ])
  return {
    lead_id: id, cliente: nombreDe(l.contacto), telefono: l.contacto.telefono, email: l.contacto.email,
    etapa: l.etapa, vendedor: l.vendedor?.nombre || null, campana: l.campana, notas_del_lead: corto(l.notas, 300),
    unidad_de_interes: l.unidadInteres ? `${l.unidadInteres.tipo} ${l.unidadInteres.numero} · ${l.unidadInteres.edificio?.nombre || ''}` : null,
    reuniones: l.visitas.map(v => ({ visita_id: v.id, cuando: txtFecha(v.fechaHora), tipo: v.tipo, resultado: v.resultado, notas: corto(v.notas, 200) })),
    actividades_recientes: acts.map(a => ({ actividad_id: a.id, fecha: txtFecha(a.fecha), tipo: a.tipo, resultado: a.resultado, por: a.usuario?.nombre || 'Marcela/sistema', que: corto(a.descripcion.replace(/\[ElevenLabs[^\]]*\]?/g, ''), 650) })),
    notas_recientes: notas.map(n => ({ fecha: txtFecha(n.fecha), por: n.usuario?.nombre || 'sistema', que: corto(n.descripcion, 200) })),
  }
}

async function agenda(usuario, { dias = 7 }) {
  const n = Math.min(Math.max(Number(dias) || 7, 1), 21)
  const desde = inicioDiaChile()
  const hasta = new Date(desde.getTime() + n * DIA_MS)
  const inc = { lead: { select: { id: true, contacto: { select: { nombre: true, apellido: true } } } } }
  const [visitas, tareas] = await Promise.all([
    prisma.visita.findMany({ where: { vendedorId: usuario.id, fechaHora: { gte: desde, lt: hasta } }, include: inc, orderBy: { fechaHora: 'asc' } }),
    prisma.actividad.findMany({ where: { usuarioId: usuario.id, resultado: null, fecha: { gte: desde, lt: hasta } }, include: inc, orderBy: { fecha: 'asc' }, take: 40 }),
  ])
  return {
    reuniones: visitas.map(v => ({ visita_id: v.id, lead_id: v.lead.id, cliente: nombreDe(v.lead.contacto), cuando: txtFecha(v.fechaHora), tipo: v.tipo, resultado: v.resultado })),
    tareas: tareas.map(a => ({ actividad_id: a.id, lead_id: a.lead.id, cliente: nombreDe(a.lead.contacto), para: txtFecha(a.fecha), tipo: a.tipo, que: corto(a.descripcion, 120) })),
  }
}

// ─── Inventario: precios, disponibilidad y promociones ───────────
// Nunca se exponen precioCostoUF ni precioMinimoUF (margen interno).
const redUF = (n) => n == null ? null : Math.round(Number(n) * 100) / 100
const pesos = (uf, valorUF) => (uf == null || !valorUF) ? null : Math.round(Number(uf) * valorUF)

function promosVigentesWhere(ahora = new Date()) {
  return {
    activa: true,
    AND: [
      { OR: [{ fechaInicio: null }, { fechaInicio: { lte: ahora } }] },
      { OR: [{ fechaFin: null }, { fechaFin: { gte: ahora } }] },
    ],
  }
}

function edificioWhere({ comuna, edificio, region }) {
  return {
    activo: true,
    ...(region && { region: { contains: String(region), mode: 'insensitive' } }),
    ...(comuna && { comuna: { contains: String(comuna), mode: 'insensitive' } }),
    ...(edificio && { nombre: { contains: String(edificio), mode: 'insensitive' } }),
  }
}
const tipoValido = (t) => ['BODEGA', 'ESTACIONAMIENTO'].includes(String(t || '').toUpperCase()) ? String(t).toUpperCase() : null

async function consultarDisponibilidad(usuario, { tipo, comuna, edificio, region }) {
  const t = tipoValido(tipo)
  const grupos = await prisma.unidad.groupBy({
    by: ['edificioId', 'tipo', 'estado'],
    where: { ...(t && { tipo: t }), edificio: edificioWhere({ comuna, edificio, region }), estado: { in: ['DISPONIBLE', 'RESERVADO'] } },
    _count: { _all: true }, _min: { m2: true, precioUF: true }, _max: { m2: true, precioUF: true },
  })
  const edifs = await prisma.edificio.findMany({ where: { id: { in: [...new Set(grupos.map(g => g.edificioId))] } }, select: { id: true, nombre: true, comuna: true, region: true, direccion: true } })
  const valorUF = await ufVigente()
  const porEdif = {}
  for (const g of grupos) {
    const e = edifs.find(x => x.id === g.edificioId)
    if (!e) continue
    const k = `${e.id}-${g.tipo}`
    const fila = porEdif[k] ||= { edificio: e.nombre, comuna: e.comuna, region: e.region, direccion: e.direccion, tipo: g.tipo, disponibles: 0, reservadas: 0 }
    if (g.estado === 'RESERVADO') { fila.reservadas += g._count._all; continue }
    fila.disponibles += g._count._all
    fila.m2 = `${g._min.m2 ?? '?'}–${g._max.m2 ?? '?'}`
    fila.precio_uf = `${redUF(g._min.precioUF)}–${redUF(g._max.precioUF)}`
    fila.precio_pesos = `${pesos(g._min.precioUF, valorUF)?.toLocaleString('es-CL') ?? '?'}–${pesos(g._max.precioUF, valorUF)?.toLocaleString('es-CL') ?? '?'}`
  }
  const promos = await prisma.promocion.findMany({ where: promosVigentesWhere(), select: { id: true, nombre: true, categoria: true, tipo: true, descripcion: true, fechaFin: true, _count: { select: { unidades: true } } }, take: 15 })
  return {
    uf_hoy: valorUF,
    edificios: Object.values(porEdif).sort((a, b) => b.disponibles - a.disponibles),
    promociones_vigentes: promos.map(p => ({ promocion_id: p.id, nombre: p.nombre, categoria: p.categoria, tipo: p.tipo, descripcion: corto(p.descripcion, 160), hasta: p.fechaFin ? txtFecha(p.fechaFin) : 'sin fecha', unidades_con_promo: p._count.unidades })),
  }
}

async function filaUnidad(u, valorUF) {
  const promos = (u.promociones || []).map(x => x.promocion).filter(Boolean)
  let descuento = 0
  for (const p of promos) descuento += calcularDescuentoPromocion({ ...p, unidades: [{ unidadId: u.id }] }, [{ unidadId: u.id, precioListaUF: u.precioUF }], valorUF).descuento
  const lista = Number(u.precioUF)
  const promo = descuento > 0 ? lista - descuento : null
  return {
    unidad_id: u.id, edificio: u.edificio.nombre, comuna: u.edificio.comuna, region: u.edificio.region, numero: u.numero, piso: u.piso,
    tipo: u.tipo, subtipo: u.subtipo, m2: u.m2, techado: u.techado, acceso: u.acceso, estado: u.estado,
    precio_lista_uf: redUF(lista), precio_lista_pesos: pesos(lista, valorUF),
    ...(promo != null && { precio_promo_uf: redUF(promo), precio_promo_pesos: pesos(promo, valorUF) }),
    promociones: promos.map(p => p.nombre),
  }
}

const INCLUDE_UNIDAD = (ahora = new Date()) => ({
  edificio: { select: { nombre: true, comuna: true, region: true, direccion: true } },
  promociones: { where: { promocion: promosVigentesWhere(ahora) }, include: { promocion: true } },
})

async function buscarUnidades(usuario, { tipo, comuna, edificio, region, precio_max_uf, m2_min, estado, limite }) {
  const t = tipoValido(tipo)
  const est = ['DISPONIBLE', 'RESERVADO', 'VENDIDO', 'ARRENDADO'].includes(String(estado || '').toUpperCase()) ? String(estado).toUpperCase() : 'DISPONIBLE'
  const where = {
    estado: est, ...(t && { tipo: t }), edificio: edificioWhere({ comuna, edificio, region }),
    ...(Number(precio_max_uf) > 0 && { precioUF: { lte: Number(precio_max_uf) } }),
    ...(Number(m2_min) > 0 && { m2: { gte: Number(m2_min) } }),
  }
  const n = Math.min(Math.max(Number(limite) || 12, 1), 20)
  const [total, unidades, valorUF] = await Promise.all([
    prisma.unidad.count({ where }),
    prisma.unidad.findMany({ where, include: INCLUDE_UNIDAD(), orderBy: { precioUF: 'asc' }, take: n }),
    ufVigente(),
  ])
  return { uf_hoy: valorUF, total, mostrando: unidades.length, unidades: await Promise.all(unidades.map(u => filaUnidad(u, valorUF))) }
}

async function verUnidad(usuario, { unidad_id, edificio, numero }) {
  let u = null
  if (Number(unidad_id)) u = await prisma.unidad.findUnique({ where: { id: Number(unidad_id) }, include: INCLUDE_UNIDAD() })
  else if (edificio && numero) u = await prisma.unidad.findFirst({ where: { numero: String(numero), edificio: { nombre: { contains: String(edificio), mode: 'insensitive' } } }, include: INCLUDE_UNIDAD() })
  if (!u) return { error: 'No encontré esa unidad.' }
  const valorUF = await ufVigente()
  return { uf_hoy: valorUF, ...(await filaUnidad(u, valorUF)), direccion: u.edificio.direccion, notas: corto(u.notas, 300) }
}

// ─── Herramientas de ESCRITURA (se ejecutan solo al confirmar) ───
// Cada una tiene `preparar` (valida y arma el resumen que ve el usuario) y `ejecutar`.
const ESCRITURA = {
  registrar_llamada: {
    async preparar(usuario, a) {
      const id = Number(a.lead_id)
      if (!id || !(await puedeAccederLead(usuario, id))) return { error: 'No encontré ese lead o no tienes acceso.' }
      const l = await prisma.lead.findUnique({ where: { id }, include: { contacto: true } })
      const contesto = a.contesto === true || a.contesto === 'true'
      return { resumen: `Registrar llamada a ${nombreDe(l.contacto)}: ${contesto ? 'contestó' : 'no contestó'}${a.que_dijo ? ` — "${corto(a.que_dijo, 160)}"` : ''}${a.actividad_id ? ' y cerrar la tarea pendiente' : ''}` }
    },
    async ejecutar(usuario, a) {
      const contesto = a.contesto === true || a.contesto === 'true'
      await prisma.actividad.create({ data: {
        leadId: Number(a.lead_id), usuarioId: usuario.id, tipo: 'LLAMADA',
        resultado: contesto ? 'CONTESTO' : 'NO_CONTESTO',
        descripcion: corto(a.que_dijo, 1000) || (contesto ? 'Contestó' : 'No contestó'),
      } })
      if (a.actividad_id) await cerrarTarea(usuario, a.actividad_id, Number(a.lead_id))
      return 'Llamada registrada.'
    },
  },
  registrar_resultado_reunion: {
    async preparar(usuario, a) {
      const v = await prisma.visita.findUnique({ where: { id: Number(a.visita_id) }, include: { lead: { include: { contacto: true } } } })
      if (!v || !(await puedeAccederLead(usuario, v.leadId))) return { error: 'No encontré esa reunión.' }
      const asistio = a.asistio === true || a.asistio === 'true'
      return { resumen: `Reunión con ${nombreDe(v.lead.contacto)} del ${txtFecha(v.fechaHora)}: ${asistio ? 'asistió' : 'NO asistió'}${a.notas ? ` — "${corto(a.notas, 160)}"` : ''}` }
    },
    async ejecutar(usuario, a) {
      const asistio = a.asistio === true || a.asistio === 'true'
      const resultado = asistio ? 'ASISTIO' : 'NO_ASISTIO'
      const v = await prisma.visita.update({ where: { id: Number(a.visita_id) }, data: { resultado, ...(a.notas ? { notas: corto(a.notas, 1000) } : {}) } })
      // Solo si asistió, y sin retroceder un lead que ya va más adelante
      const lead = await prisma.lead.findUnique({ where: { id: v.leadId }, select: { etapa: true } })
      if (asistio && PIPELINE.indexOf(lead.etapa) < PIPELINE.indexOf('VISITA_REALIZADA')) {
        await prisma.lead.update({ where: { id: v.leadId }, data: { etapa: 'VISITA_REALIZADA' } })
      }
      await prisma.actividad.create({ data: {
        leadId: v.leadId, usuarioId: usuario.id, tipo: 'REUNION_COMERCIAL', resultado,
        descripcion: `Visita realizada. Resultado: ${resultado}. ${corto(a.notas, 1000)}`.trim(),
      } })
      return `Reunión marcada como ${asistio ? 'asistió' : 'no asistió'}.`
    },
  },
  crear_tarea: {
    async preparar(usuario, a) {
      const id = Number(a.lead_id)
      if (!id || !(await puedeAccederLead(usuario, id))) return { error: 'No encontré ese lead o no tienes acceso.' }
      const fecha = parsearFechaChile(a.fecha)
      if (!fecha) return { error: 'fecha debe venir como AAAA-MM-DDTHH:MM (hora de Chile).' }
      if (fecha < new Date(Date.now() - 60_000)) return { error: 'Esa fecha ya pasó.' }
      if (!['LLAMADA', 'WHATSAPP', 'EMAIL', 'REUNION_COMERCIAL', 'OTRO'].includes(a.tipo)) return { error: 'tipo inválido.' }
      const l = await prisma.lead.findUnique({ where: { id }, include: { contacto: true } })
      return { resumen: `Crear tarea (${a.tipo}) para ${txtFecha(fecha)} en ${nombreDe(l.contacto)}: "${corto(a.descripcion, 160)}"` }
    },
    async ejecutar(usuario, a) {
      await prisma.actividad.create({ data: {
        leadId: Number(a.lead_id), usuarioId: usuario.id, tipo: a.tipo, fecha: parsearFechaChile(a.fecha),
        descripcion: corto(a.descripcion, 1000) || 'Tarea',
      } })
      return 'Tarea creada; aparece en tu calendario.'
    },
  },
  agregar_nota: {
    async preparar(usuario, a) {
      const id = Number(a.lead_id)
      if (!id || !(await puedeAccederLead(usuario, id))) return { error: 'No encontré ese lead o no tienes acceso.' }
      if (!String(a.texto || '').trim()) return { error: 'La nota está vacía.' }
      const l = await prisma.lead.findUnique({ where: { id }, include: { contacto: true } })
      return { resumen: `Agregar nota en ${nombreDe(l.contacto)}: "${corto(a.texto, 200)}"` }
    },
    async ejecutar(usuario, a) {
      await prisma.interaccion.create({ data: { leadId: Number(a.lead_id), usuarioId: usuario.id, tipo: 'NOTA', descripcion: corto(a.texto, 2000) } })
      return 'Nota agregada.'
    },
  },
  completar_tarea: {
    async preparar(usuario, a) {
      const t = await prisma.actividad.findUnique({ where: { id: Number(a.actividad_id) }, include: { lead: { include: { contacto: true } } } })
      if (!t || t.usuarioId !== usuario.id) return { error: 'No encontré esa tarea entre las tuyas.' }
      return { resumen: `Marcar como hecha la tarea de ${nombreDe(t.lead.contacto)}: "${corto(t.descripcion, 120)}"` }
    },
    async ejecutar(usuario, a) {
      await cerrarTarea(usuario, a.actividad_id)
      return 'Tarea cerrada.'
    },
  },
}

async function cerrarTarea(usuario, actividadId, leadId = null) {
  const t = await prisma.actividad.findUnique({ where: { id: Number(actividadId) } })
  if (!t || t.usuarioId !== usuario.id || t.resultado) return
  if (leadId && t.leadId !== leadId) return
  await prisma.actividad.update({ where: { id: t.id }, data: { resultado: 'HECHO' } })
}

const LECTURA = {
  mi_dia: (u) => miDia(u),
  buscar_lead: (u, a) => buscarLead(u, a),
  ver_lead: (u, a) => verLead(u, a),
  agenda: (u, a) => agenda(u, a),
  consultar_disponibilidad: (u, a) => consultarDisponibilidad(u, a),
  buscar_unidades: (u, a) => buscarUnidades(u, a),
  ver_unidad: (u, a) => verUnidad(u, a),
}

// ─── Definición para el LLM ──────────────────────────────────────
const fn = (name, description, properties = {}, required = []) =>
  ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
const S = (description) => ({ type: 'string', description })
const N = (description) => ({ type: 'integer', description })
const B = (description) => ({ type: 'boolean', description })

const HERRAMIENTAS = [
  fn('mi_dia', 'Lo que el vendedor tiene que hacer hoy: reuniones de hoy, reuniones pasadas sin resultado, tareas pendientes (atrasadas y de hoy) y leads calientes que nadie ha tocado.'),
  fn('buscar_lead', 'Busca leads por nombre/apellido o teléfono.', { texto: S('Nombre, apellido o teléfono') }, ['texto']),
  fn('ver_lead', 'Ficha de un lead: datos, etapa, reuniones, actividades y notas recientes (incluye resúmenes de las conversaciones con Marcela).', { lead_id: N('ID del lead') }, ['lead_id']),
  fn('agenda', 'Reuniones y tareas de los próximos días.', { dias: N('Cuántos días mirar (1-21, default 7)') }),
  fn('consultar_disponibilidad', 'Stock por edificio y tipo: disponibles, reservadas, m2 y rango de precio (UF y pesos con la UF de hoy), más las promociones vigentes.',
    { tipo: { type: 'string', enum: ['BODEGA', 'ESTACIONAMIENTO'] }, comuna: S('Filtrar por comuna'), region: S('Filtrar por región (ej. Metropolitana, Biobío)'), edificio: S('Filtrar por nombre de edificio') }),
  fn('buscar_unidades', 'Lista unidades concretas (número, piso, m2, precio lista y precio con promo) ordenadas de la más barata a la más cara.',
    { tipo: { type: 'string', enum: ['BODEGA', 'ESTACIONAMIENTO'] }, comuna: S('Comuna'), region: S('Región'), edificio: S('Nombre del edificio'), precio_max_uf: { type: 'number', description: 'Precio máximo en UF' }, m2_min: { type: 'number', description: 'm2 mínimos' }, estado: { type: 'string', enum: ['DISPONIBLE', 'RESERVADO', 'VENDIDO', 'ARRENDADO'], description: 'Default DISPONIBLE' }, limite: N('Máximo de unidades (1-20)') }),
  fn('ver_unidad', 'Detalle de una unidad por su ID, o por edificio + número.', { unidad_id: N('ID de la unidad'), edificio: S('Nombre del edificio'), numero: S('Número de la unidad') }),
  fn('registrar_llamada', 'Registra una llamada que hizo el vendedor. Si cierra una tarea pendiente, manda su actividad_id.',
    { lead_id: N('ID del lead'), contesto: B('¿Contestó?'), que_dijo: S('Qué conversaron o qué pasó, en una o dos frases'), actividad_id: N('Tarea pendiente que esta llamada cumple (opcional)') }, ['lead_id', 'contesto']),
  fn('registrar_resultado_reunion', 'Marca si el cliente asistió a una reunión (visita_id viene de mi_dia, agenda o ver_lead).',
    { visita_id: N('ID de la reunión'), asistio: B('¿Asistió?'), notas: S('Qué pasó en la reunión') }, ['visita_id', 'asistio']),
  fn('crear_tarea', 'Crea una tarea futura en el calendario del vendedor (próximo paso con un cliente).',
    { lead_id: N('ID del lead'), tipo: { type: 'string', enum: ['LLAMADA', 'WHATSAPP', 'EMAIL', 'REUNION_COMERCIAL', 'OTRO'] }, fecha: S('AAAA-MM-DDTHH:MM hora de Chile'), descripcion: S('Qué hay que hacer') }, ['lead_id', 'tipo', 'fecha', 'descripcion']),
  fn('agregar_nota', 'Agrega una nota al historial del lead.', { lead_id: N('ID del lead'), texto: S('La nota') }, ['lead_id', 'texto']),
  fn('completar_tarea', 'Marca como hecha una tarea pendiente (actividad_id viene de mi_dia o agenda).', { actividad_id: N('ID de la tarea') }, ['actividad_id']),
]

function promptSistema(usuario, observador = null) {
  const ahora = new Date().toLocaleString('es-CL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const modoVista = observador ? `

MODO VISTA: quien te escribe NO es ${usuario.nombre}, es ${observador.nombre} (gerencia), mirando la cartera de ${usuario.nombre}. Responde sobre ${usuario.nombre} en tercera persona ("Felix tiene hoy…"). Es solo lectura: no puedes registrar nada; si te piden registrar algo, explica que en modo vista no se guarda y que lo haga ${usuario.nombre} o desde el CRM.` : ''
  return `Eres el asistente de ventas de ${usuario.nombre} en el CRM de BodeParking (empresa chilena que vende bodegas y estacionamientos como inversión).
Ahora en Chile es ${ahora}.

Tu trabajo: que ${usuario.nombre} sepa qué hacer y que no se le pierda ningún cliente. Ayúdalo a priorizar, a dejar registrado lo que hace y a responder rápido precios y disponibilidad.

Reglas:
- Responde en español de Chile (nada de voseo: "quieres", no "querés"), corto y directo. Tutea. Usa listas cortas cuando haya varios ítems.
- Usa SIEMPRE las herramientas para datos del CRM. Nunca inventes clientes, fechas, teléfonos ni resultados.
- Cuando nombres un cliente, escríbelo como enlace: [Nombre Apellido](/leads/ID).
- Al pedir "qué tengo hoy" o al saludar, usa mi_dia y prioriza así: 1) reuniones de hoy, 2) leads calientes sin tocar, 3) reuniones pasadas sin resultado, 4) tareas atrasadas. Muestra máximo 5 por grupo (di cuántos más hay) y cierra con 2 o 3 acciones concretas. Sin introducciones.
- Si cuenta algo que hizo ("llamé a X y…", "la reunión con Y no se hizo"), busca el lead si hace falta y usa la herramienta de registro que corresponde. Si menciona un próximo paso con fecha ("lo llamo mañana a las 11"), llama TAMBIÉN crear_tarea en el mismo turno.
- Las herramientas de registro NO guardan al tiro: el CRM le muestra un botón "Confirmar" por cada cambio. Nunca digas "guardado" ni "registrado": di "te lo dejé listo, confírmalo abajo".
- Al resumir conversaciones o actividades, di solo lo que está en los datos, en orden del más reciente al más antiguo. Si algo no está, dilo.
- Si un nombre calza con varios leads y solo uno está activo (los demás PERDIDO), usa el activo sin preguntar. Si hay varios activos, pregunta cuál antes de registrar.
- Precios y stock: SIEMPRE desde consultar_disponibilidad, buscar_unidades o ver_unidad, nunca de memoria. Da el precio en UF y en pesos (con la UF de hoy). Si la unidad tiene promoción vigente, da el precio de lista y el de promo.
- "Santiago" a secas suele significar la Región Metropolitana: si no hay en la comuna, muestra el resto de la región (agrupa por la región que viene en los datos, no la adivines).
- No conoces costos ni precios mínimos, y no inventas descuentos: los descuentos fuera de promoción los aprueba gerencia en el CRM.
- No asignas leads, no borras nada, no cambias precios ni descuentos: eso se hace en el CRM o lo decide gerencia.${modoVista}`
}

// ─── Propuestas pendientes de confirmación (en memoria, 30 min) ──
const propuestas = new Map()
function guardarPropuesta(usuarioId, herramienta, args, resumen) {
  const id = crypto.randomBytes(8).toString('hex')
  propuestas.set(id, { usuarioId, herramienta, args, resumen, expira: Date.now() + 30 * 60_000 })
  for (const [k, p] of propuestas) if (p.expira < Date.now()) propuestas.delete(k)
  return id
}

async function confirmar(usuario, id, aceptar = true) {
  const p = propuestas.get(id)
  if (!p || p.usuarioId !== usuario.id || p.expira < Date.now()) return { ok: false, error: 'La propuesta expiró. Pídeselo de nuevo al asistente.' }
  propuestas.delete(id)
  if (!aceptar) return { ok: true, mensaje: `Cancelado: ${p.resumen}` }
  const texto = await ESCRITURA[p.herramienta].ejecutar(usuario, p.args)
  return { ok: true, mensaje: `✅ ${texto}`, resumen: p.resumen }
}

/**
 * Una vuelta de conversación. `historial` = [{role:'user'|'assistant', content}] del front.
 * @returns {{ respuesta: string, propuestas: {id, resumen}[] }}
 */
async function conversar(usuario, historial, { observador = null } = {}) {
  const mensajes = [
    { role: 'system', content: promptSistema(usuario, observador) },
    ...(historial || []).slice(-14)
      .filter(m => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content.slice(0, 4000) })),
  ]
  const nuevas = []
  let tokens = 0
  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const { message, uso } = await chat({ messages: mensajes, tools: HERRAMIENTAS })
    tokens += uso?.total_tokens || 0
    const llamadas = message.tool_calls || []
    if (!llamadas.length) return { respuesta: (message.content || '').trim() || 'No te entendí, ¿me lo dices de otra forma?', propuestas: nuevas, tokens }
    mensajes.push({ role: 'assistant', content: message.content || '', tool_calls: llamadas })
    for (const tc of llamadas) {
      const nombre = tc.function?.name
      let args = {}
      try { args = JSON.parse(tc.function?.arguments || '{}') } catch { /* args vacíos */ }
      let resultado
      try {
        if (LECTURA[nombre]) resultado = await LECTURA[nombre](usuario, args)
        else if (ESCRITURA[nombre] && observador) {
          resultado = { error: `Modo vista (solo lectura): no se registra nada en nombre de ${usuario.nombre}.` }
        } else if (ESCRITURA[nombre]) {
          const prep = await ESCRITURA[nombre].preparar(usuario, args)
          if (prep.error) resultado = prep
          else {
            const id = guardarPropuesta(usuario.id, nombre, args, prep.resumen)
            nuevas.push({ id, resumen: prep.resumen })
            resultado = { pendiente_de_confirmacion: true, resumen: prep.resumen }
          }
        } else resultado = { error: `Herramienta desconocida: ${nombre}` }
      } catch (err) {
        console.error(`[Asistente] ${nombre}`, err)
        resultado = { error: 'Falló la consulta en el CRM.' }
      }
      mensajes.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(resultado).slice(0, 12000) })
    }
  }
  return { respuesta: 'Me enredé con esa consulta. ¿La puedes hacer más simple?', propuestas: nuevas, tokens }
}

module.exports = { datosMiDia, habilitado, usuarioParaSimular, vendedoresSimulables, conversar, confirmar, HERRAMIENTAS, parsearFechaChile, _propuestas: propuestas, guardarPropuesta }
