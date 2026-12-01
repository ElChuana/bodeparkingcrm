// Meta Conversions API (CAPI): devuelve a Meta los leads que avanzan en el CRM, para que optimice la pauta hacia
// gente que se interesa, cotiza, visita y compra — no hacia quien solo deja el formulario.
// Token: META_CAPI_TOKEN (Railway). En local, si falta, se lee ~/.meta_capi_token (nunca se copia al repo).
// Este módulo NO escribe en la base: las funciones puras arman los eventos y `enviarEventos` hace el POST.
const axios = require('axios')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const os = require('os')

const VERSION = process.env.META_API_VERSION || 'v23.0'
const BASE = `https://graph.facebook.com/${VERSION}`
const VENTANA_DIAS = 7 // Meta rechaza eventos con más de 7 días
const LOTE = 100 // eventos por POST (Meta acepta hasta 1.000)

// Etapas que significan "este lead mostró interés". NUNCA se avisa por NUEVO, REACTIVADO, NO_CONTESTA,
// CONTACTO_INICIAL, RECONTACTO_2..4, SEGUIMIENTO (legado) ni PERDIDO: un intento de contacto no es interés.
const ETAPAS_INTERES = ['INTERESADO', 'COTIZACION_ENVIADA', 'VISITA_AGENDADA', 'VISITA_REALIZADA', 'SEGUIMIENTO_POST_VISITA',
  'NEGOCIACION', 'RESERVA', 'PROMESA', 'ESCRITURA', 'ENTREGA', 'POSTVENTA']

// Nombre del evento en Meta → slug ASCII para el event_id
const EVENTOS = { Interesado: 'interesado', 'Cotizó': 'cotizo', 'Visitó': 'visito', 'Compró': 'compro' }
const ORDEN_EVENTOS = Object.keys(EVENTOS)

function leerToken() {
  if (process.env.META_CAPI_TOKEN) return process.env.META_CAPI_TOKEN.trim()
  if (process.env.NODE_ENV !== 'production') {
    const f = path.join(os.homedir(), '.meta_capi_token')
    if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim()
  }
  return null
}

// META_CAPI_SIN_META_ID: qué hacer con los leads que no vienen de Meta (web, referidos...):
//   saltar (defecto) = no se mandan; hash = se mandan solo con email/teléfono hasheados (Meta intenta calzarlos)
const configCapi = () => ({
  token: leerToken(),
  datasetId: process.env.META_DATASET_ID || '1675537036748504', // dataset "Bodeparking Event Data"
  sinMetaId: process.env.META_CAPI_SIN_META_ID === 'hash' ? 'hash' : 'saltar',
})
const capiDisponible = () => !!leerToken()

// ── Normalización y hash (Meta exige SHA-256 sobre el dato normalizado) ──
const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex')

