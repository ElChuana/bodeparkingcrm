// Agente de voz "Lucía" (ElevenLabs ElevenAgents) ↔ CRM.
//   POST /api/public/voz/inicio         → webhook de inicio: nombre del cliente
//                                          para que Lucía salude por su nombre
//   POST /api/public/voz/rellamada      → "llámame el jueves": LLAMADA futura en el calendario del vendedor
//   POST /api/public/voz/post-llamada   → webhook post-llamada: deja el resumen
//                                          de CADA llamada en el lead (Actividad LLAMADA)
//   POST /api/public/voz/enviar-info    → "mándamelo por correo/WhatsApp": info de proyectos y precios
//   POST /api/public/voz/agendar        → agenda la reunión: identifica al cliente
//                                          por TELÉFONO y delega en /webhooks/webinar
// Los rangos de precio salen de GET /disponibilidad: no se duplican aquí.

const prisma = require('../lib/prisma')
const { notificarLead } = require('../lib/notifications')
const { VOZ_API_KEY_NOMBRE, VENDEDOR_FALLBACK_ID } = require('../config')
const {
  verificarFirmaElevenLabs, telefonosCandidatos, telefonosDelEvento, esWhatsApp, pareceTelefono, contextoPrevio,
  variablesInicio, datosRecolectados, textoActividad,
  etapaTrasLlamada, ETIQUETA_RESULTADO, necesitaSeguimiento, proximoSeguimiento,
} = require('../lib/voz')
const { splitNombre, parsearFechaHoraCita } = require('../lib/webinar')
const { webhookWebinar, calcularDisponibilidad } = require('./publicController')
const { filasInfo, resumenWhatsapp, correoInfo, normalizarCorreo } = require('../lib/infoCliente')
const { enviarEmail } = require('../lib/mailer')
const { enviarPlantillaInfo } = require('../lib/whatsapp')
const { vincularCampana } = require('../lib/campanas')
const { clasificarLlamada } = require('../lib/clasificarLlamada')
const { enviarPrimerContacto } = require('../lib/whatsapp')
const { motivoRechazo, diasDisponibles, horasOcupadas, asegurarFeriados } = require('../lib/agendaReuniones')

const CAMPANA_VOZ = 'Llamada IA Marcela'

const textoFechaChile = (d) =>
  `${d.toLocaleDateString('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long' })} a las ` +
  d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })

// Contacto (con su lead más reciente) para alguno de los teléfonos candidatos.
// Se compara por los últimos 9 dígitos, igual que la dedup del webinar.
async function buscarPorTelefonos(candidatos) {
  for (const c of candidatos) {
    const filas = await prisma.$queryRaw`
      SELECT c.id FROM contactos c
      LEFT JOIN leads l ON l."contactoId" = c.id
      WHERE regexp_replace(coalesce(c.telefono, ''), '[^0-9]', '', 'g') LIKE '%' || ${c.norm}
      GROUP BY c.id
      ORDER BY max(l."creadoEn") DESC NULLS LAST, c.id DESC
      LIMIT 1`
    if (!filas.length) continue
    const contacto = await prisma.contacto.findUnique({ where: { id: filas[0].id } })
    const lead = await prisma.lead.findFirst({
      where: { contactoId: contacto.id },
      orderBy: { creadoEn: 'desc' },
      include: { unidadInteres: { select: { tipo: true } } },
    })
    return { contacto, lead, rol: c.rol, telefono: c.crudo }
  }
  return null
}

// Solo la key de Lucía puede preguntar "¿de quién es este teléfono?":
// cualquier otra key de lectura podría usarlo para enumerar la base.
const soloKeyVoz = (req, res, next) => {
  if (req.apiKey?.nombre !== VOZ_API_KEY_NOMBRE) {
    return res.status(403).json({ error: 'Esta API Key no está habilitada para el agente de voz.' })
  }
  next()
}

