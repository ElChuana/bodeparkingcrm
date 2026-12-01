// WhatsApp de Marcela (ElevenLabs + número de Zadarma +56 2 3385 7509).
//
// Plantilla de primer contacto (aprobada por Meta como Utilidad):
//   "Hola {{1}} 👋 Soy Marcela, asesora de BodeParking. Recibimos tu consulta
//    sobre bodegas y estacionamientos. ¿En qué te puedo ayudar?"
//
// Cuándo se envía (UNA vez por entrada del lead, marca [Marcela-wa]):
//   - lead nuevo/reactivado que entra FUERA del horario de llamadas → al instante
//   - después de la llamada 1 sin respuesta → al terminar esa llamada
// Si el cliente responde, Marcela sigue por chat y el resumen llega por el
// webhook post-llamada como actividad WHATSAPP (eso cancela las llamadas 2 y 3).
//
// Se activa con VOZ_WHATSAPP=on y necesita ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID,
// ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID. Plantilla: WHATSAPP_PLANTILLA (default
// primer_llamada) en WHATSAPP_PLANTILLA_IDIOMA (default es_CL).

const prisma = require('./prisma')
const { esTelefonoChileno } = require('./rrss')

const MARCA_WA = '[Marcela-wa]'

const activo = () => process.env.VOZ_WHATSAPP === 'on'
  && process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_AGENT_ID && process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID

// WhatsApp usa el número sin "+": 56912345678
function whatsappUserId(tel) {
  if (!esTelefonoChileno(tel)) return null
  return '56' + String(tel).replace(/\D/g, '').slice(-9)
}

const primerNombre = (n) => {
  const p = String(n || '').trim().split(/\s+/)[0] || ''
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ''
}

// Cuerpo del POST a ElevenLabs (función pura, con test)
function cuerpoPlantilla({ contacto, lead }) {
  const nombre = primerNombre(contacto?.nombre) || 'hola'
  const completo = [contacto?.nombre, contacto?.apellido].filter(Boolean).join(' ').trim()
    .toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase())
  return {
    whatsapp_phone_number_id: process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID,
    whatsapp_user_id: whatsappUserId(contacto?.telefono),
    template_name: process.env.WHATSAPP_PLANTILLA || 'primer_llamada',
    template_language_code: process.env.WHATSAPP_PLANTILLA_IDIOMA || 'es_CL',
    template_params: [{ type: 'body', parameters: [{ type: 'text', text: nombre }] }],
    agent_id: process.env.ELEVENLABS_AGENT_ID,
    // El webhook de inicio NO corre en WhatsApp saliente: las variables van aquí.
    // primer_mensaje vacío: el saludo ya lo dio la plantilla.
    conversation_initiation_client_data: {
      dynamic_variables: {
        contexto_previo: '',
        primer_mensaje: '',
        nombre_cliente: primerNombre(contacto?.nombre),
        nombre_completo: completo,
        cliente_conocido: contacto?.nombre ? 'si' : 'no',
        interes_previo: lead?.unidadInteres?.tipo || '',
      },
    },
  }
}

/**
 * Envía la plantilla de primer contacto si corresponde. Nunca lanza.
 * @param {number} leadId
 * @param {string} motivo  texto para la nota ("entró fuera de horario", "no contestó la llamada 1")
 * @param {Date}   desde   inicio de la entrada actual del lead (no repetir dentro de ella)
 */
const ETAPAS_WA = ['NUEVO', 'REACTIVADO', 'NO_CONTESTA', 'CONTACTO_INICIAL']

async function enviarPrimerContacto(leadId, motivo, desde = new Date(Date.now() - 5 * 24 * 3600_000), etapas = ETAPAS_WA) {
  if (!activo()) return 'whatsapp desactivado'
  try {
    const ya = await prisma.interaccion.findFirst({ where: { leadId, descripcion: { contains: MARCA_WA }, fecha: { gte: desde } }, select: { id: true } })
    if (ya) return 'whatsapp ya enviado'
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { contacto: true, unidadInteres: { select: { tipo: true } } } })
    // Solo al inicio del ciclo: un lead más avanzado ya lo está trabajando un vendedor
    if (!lead || !etapas.includes(lead.etapa)) return 'no corresponde'
    const body = cuerpoPlantilla({ contacto: lead.contacto, lead })
    if (!body.whatsapp_user_id) return 'sin celular chileno'

    // Candado antes de enviar (igual que las llamadas)
    const nota = await prisma.interaccion.create({
      data: { leadId, tipo: 'NOTA', descripcion: `💬 Marcela (IA) enviando WhatsApp de primer contacto (${motivo})… ${MARCA_WA}` },
    })
    let ok = false, detalle = ''
    try {
      const r = await fetch('https://api.elevenlabs.io/v1/convai/whatsapp/outbound-message', {
        method: 'POST',
        headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      })
      const d = await r.json().catch(() => ({}))
      ok = r.ok && !!d.conversation_id
      detalle = ok ? d.conversation_id : (JSON.stringify(d.detail || d).slice(0, 200) || `HTTP ${r.status}`)
    } catch (err) {
      detalle = err.message
    }
    await prisma.interaccion.update({
      where: { id: nota.id },
      data: {
        descripcion: ok
          ? `💬 Marcela (IA) envió WhatsApp de primer contacto al +${body.whatsapp_user_id} (${motivo}). Si responde, el chat queda como actividad. ${MARCA_WA}`
          : `⚠️ Marcela (IA) no pudo enviar el WhatsApp al +${body.whatsapp_user_id}: ${detalle}. ${MARCA_WA}`,
      },
    })
    return ok ? `whatsapp enviado (${detalle})` : `whatsapp falló: ${detalle}`
  } catch (err) {
    console.error('[WhatsApp]', leadId, err)
    return `error: ${err.message}`
  }
}

module.exports = { MARCA_WA, whatsappUserId, cuerpoPlantilla, enviarPrimerContacto }
