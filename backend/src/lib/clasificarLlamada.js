// Clasificación de cada llamada de Marcela — la hace el CRM, no ElevenLabs.
//
// 1. Reglas (sin IA, gratis): falló / buzón de voz / chat sin respuesta → sin_respuesta;
//    llamada contestada en que la persona no dijo nada → corto_ia (contestó y le cortó a la IA);
//    usó agendar_reunion con éxito → reunion_agendada;
//    usó agendar_llamada_de_vuelta con éxito → rellamar.
// 2. Solo si hubo conversación y no aplica una regla: Groq (Llama 3.3 70B,
//    lib/groq.js) lee la transcripción y elige la categoría. ~1-2 mil tokens
//    por llamada: fracciones de centavo.
// 3. Si Groq falla: interesado (habló y no hubo otra señal).

const { generarContenido } = require('./groq')

const CATEGORIAS = {
  reunion_agendada:  { etiqueta: '📅 Reunión agendada' },
  rellamar:          { etiqueta: '🔁 Llamar de nuevo' },
  interesado:        { etiqueta: '👍 Interesado' },
  no_interesado:     { etiqueta: '👎 No le interesa' },
  no_contactar:      { etiqueta: '🚫 No llamar más' },
  numero_equivocado: { etiqueta: '❓ Número equivocado' },
  corto_ia:          { etiqueta: '🙅 Cortó a la IA' },
  sin_respuesta:     { etiqueta: '📵 No contesta' },
}
const etiquetaCategoria = (c) => CATEGORIAS[c]?.etiqueta || c

function hablo(evento) {
  const t = evento?.data?.transcript
  return Array.isArray(t) && t.some(x => x?.role === 'user' && String(x.message || '').trim())
}

// ¿Alguna herramienta con este nombre respondió ok:true?
function herramientaOk(evento, nombre) {
  for (const turno of evento?.data?.transcript || []) {
    for (const r of turno.tool_results || []) {
      if (r.tool_name !== nombre || r.is_error) continue
      const v = String(r.result_value ?? r.result ?? '')
      if (/"ok"\s*:\s*true/.test(v)) return true
    }
  }
  return false
}

// ¿Fue un chat de WhatsApp? (misma regla que voz.js:esWhatsApp; aquí aparte para no crear dependencia circular)
function esChat(evento) {
  const data = evento?.data || {}
  const dv = data.conversation_initiation_client_data?.dynamic_variables || {}
  return !!data.metadata?.whatsapp || /whatsapp/i.test(String(data.metadata?.conversation_initiation_source || '')) ||
    /whatsapp/i.test(String(dv.system__channel || ''))
}

// ¿Atendió un buzón de voz? Marcela llama a voicemail_detection cuando lo detecta.
function esBuzon(evento) {
  const data = evento?.data || {}
  if (/voicemail/i.test(String(data.metadata?.termination_reason || ''))) return true
  return (data.transcript || []).some(t => (t.tool_calls || []).some(x => x?.tool_name === 'voicemail_detection'))
}

function categoriaPorReglas(evento) {
  if (evento?.type === 'call_initiation_failure') return 'sin_respuesta'
  if (esBuzon(evento)) return 'sin_respuesta'
  // Llamada contestada (ElevenLabs solo abre la conversación cuando alguien atiende)
  // en que la persona no dijo nada y cortó: no es "no contesta", es que no quiso hablar con la IA.
  if (!hablo(evento)) return esChat(evento) ? 'sin_respuesta' : 'corto_ia'
  if (herramientaOk(evento, 'agendar_reunion')) return 'reunion_agendada'
  if (herramientaOk(evento, 'agendar_llamada_de_vuelta')) return 'rellamar'
  return null
}

function transcripcionTexto(evento, max = 6000) {
  const lineas = (evento?.data?.transcript || [])
    .filter(t => String(t.message || '').trim())
    .map(t => `${t.role === 'agent' ? 'Marcela' : 'Cliente'}: ${String(t.message).trim()}`)
  return lineas.join('\n').slice(-max)
}

function promptClasificacion(texto) {
  return `Eres analista comercial de BodeParking (venta de bodegas y estacionamientos como inversión en Chile).
Clasifica esta llamada de la asesora virtual Marcela a un cliente en UNA categoría:

- interesado: conversó y mostró algún interés (preguntó precios, ubicaciones, pidió info), pero no agendó reunión.
- rellamar: no podía hablar ahora y pidió que lo llamen en otro momento.
- no_interesado: dijo claramente que no le interesa o ya no está buscando.
- no_contactar: pidió que no lo llamen más o que lo borren.
- numero_equivocado: no es la persona buscada o dice que nunca dejó sus datos.
- corto_ia: contestó una persona pero cortó o se despidió apenas escuchó a la asesora, sin conversar (solo dijo "aló" o "hasta luego" y cortó). Si dijo que no le interesa, es no_interesado.
- sin_respuesta: no contestó una persona: buzón de voz, contestadora, mensaje de la compañía telefónica o silencio.

Responde SOLO un JSON: {"categoria": "<una de las anteriores>", "motivo": "<máximo 15 palabras, en español>"}

Transcripción:
${texto}`
}

const conTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

/**
 * @returns {Promise<{categoria: string, motivo: string|null, fuente: 'reglas'|'ia'|'respaldo'}>}
 */
async function clasificarLlamada(evento) {
  const regla = categoriaPorReglas(evento)
  if (regla) return { categoria: regla, motivo: null, fuente: 'reglas' }
  try {
    const r = await conTimeout(generarContenido(promptClasificacion(transcripcionTexto(evento)), { jsonMode: true, temperature: 0 }), 15_000)
    const cat = String(r?.categoria || '').trim()
    if (CATEGORIAS[cat]) return { categoria: cat, motivo: r.motivo ? String(r.motivo).slice(0, 140) : null, fuente: 'ia' }
  } catch (err) {
    console.error('[Clasificar llamada]', err.message)
  }
  return { categoria: 'interesado', motivo: null, fuente: 'respaldo' }
}

module.exports = { CATEGORIAS, etiquetaCategoria, categoriaPorReglas, esBuzon, clasificarLlamada, transcripcionTexto, promptClasificacion }