// ─── POST /api/public/voz/inicio ──────────────────────────────────
// Body de ElevenLabs: { caller_id, called_number, agent_id, call_sid, conversation_id }
// Responde solo el primer nombre y el tipo de unidad de interés: nada más.
const inicio = async (req, res) => {
  try {
    const body = req.body || {}
    const encontrado = await buscarPorTelefonos(telefonosCandidatos(body))
    // En WhatsApp `called_number` es el ID de Meta, no un teléfono
    const canal = pareceTelefono(body.called_number) ? 'telefono' : 'whatsapp'
    // Última conversación con Marcela (7 días) para que siga desde ahí
    let contexto = ''
    if (encontrado?.lead) {
      const ult = await prisma.actividad.findFirst({
        where: { leadId: encontrado.lead.id, resultado: 'CONTESTO', descripcion: { contains: '[ElevenLabs ' }, fecha: { gte: new Date(Date.now() - 7 * 24 * 3600_000) } },
        orderBy: { fecha: 'desc' }, select: { descripcion: true },
      })
      contexto = contextoPrevio(ult?.descripcion)
    }
    res.json({
      type: 'conversation_initiation_client_data',
      dynamic_variables: variablesInicio({ ...(encontrado || {}), canal, contexto }),
    })
  } catch (err) {
    console.error('[Voz inicio]', err)
    // Si esto falla la llamada no parte: mejor saludar sin nombre que cortar
    res.json({ type: 'conversation_initiation_client_data', dynamic_variables: variablesInicio({}) })
  }
}

// ─── POST /api/public/voz/agendar ─────────────────────────────────
// Misma lógica que POST /webhooks/webinar (estado=agenda), pero el cliente se
// identifica por el teléfono de la llamada. Antes el agente mandaba el nombre
// "como lo entendió" ("Juan Valdez") y la dedup del webinar —teléfono + nombre
// parecido— no reconocía al contacto ("Juan"): creaba contacto y lead duplicados.
// Si el teléfono existe, se mandan el nombre y el correo tal como están en el CRM.
const agendar = async (req, res) => {
  const body = { ...(req.body || {}), estado: 'agenda' }
  let encontrado = null
  try {
    // telefono = system__called_number (cliente en llamadas salientes); telefono_entrante =
    // system__caller_id (cliente en llamadas entrantes y en WhatsApp)
    encontrado = await buscarPorTelefonos(telefonosCandidatos({ called_number: body.telefono, caller_id: body.telefono_entrante }))
    if (encontrado?.contacto) {
      const c = encontrado.contacto
      body.nombre = `${c.nombre || ''} ${c.apellido || ''}`.trim() || body.nombre
      body.telefono = c.telefono || body.telefono
      if (c.email) body.correo = c.email
    }
  } catch (err) {
    console.error('[Voz agendar] búsqueda por teléfono:', err)
  }
  // Cliente nuevo (no estaba en el CRM): usar el teléfono real, no el número propio ni el ID de WhatsApp
  const cand = telefonosCandidatos({ called_number: body.telefono, caller_id: body.telefono_entrante })
  if (!cand.some(c => String(body.telefono || '').replace(/\D/g, '').endsWith(c.norm))) body.telefono = cand[0]?.crudo || null
  delete body.telefono_entrante

  // Reglas de agenda (lib/agendaReuniones): cada reunión ocupa 1 h del vendedor,
  // 2 h de anticipación, sin feriados ni fines de semana. Si no se puede,
  // responde ok:false con los próximos días libres para que Marcela los ofrezca.
  const fechaHora = parsearFechaHoraCita(body)
  if (!fechaHora) return res.json({ ok: false, error: 'inicio debe venir como AAAA-MM-DDTHH:MM (hora de Chile).' })
  try {
    const ahora = new Date()
    await asegurarFeriados(ahora)
    const vendedorId = encontrado?.lead?.vendedorId || VENDEDOR_FALLBACK_ID
    const ocupados = await horasOcupadas(vendedorId, ahora, encontrado?.lead?.id)
    const rechazo = motivoRechazo(fechaHora, ahora, ocupados)
    if (rechazo) {
      return res.json({
        ok: false, motivo: rechazo.codigo, error: rechazo.mensaje,
        alternativas: diasDisponibles(ahora, ocupados, 3),
        instruccion: 'No quedó agendada. Explícale el motivo y ofrécele dos de las alternativas.',
      })
    }
  } catch (err) {
    console.error('[Voz agendar] reglas de agenda:', err)
  }
  req.body = body
  return webhookWebinar(req, res)
}