function normalizarEmail(email) {
  const e = String(email || '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null
}

// Solo dígitos con código de país. Chile: 9 dígitos que partan con 9 → 569XXXXXXXX; 8 dígitos → 569 + 8.
function normalizarTelefono(tel) {
  let d = String(tel || '').replace(/^[a-z]:\s*/i, '').replace(/\D/g, '').replace(/^00/, '')
  if (!d) return null
  if (d.length === 8) d = '569' + d
  else if (d.length === 9 && d.startsWith('9')) d = '56' + d
  else if (d.length === 11 && d.startsWith('56')) { /* ya viene con país */ }
  else if (d.length < 10 || d.length > 15) return null
  return d
}

const hashEmail = (email) => { const e = normalizarEmail(email); return e ? sha256(e) : null }
const hashTelefono = (tel) => { const t = normalizarTelefono(tel); return t ? sha256(t) : null }

// "Etapa cambiada: NUEVO → COTIZACION_ENVIADA. Motivo: ..." → "COTIZACION_ENVIADA"
function etapaDeNota(descripcion) {
  const m = /^Etapa cambiada:\s*[A-Z_0-9]+\s*→\s*([A-Z_0-9]+)/.exec(String(descripcion || ''))
  return m ? m[1] : null
}

const esEtapaInteres = (etapa) => ETAPAS_INTERES.includes(etapa)

// Cotizaciones que cuentan para Cotizó / Interesado: solo las que salieron del borrador (enum EstadoCotizacion sin BORRADOR).
// Un BORRADOR es una cotización armada pero no enviada al cliente, así que no es señal de interés.
const ESTADOS_COTIZACION_ENVIADA = ['ENVIADA', 'ACEPTADA', 'RECHAZADA']
const esCotizacionEnviada = (estado) => ESTADOS_COTIZACION_ENVIADA.includes(estado)

// Correo con la cotización mandado desde el CRM (routes/email.js registra `Email enviado: "<asunto>" → <para>`). En la práctica
// los vendedores mandan la cotización así y no cambian el estado de la cotización, por eso cuenta como Cotizó.
// Mismo patrón en JS y en Postgres (~*): asunto que contiene "Cotizaci" (Cotización / Cotizaciones / "BodeParking — Cotización para X").
const RE_EMAIL_COTIZACION_SQL = '^Email enviado: "[^"]*Cotizaci'
const RE_EMAIL_COTIZACION = new RegExp(RE_EMAIL_COTIZACION_SQL, 'i')
const esEmailCotizacion = (a) => !!a && a.tipo === 'EMAIL' && RE_EMAIL_COTIZACION.test(a.descripcion || '')

// Llamadas de Marcela (IA) que cuentan como interés aunque la etapa no cambie. Misma regla que el SQL de jobs/rrssCapi.js.
// Con campo estructurado (actividades.categoria): interesado | reunion_agendada y fuente reglas | ia (NUNCA 'respaldo',
// que es "Groq falló → interesado por defecto"). Llamadas antiguas sin campo: regex sobre "Categoría: 👍 Interesado" en la descripción.
const CATEGORIAS_LLAMADA_INTERES = ['interesado', 'reunion_agendada']
const ETIQUETAS_LLAMADA_INTERES = ['Interesado', 'Reunión agendada']
const RE_CATEGORIA_INTERES = new RegExp(`Categoría: \\S+ (${ETIQUETAS_LLAMADA_INTERES.join('|')})\\b`)
function esLlamadaInteres(a) {
  if (!a || a.tipo !== 'LLAMADA' || a.resultado !== 'CONTESTO') return false
  if (a.categoria) return CATEGORIAS_LLAMADA_INTERES.includes(a.categoria) && a.categoriaFuente !== 'respaldo'
  return RE_CATEGORIA_INTERES.test(String(a.descripcion || ''))
}

const eventId = (leadId, evento) => `${leadId}-${EVENTOS[evento] || evento.toLowerCase()}`

// ¿El hecho está dentro de la ventana que Meta acepta? (no futuro, no más viejo que 7 días)
function enVentana(fecha, ahora = new Date(), dias = VENTANA_DIAS) {
  const t = new Date(fecha).getTime()
  if (!Number.isFinite(t)) return false
  return t <= ahora.getTime() + 5 * 60000 && t >= ahora.getTime() - dias * 86400000
}

// Arma el payload de UN evento. cand = { leadId, evento, fecha, metaLeadId, email, telefono, valorCLP }
// Devuelve null si no hay con qué identificar al usuario (sin lead_id ni email ni teléfono válidos).
function armarEvento(cand) {
  const user = {}
  if (cand.metaLeadId) user.lead_id = `__LEADID_${String(cand.metaLeadId).replace(/^l:/i, '')}__` // ver serializarEventos
  const em = hashEmail(cand.email); if (em) user.em = [em]
  const ph = hashTelefono(cand.telefono); if (ph) user.ph = [ph]
  if (!Object.keys(user).length) return null
  const custom = { lead_event_source: 'BodeParking CRM', event_source: 'crm' }
  if (cand.evento === 'Compró' && cand.valorCLP > 0) { custom.value = Math.round(cand.valorCLP); custom.currency = 'CLP' }
  return {
    event_name: cand.evento,
    event_time: Math.floor(new Date(cand.fecha).getTime() / 1000),
    event_id: eventId(cand.leadId, cand.evento),
    action_source: 'system_generated',
    user_data: user,
    custom_data: custom,
  }
}

// Meta exige lead_id como entero de 64 bits; JSON.stringify perdería precisión sobre 2^53 (16+ dígitos),
// así que se serializa con un marcador y se reemplaza por el literal numérico.
const serializarEventos = (eventos) => JSON.stringify(eventos).replace(/"__LEADID_(\d+)__"/g, '$1')

// POST a Meta. Devuelve { ok, eventsReceived, respuesta } o lanza con el mensaje de Meta.
async function enviarEventos(eventos, { testEventCode = null } = {}) {
  const { token, datasetId } = configCapi()
  if (!token) throw new Error('META_CAPI_TOKEN no configurado')
  if (!eventos.length) return { ok: true, eventsReceived: 0, respuesta: null }
  const form = new URLSearchParams({ data: serializarEventos(eventos), access_token: token })
  if (testEventCode) form.set('test_event_code', testEventCode)
  try {
    const r = await axios.post(`${BASE}/${datasetId}/events`, form.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 30000,
    })
    return { ok: true, eventsReceived: r.data?.events_received ?? eventos.length, respuesta: r.data }
  } catch (err) {
    const e = err.response?.data?.error
    const msg = e ? `${e.code}${e.error_subcode ? `/${e.error_subcode}` : ''} ${e.error_user_msg || e.message}` : err.message
    const error = new Error(`Meta CAPI: ${msg}`)
    error.respuesta = err.response?.data || null
    throw error
  }
}

module.exports = { VENTANA_DIAS, LOTE, ETAPAS_INTERES, ESTADOS_COTIZACION_ENVIADA, esCotizacionEnviada, RE_EMAIL_COTIZACION_SQL, esEmailCotizacion, EVENTOS, ORDEN_EVENTOS, CATEGORIAS_LLAMADA_INTERES, ETIQUETAS_LLAMADA_INTERES, esLlamadaInteres, configCapi, capiDisponible,
  normalizarEmail, normalizarTelefono, hashEmail, hashTelefono, etapaDeNota, esEtapaInteres, eventId, enVentana,
  armarEvento, serializarEventos, enviarEventos }