// ─── POST /api/public/voz/horarios ────────────────────────────────
// Días y horas libres que Marcela puede ofrecer (sin feriados ni fines de semana,
// sin chocar con reuniones del vendedor —1 h cada una—, hoy solo desde +2 h).
// Body: telefono / telefono_entrante (para saber el vendedor del lead).
const horarios = async (req, res) => {
  const body = req.body || {}
  try {
    const ahora = new Date()
    await asegurarFeriados(ahora)
    let encontrado = null
    try {
      encontrado = await buscarPorTelefonos(telefonosCandidatos({ called_number: body.telefono, caller_id: body.telefono_entrante }))
    } catch { /* sin lead → vendedor de respaldo */ }
    const vendedorId = encontrado?.lead?.vendedorId || VENDEDOR_FALLBACK_ID
    const ocupados = await horasOcupadas(vendedorId, ahora, encontrado?.lead?.id)
    res.json({
      ok: true,
      dias: diasDisponibles(ahora, ocupados, 5),
      reglas: 'Cada reunión dura 1 hora. De lunes a viernes, inicio en punto entre 10:00 y 18:00, nunca en feriados, con al menos 2 horas de anticipación. Ofrece solo horas de esta lista.',
    })
  } catch (err) {
    console.error('[Voz horarios]', err)
    res.status(500).json({ ok: false, error: 'No pude consultar la agenda.' })
  }
}

// ─── POST /api/public/voz/rellamada ───────────────────────────────
// El cliente pidió que lo llamen otro día ("llámame el jueves en la tarde").
// Queda como Actividad LLAMADA FUTURA del vendedor asignado (o Felix, el
// fallback, si el lead no tiene): aparece en su calendario. No asigna el lead.
// Body: telefono (variable de la llamada), inicio "AAAA-MM-DDTHH:MM" hora Chile, notas
const rellamada = async (req, res) => {
  const body = req.body || {}
  try {
    // telefono = system__called_number (cliente en llamadas salientes); telefono_entrante =
    // system__caller_id (cliente en llamadas entrantes y en WhatsApp)
    const encontrado = await buscarPorTelefonos(telefonosCandidatos({ called_number: body.telefono, caller_id: body.telefono_entrante }))
    if (!encontrado?.lead) return res.status(404).json({ ok: false, error: 'No encontré el lead de este teléfono.' })
    const fechaHora = parsearFechaHoraCita({ inicio: body.inicio })
    if (!fechaHora) return res.status(400).json({ ok: false, error: 'inicio debe venir como AAAA-MM-DDTHH:MM (hora de Chile).' })

    const { lead, contacto } = encontrado
    const responsable = lead.vendedorId || VENDEDOR_FALLBACK_ID
    const notas = String(body.notas || '').trim()
    const cuando = textoFechaChile(fechaHora)

    // Reenvío de la misma herramienta en la misma llamada → no duplicar
    const ya = await prisma.actividad.findFirst({
      where: { leadId: lead.id, tipo: 'LLAMADA', fecha: fechaHora, resultado: null, descripcion: { startsWith: '📞 Llamar de vuelta' } },
      select: { id: true },
    })
    if (!ya) {
      await prisma.actividad.create({
        data: {
          leadId: lead.id,
          usuarioId: responsable,
          tipo: 'LLAMADA',
          fecha: fechaHora,
          descripcion: `📞 Llamar de vuelta — lo pidió el cliente a Marcela (IA)${notas ? `: ${notas}` : ''}`,
        },
      })
      const nombre = `${contacto.nombre || ''} ${contacto.apellido || ''}`.trim()
      await prisma.notificacion.create({
        data: {
          usuarioId: responsable, tipo: 'ACTIVIDAD_EN_LEAD', referenciaId: lead.id, referenciaTipo: 'lead',
          mensaje: `📞 ${nombre} pidió que lo llamen el ${cuando} (agendado por Marcela)`,
        },
      })
    }
    res.json({ ok: true, leadId: lead.id, fechaHoraChile: cuando, mensaje: `Llamada de vuelta agendada para el ${cuando}.` })
  } catch (err) {
    console.error('[Voz rellamada]', err)
    res.status(500).json({ ok: false, error: 'Error interno al agendar la llamada de vuelta.' })
  }
}

// ─── POST /api/public/voz/enviar-info ─────────────────────────────
// Herramienta `enviar_informacion` de Marcela: el cliente pidió que le manden
// la info ("mándamelo por correo / por WhatsApp").
// Body: telefono, telefono_entrante, canal ('correo'|'whatsapp'), correo (opcional,
// el que dictó el cliente), interes ('bodega'|'estacionamiento'|'ambos').
// Correo: Resend, desde el correo del vendedor (o Felix) con Reply-To al buzón del
// lead → la respuesta del cliente cae en el CRM. WhatsApp: plantilla aprobada
// WHATSAPP_PLANTILLA_INFO (si no está configurada responde ok:false para que
// Marcela ofrezca el correo). Idempotente: no repite el mismo canal en 10 min.
const enviarInfo = async (req, res) => {
  const body = req.body || {}
  try {
    const encontrado = await buscarPorTelefonos(telefonosCandidatos({ called_number: body.telefono, caller_id: body.telefono_entrante }))
    if (!encontrado?.lead) return res.status(404).json({ ok: false, error: 'No encontré el lead de este teléfono.' })
    const { lead, contacto } = encontrado
    const canal = /whats|wsp|wasap/i.test(String(body.canal || '')) ? 'whatsapp' : 'correo'
    const marca = `[Marcela-info-${canal}]`

    const reciente = await prisma.actividad.findFirst({
      where: { leadId: lead.id, descripcion: { contains: marca }, creadoEn: { gte: new Date(Date.now() - 10 * 60_000) } },
      select: { id: true },
    })
    if (reciente) return res.json({ ok: true, yaEnviado: true, mensaje: `La información ya se envió por ${canal}.` })

    const interes = body.interes || lead.unidadInteres?.tipo || 'ambos'
    const filas = filasInfo(await calcularDisponibilidad({}), interes)
    const responsable = lead.vendedorId || VENDEDOR_FALLBACK_ID

    if (canal === 'correo') {
      const dictado = body.correo ? normalizarCorreo(body.correo) : null
      if (body.correo && !dictado) return res.status(400).json({ ok: false, error: 'El correo no parece válido. Pídele que lo repita letra por letra.' })
      const para = dictado || normalizarCorreo(contacto.email)
      if (!para) return res.status(400).json({ ok: false, error: 'No tengo correo de este cliente. Pídeselo.' })
      // Guardar el correo dictado si el contacto no tenía
      if (dictado && !contacto.email) await prisma.contacto.update({ where: { id: contacto.id }, data: { email: dictado } }).catch(() => {})

      const proxima = await prisma.visita.findFirst({
        where: { leadId: lead.id, fechaHora: { gt: new Date() } }, orderBy: { fechaHora: 'asc' }, select: { fechaHora: true },
      })
      const { asunto, html, texto } = correoInfo({ nombre: contacto.nombre, filas, reunion: proxima ? textoFechaChile(proxima.fechaHora) : null })
      const remitente = await prisma.usuario.findUnique({ where: { id: responsable }, select: { smtpEmail: true } })
        || await prisma.usuario.findUnique({ where: { id: VENDEDOR_FALLBACK_ID }, select: { smtpEmail: true } })
      const de = remitente?.smtpEmail ? `BodeParking <${remitente.smtpEmail}>` : undefined
      const replyTo = process.env.INBOUND_DOMAIN ? `lead-${lead.id}@${process.env.INBOUND_DOMAIN}` : undefined
      const r = await enviarEmail({ para, asunto, html, texto, smtpEmail: de, replyTo })
      await prisma.emailConversacion.create({
        data: { leadId: lead.id, messageId: r?.id || null, direction: 'ENVIADO', asunto, cuerpo: html, de: de || 'BodeParking', para, cc: [], bcc: [], leido: true },
      }).catch(e => console.error('[Voz enviar-info] emailConversacion', e.message))
      await prisma.actividad.create({
        data: { leadId: lead.id, tipo: 'EMAIL', descripcion: `📧 Marcela (IA) envió la información de proyectos y precios a ${para} (lo pidió el cliente) ${marca}` },
      })
      return res.json({ ok: true, canal, destino: para, mensaje: `Información enviada al correo ${para}.` })
    }

    // WhatsApp
    const r = await enviarPlantillaInfo({ contacto, lead, resumen: resumenWhatsapp(filas) })
    if (!r.ok) return res.json({ ok: false, canal, error: r.error })
    await prisma.actividad.create({
      data: { leadId: lead.id, tipo: 'WHATSAPP', descripcion: `💬 Marcela (IA) envió por WhatsApp la información de proyectos y precios al +${r.destino} (lo pidió el cliente) ${marca}` },
    })
    res.json({ ok: true, canal, mensaje: 'Información enviada por WhatsApp.' })
  } catch (err) {
    console.error('[Voz enviar-info]', err)
    res.status(500).json({ ok: false, error: 'No se pudo enviar la información.' })
  }
}

// LLAMADA futura en el calendario del vendedor asignado (o Felix). Idempotente por conversación.
async function crearSeguimientoVendedor({ lead, contacto }, clasif, convId) {
  const marca = `[seguimiento ${convId || 's/id'}]`
  // Una sola tarea pendiente por lead: si ya hay una "Llamar al cliente" futura, no se duplica
  const ya = await prisma.actividad.findFirst({
    where: { leadId: lead.id, OR: [
      { descripcion: { contains: marca } },
      { descripcion: { startsWith: '📞 Llamar al cliente' }, fecha: { gte: new Date() } },
    ] },
    select: { id: true },
  })
  if (ya) return
  const responsable = lead.vendedorId || VENDEDOR_FALLBACK_ID
  const fecha = proximoSeguimiento()
  const porque = clasif.categoria === 'rellamar' ? 'pidió que lo llamen (sin fecha)' : 'mostró interés'
  await prisma.actividad.create({
    data: {
      leadId: lead.id, usuarioId: responsable, tipo: 'LLAMADA', fecha,
      descripcion: `📞 Llamar al cliente — habló con Marcela (IA) y ${porque}${clasif.motivo ? `: ${clasif.motivo}` : ''}. ${marca}`,
    },
  })
  const nombre = `${contacto.nombre || ''} ${contacto.apellido || ''}`.trim()
  await prisma.notificacion.create({
    data: {
      usuarioId: responsable, tipo: 'ACTIVIDAD_EN_LEAD', referenciaId: lead.id, referenciaTipo: 'lead',
      mensaje: `📞 Llamar a ${nombre}: habló con Marcela y ${porque} (${textoFechaChile(fecha)})`,
    },
  })
}

// Mismo formato de nota que el cambio de etapa manual ("Etapa cambiada: X → Y")
async function moverEtapaPorLlamada(lead, mov, motivoTxt) {
  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      etapa: mov.etapa,
      ...(mov.etapa === 'PERDIDO' && {
        etapaAntesDePerdido: lead.etapa,
        motivoPerdidaCat: mov.motivoPerdidaCat,
        motivoPerdida: mov.motivoPerdidaCat,
        motivoPerdidaNota: mov.nota || `Llamada de Marcela (IA): ${motivoTxt}`,
        perdidaAutomatica: true,
        perdidaAutomaticaEn: new Date(),
      }),
    },
  })
  await prisma.interaccion.create({
    data: {
      leadId: lead.id, tipo: 'NOTA',
      descripcion: `Etapa cambiada: ${lead.etapa} → ${mov.etapa}. Motivo: Marcela (IA) — ${motivoTxt}`,
    },
  })
}

// ─── POST /api/public/voz/post-llamada ────────────────────────────
const postLlamada = async (req, res) => {
  const firma = verificarFirmaElevenLabs({
    secreto: process.env.ELEVENLABS_WEBHOOK_SECRET,
    header: req.headers['elevenlabs-signature'],
    cuerpo: req.rawBody,
  })
  if (!firma.ok) {
    console.warn('[Voz post-llamada] firma rechazada:', firma.motivo)
    return res.status(401).json({ error: `Firma inválida (${firma.motivo}).` })
  }

  const evento = req.body || {}
  if (!['post_call_transcription', 'call_initiation_failure'].includes(evento.type)) {
    return res.json({ ok: true, ignorado: evento.type || 'sin tipo' })
  }
  const convId = evento.data?.conversation_id

  try {
    // Idempotencia: ElevenLabs reenvía el mismo payload en los reintentos
    if (convId) {
      const ya = await prisma.actividad.findFirst({
        where: { tipo: { in: ['LLAMADA', 'WHATSAPP'] }, descripcion: { contains: `[ElevenLabs ${convId}]` } },
        select: { id: true, leadId: true },
      })
      if (ya) return res.json({ ok: true, duplicado: true, leadId: ya.leadId })
    }

    let encontrado = await buscarPorTelefonos(telefonosDelEvento(evento))
    let leadNuevo = false

    // Llamada contestada de un número que no está en el CRM (entrante) → lead nuevo
    if (!encontrado?.lead && evento.type === 'post_call_transcription') {
      const datos = datosRecolectados(evento)
      const tel = telefonosDelEvento(evento).find(c => c.rol === 'entrante') || telefonosDelEvento(evento)[0]
      if (!tel) return res.json({ ok: true, sinLead: true, motivo: 'sin teléfono en el evento' })
      const { nombre, apellido } = splitNombre(datos.nombre || '')
      const contacto = encontrado?.contacto || await prisma.contacto.create({
        data: { nombre: nombre || 'Sin nombre', apellido: apellido || '(llamada IA)', telefono: tel.crudo, origen: 'OTRO' },
      })
      const lead = await prisma.lead.create({
        data: { contactoId: contacto.id, etapa: 'NUEVO', campana: CAMPANA_VOZ, campanaId: await vincularCampana(CAMPANA_VOZ) },
      })
      encontrado = { contacto, lead }
      leadNuevo = true
    }

    if (!encontrado?.lead) {
      return res.json({ ok: true, sinLead: true })
    }

    // Categoría de la llamada: la decide el CRM (reglas + Groq), no ElevenLabs
    const clasif = await clasificarLlamada(evento)
    const texto = textoActividad(evento, clasif)
    const descripcion = texto.descripcion
    // Si el CRM la clasificó "no contesta" (dijo "aló" y nada más), cuenta como no contestó
    const resultado = clasif.categoria === 'sin_respuesta' ? 'NO_CONTESTO' : texto.resultado
    const inicioSeg = Number(evento.data?.metadata?.start_time_unix_secs)
    await prisma.actividad.create({
      data: {
        leadId: encontrado.lead.id,
        tipo: texto.tipo || 'LLAMADA', // WHATSAPP si fue chat
        descripcion,
        resultado,
        categoria: clasif.categoria || null, // estructurado (la descripción sigue llevando "Categoría: …" para la gente)
        categoriaFuente: clasif.fuente || null, // reglas | ia | respaldo — CAPI solo confía en reglas/ia
        fecha: Number.isFinite(inicioSeg) && inicioSeg > 0 ? new Date(inicioSeg * 1000) : new Date(),
      },
    })

    // Mover el lead en el Kanban según cómo terminó la llamada
    const resLlamada = clasif.categoria
    const leadActual = await prisma.lead.findUnique({ where: { id: encontrado.lead.id }, select: { id: true, etapa: true } })
    // N° de intento = llamadas de Marcela (automáticas o con el botón) de los últimos 5 días
    const intento = await prisma.interaccion.count({
      where: { leadId: leadActual.id, fecha: { gte: new Date(Date.now() - 5 * 24 * 3600_000) },
        OR: [{ descripcion: { contains: '[Marcela-auto]' } }, { descripcion: { contains: '[Marcela-manual]' } }] },
    })
    const mov = etapaTrasLlamada(leadActual.etapa, resLlamada, intento || 1)
    if (mov && mov.etapa !== leadActual.etapa) {
      await moverEtapaPorLlamada(leadActual, mov, resLlamada === 'sin_respuesta'
        ? `${ETIQUETA_RESULTADO[resLlamada]} (intento ${Math.min(intento || 1, 3)}/3)` : ETIQUETA_RESULTADO[resLlamada])
    }

    // Llamada 1 sin respuesta → WhatsApp de primer contacto (una vez por entrada).
    // Si responde, las llamadas 2 y 3 se cancelan solas (ver reintentarNoContesta).
    if (resLlamada === 'sin_respuesta' && (intento || 1) === 1 && !esWhatsApp(evento)) {
      enviarPrimerContacto(encontrado.lead.id, 'no contestó la llamada 1')
        .then(r => console.log('[WhatsApp tras llamada 1]', encontrado.lead.id, r))
    }

    // Tarea para el vendedor (o Felix): llamar al cliente que mostró interés
    const rellamadaAgendada = clasif.fuente === 'reglas' && resLlamada === 'rellamar'
    if (necesitaSeguimiento(resLlamada, rellamadaAgendada)) {
      await crearSeguimientoVendedor(encontrado, clasif, convId)
    }

    const nombreLead = `${encontrado.contacto.nombre || ''} ${encontrado.contacto.apellido || ''}`.trim()
    if (leadNuevo) {
      await notificarLead({ leadId: encontrado.lead.id, tipo: 'LEAD_NUEVO', mensaje: `📞 Nuevo lead por llamada a Marcela: ${nombreLead}` })
    } else if (resLlamada === 'corto_ia') {
      // Sin notificación (16-dic-2026, pedido de Juan): de Marcela gerencia y el
      // jefe de ventas solo reciben agendamientos. Estos leads quedan visibles en
      // la columna "No gustó IA" del Kanban.
    } else if (resultado === 'CONTESTO') {
      await notificarLead({
        leadId: encontrado.lead.id, tipo: 'ACTIVIDAD_EN_LEAD', soloAVendedor: true,
        mensaje: `🤖 Marcela habló con ${nombreLead} — revisa el resumen en el lead`,
      })
    }

    res.json({ ok: true, leadId: encontrado.lead.id, leadNuevo, resultado })
  } catch (err) {
    console.error('[Voz post-llamada]', err)
    // 500 → ElevenLabs reintenta (si los reintentos están activos)
    res.status(500).json({ error: 'Error interno al registrar la llamada.' })
  }
}

module.exports = { inicio, agendar, horarios, rellamada, enviarInfo, postLlamada, soloKeyVoz, moverEtapaPorLlamada, crearSeguimientoVendedor }
