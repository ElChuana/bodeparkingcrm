// Utilidades del agente de voz "Lucía" (ElevenLabs ElevenAgents).
// Funciones puras: se testean en tests/voz.test.js. La lógica con BD vive en
// controllers/vozController.js.

const crypto = require('crypto')
const { normalizarTelefono } = require('./webinar')
const { desdeHoraChile } = require('./fechaChile')
const { etiquetaCategoria } = require('./clasificarLlamada')

// ─── Firma de los webhooks post-llamada ───────────────────────────
// Header `ElevenLabs-Signature: t=<unix>,v0=<hex>` donde
// hex = HMAC-SHA256(secreto, `${t}.${cuerpoCrudo}`). Mismo esquema que
// `constructEvent` del SDK oficial (@elevenlabs/elevenlabs-js), que solo
// rechaza timestamps de más de 30 min de antigüedad.
const TOLERANCIA_SEG = 30 * 60

function verificarFirmaElevenLabs({ secreto, header, cuerpo, ahora = Math.floor(Date.now() / 1000) }) {
  if (!secreto) return { ok: false, motivo: 'secreto no configurado' }
  if (!header) return { ok: false, motivo: 'falta header ElevenLabs-Signature' }
  const partes = String(header).split(',').map(s => s.trim())
  const ts = partes.find(p => p.startsWith('t='))?.slice(2)
  const firma = partes.find(p => p.startsWith('v0='))
  if (!ts || !firma || !/^\d+$/.test(ts)) return { ok: false, motivo: 'header mal formado' }
  if (Math.abs(ahora - Number(ts)) > TOLERANCIA_SEG) return { ok: false, motivo: 'timestamp fuera de rango' }
  if (cuerpo === undefined || cuerpo === null) return { ok: false, motivo: 'sin cuerpo crudo' }

  const texto = Buffer.isBuffer(cuerpo) ? cuerpo.toString('utf8') : String(cuerpo)
  const esperada = 'v0=' + crypto.createHmac('sha256', secreto).update(`${ts}.${texto}`).digest('hex')
  const a = Buffer.from(firma)
  const b = Buffer.from(esperada)
  const valida = a.length === b.length && crypto.timingSafeEqual(a, b)
  return valida ? { ok: true } : { ok: false, motivo: 'firma inválida' }
}

// ─── Teléfonos de la llamada ──────────────────────────────────────
// En llamadas SALIENTES el cliente es `called_number`; en ENTRANTES es
// `caller_id`. El webhook de inicio no dice la dirección, así que se prueban
// los dos (el del cliente es el que existe en contactos). Devuelve los
// candidatos normalizados (últimos 9 dígitos), sin repetir.
// Números propios de BodeParking (Zadarma / WhatsApp): nunca son "el cliente"
const NUMEROS_PROPIOS = (process.env.VOZ_NUMEROS_PROPIOS || '56233857509').split(',').map(s => s.replace(/\D/g, '').slice(-9))

// ¿Parece un teléfono? En WhatsApp `called_number` es el phone_number_id de Meta
// (16 dígitos) y el cliente puede venir como BSUID ("US.1349…"): eso no es un teléfono.
function pareceTelefono(tel) {
  const s = String(tel || '').trim()
  if (!s || /[a-z]/i.test(s)) return false
  const d = s.replace(/\D/g, '')
  return d.length >= 8 && d.length <= 12
}

// "56912345678" (WhatsApp, sin +) / "+56 9 1234 5678" → "+56912345678"
function formatoTelefono(tel) {
  const d = String(tel || '').replace(/\D/g, '')
  if (/^569\d{8}$/.test(d)) return '+' + d
  if (/^9\d{8}$/.test(d)) return '+56' + d
  return String(tel)
}

function telefonosCandidatos({ caller_id, called_number } = {}) {
  const out = []
  for (const [rol, tel] of [['saliente', called_number], ['entrante', caller_id]]) {
    if (!pareceTelefono(tel)) continue
    const norm = normalizarTelefono(tel)
    if (!norm || NUMEROS_PROPIOS.includes(norm)) continue
    if (!out.some(c => c.norm === norm)) out.push({ rol, norm, crudo: formatoTelefono(tel) })
  }
  return out
}

// Teléfonos que trae un evento post-llamada (transcripción o llamada fallida)
function telefonosDelEvento(evento) {
  const data = evento?.data || {}
  const dv = data.conversation_initiation_client_data?.dynamic_variables || {}
  const body = data.metadata?.body || {}
  return telefonosCandidatos({
    caller_id:     dv.system__caller_id     || body.from_number || body.From,
    called_number: dv.system__called_number || body.to_number   || body.To,
  })
}

// ─── Variables para el agente ─────────────────────────────────────
// El primer mensaje del agente es `{{primer_mensaje}}`. Toda variable
// declarada en el agente debe venir siempre (aunque sea vacía).
// Nombre con que se presenta el agente (se puede cambiar sin tocar código)
const NOMBRE_AGENTE = process.env.VOZ_NOMBRE_AGENTE || 'Marcela'
const PRESENTACION = `te habla ${NOMBRE_AGENTE}, asesora de BodeParking.`

function variablesInicio({ contacto, lead, rol, canal = 'telefono', contexto = '' }) {
  // Primer nombre en formato "Alejandro" (muchos contactos vienen en MAYÚSCULAS)
  const crudo = (contacto?.nombre || '').trim().split(/\s+/)[0] || ''
  const nombre = crudo ? crudo.charAt(0).toUpperCase() + crudo.slice(1).toLowerCase() : ''
  const interes = lead?.unidadInteres?.tipo || ''
  const interesTxt = interes === 'BODEGA' ? 'bodegas'
    : interes === 'ESTACIONAMIENTO' ? 'estacionamientos'
    : 'bodegas o estacionamientos'

  let primer
  if (nombre && rol === 'saliente') {
    // Directo, sin "¿tienes un minuto?" (pedido de gerencia 1-dic-2026): pregunta de entrada concreta
    primer = interes
      ? `¡Hola, ${nombre}! ${cap(PRESENTACION)} Te llamo por tu consulta sobre ${interesTxt}. ¿En qué comuna te interesa invertir?`
      : `¡Hola, ${nombre}! ${cap(PRESENTACION)} Te llamo por tu consulta sobre bodegas y estacionamientos. ¿Qué te interesa más, una bodega o un estacionamiento?`
  } else if (nombre) {
    primer = `¡Hola, ${nombre}! ${cap(PRESENTACION)} ¿En qué te puedo ayudar?`
  } else {
    primer = `¡Hola! ${cap(PRESENTACION)} ¿Con quién tengo el gusto?`
  }

  // Nombre completo tal como está en el CRM (para no volver a preguntarlo)
  const completo = [contacto?.nombre, contacto?.apellido].filter(Boolean).join(' ').trim()
    .toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase())

  // WhatsApp entrante: el cliente ya escribió; Marcela responde a su mensaje
  // (sin saludo enlatado) y, si hubo conversación reciente, sigue desde ahí.
  if (canal === 'whatsapp') primer = ''

  return {
    contexto_previo: contexto || '',
    primer_mensaje: primer,
    nombre_cliente: nombre,
    nombre_completo: completo,
    cliente_conocido: nombre ? 'si' : 'no',
    interes_previo: interes,
  }
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1)

// ─── Resumen de la llamada para el CRM ────────────────────────────
const ETIQUETAS = {
  nombre: 'Nombre',
  ciudad: 'Ciudad',
  comuna_interes: 'Comuna de interés',
  interes: 'Interés',
  presupuesto: 'Presupuesto',
  forma_pago: 'Forma de pago',
  resultado_llamada: 'Resultado',
  horario_reunion: 'Reunión',
}

function datosRecolectados(evento) {
  const res = evento?.data?.analysis?.data_collection_results || {}
  const out = {}
  for (const [k, v] of Object.entries(res)) {
    const valor = v && typeof v === 'object' ? v.value : v
    if (valor !== null && valor !== undefined && String(valor).trim() !== '') out[k] = String(valor).trim()
  }
  return out
}

// ¿La persona habló? Si en la transcripción hay al menos un turno del usuario.
function contesto(evento) {
  const t = evento?.data?.transcript
  return Array.isArray(t) && t.some(x => x?.role === 'user' && String(x.message || '').trim())
}

function duracionTexto(seg) {
  const s = Number(seg)
  if (!Number.isFinite(s) || s <= 0) return null
  const m = Math.floor(s / 60)
  return m ? `${m} min ${s % 60} s` : `${s} s`
}

const MOTIVOS_FALLA = { busy: 'ocupado', 'no-answer': 'no contestó', unknown: 'no se pudo conectar' }

// Texto de la actividad LLAMADA que queda en el timeline del lead
// ¿La conversación fue por WhatsApp (chat) y no una llamada?
function esWhatsApp(evento) {
  const data = evento?.data || {}
  const dv = data.conversation_initiation_client_data?.dynamic_variables || {}
  return !!data.metadata?.whatsapp || /whatsapp/i.test(String(data.metadata?.conversation_initiation_source || '')) ||
    /whatsapp/i.test(String(dv.system__channel || ''))
}

// `clasif` = { categoria, motivo } de lib/clasificarLlamada.js (la hace el CRM)
function textoActividad(evento, clasif = null) {
  const tipo = evento?.type
  const data = evento?.data || {}
  const marca = `[ElevenLabs ${data.conversation_id || 's/id'}]`

  if (tipo === 'call_initiation_failure') {
    const motivo = MOTIVOS_FALLA[data.failure_reason] || data.failure_reason || 'sin motivo'
    return { resultado: 'NO_CONTESTO', descripcion: `🤖 Marcela (IA) llamó: ${motivo}. ${marca}` }
  }

  const habla = contesto(evento)
  const dur = duracionTexto(data.metadata?.call_duration_secs)
  if (!habla && esWhatsApp(evento)) {
    return { resultado: 'NO_CONTESTO', tipo: 'WHATSAPP', descripcion: `💬 Marcela (IA) escribió por WhatsApp y no hubo respuesta. ${marca}` }
  }
  // Contestó el teléfono y cortó sin decir nada: le cortó a la IA (Kanban: "No gustó IA")
  if (!habla && clasif?.categoria === 'corto_ia') {
    return {
      resultado: 'CONTESTO',
      descripcion: `🤖 Marcela (IA) llamó: contestó y cortó sin hablar${dur ? ` (${dur})` : ''} · ${etiquetaCategoria('corto_ia')}\nCategoría: ${etiquetaCategoria('corto_ia')} — contestó y cortó apenas escuchó a la asesora virtual\n${marca}`,
    }
  }
  // Nadie habló y no es "cortó a la IA" (p. ej. buzón de voz): cuenta como no contesta.
  if (!habla) {
    return { resultado: 'NO_CONTESTO', descripcion: `🤖 Marcela (IA) llamó: contestó y colgó sin hablar${dur ? ` (${dur})` : ''}. ${marca}` }
  }
  const lineas = []
  // En WhatsApp "no contesta" no tiene sentido: el chat existe, solo que sin conversación real
  const etiqueta = clasif?.categoria === 'sin_respuesta' && esWhatsApp(evento) ? '💬 Sin conversación' : etiquetaCategoria(clasif?.categoria)
  const cat = clasif?.categoria ? ` · ${etiqueta}` : ''
  lineas.push(esWhatsApp(evento)
    ? `💬 Chat de WhatsApp con Marcela (IA)${cat}`
    : `🤖 Llamada de Marcela (IA)${dur ? ` · ${dur}` : ''}${cat}`)
  if (clasif?.categoria) lineas.push(`Categoría: ${etiqueta}${clasif.motivo ? ` — ${clasif.motivo}` : ''}`)
  const resumen = data.analysis?.transcript_summary?.trim()
  if (resumen) lineas.push(`Resumen: ${resumen}`)
  const datos = datosRecolectados(evento)
  const extra = Object.entries(datos)
    .filter(([k]) => k !== 'resultado_llamada') // la categoría la pone el CRM
    .map(([k, v]) => `${ETIQUETAS[k] || k}: ${v}`)
  if (extra.length) lineas.push(extra.join(' · '))
  lineas.push(marca)
  return { resultado: habla ? 'CONTESTO' : 'NO_CONTESTO', tipo: esWhatsApp(evento) ? 'WHATSAPP' : 'LLAMADA', descripcion: lineas.join('\n') }
}

// ─── Etapa del Kanban según cómo terminó la llamada ───────────────
// La categoría la decide el CRM (lib/clasificarLlamada.js).

// Solo se mueven leads que nadie está trabajando todavía (NUEVO, REACTIVADO,
// NO_CONTESTA). Un PERDIDO solo revive si mostró interés. Lo que ya está más
// avanzado (contacto, visita, negociación…) no se toca.
const TEMPRANAS = ['NUEVO', 'REACTIVADO', 'NO_CONTESTA']
// Etapa según el intento sin respuesta: 1 → Contacto inicial, 2 → Recontacto 2,
// 3 → Perdido (motivo: no contesta). Decisión de gerencia 1-dic-2026.
const ETAPA_POR_INTENTO = ['CONTACTO_INICIAL', 'RECONTACTO_2']
const MAX_INTENTOS_LLAMADA = 3
const CICLO = [...TEMPRANAS, 'CONTACTO_INICIAL', 'RECONTACTO_2', 'RECONTACTO_3'] // etapas que Marcela puede mover

function etapaTrasLlamada(etapa, resultado, intento = 1) {
  const temprana = TEMPRANAS.includes(etapa)
  const enCiclo = CICLO.includes(etapa)
  switch (resultado) {
    case 'sin_respuesta': {
      const n = Math.max(1, intento)
      if (n >= MAX_INTENTOS_LLAMADA) {
        return enCiclo ? { etapa: 'PERDIDO', motivoPerdidaCat: 'NO_CONTESTA', nota: `No contestó ${MAX_INTENTOS_LLAMADA} llamadas de Marcela (IA)` } : null
      }
      // Avanza según el intento; nunca retrocede (si ya está más adelante, no se mueve)
      const destino = ETAPA_POR_INTENTO[n - 1]
      if (temprana) return { etapa: destino }
      const actual = ETAPA_POR_INTENTO.indexOf(etapa)
      return actual >= 0 && actual < n - 1 ? { etapa: destino } : null
    }
    case 'corto_ia':
      // Contestó y le cortó a la IA: sale del ciclo de Marcela, lo llama una persona.
      // Un PERDIDO automático (no contestó antes) también vuelve: ahora sabemos que el número es suyo.
      return (enCiclo || etapa === 'PERDIDO') ? { etapa: 'NO_GUSTO_IA' } : null
    case 'interesado':
    case 'rellamar':
      return (temprana || etapa === 'PERDIDO') ? { etapa: 'CONTACTO_INICIAL' } : null
    case 'no_interesado':
      return enCiclo ? { etapa: 'PERDIDO', motivoPerdidaCat: 'PERDIO_INTERES' } : null
    case 'no_contactar':
      return enCiclo ? { etapa: 'PERDIDO', motivoPerdidaCat: 'OTRO', nota: 'Pidió no ser contactado' } : null
    case 'numero_equivocado':
      return enCiclo ? { etapa: 'PERDIDO', motivoPerdidaCat: 'OTRO', nota: 'Número equivocado' } : null
    default: // reunion_agendada: la etapa ya la movió /voz/agendar
      return null
  }
}

// ─── Tarea de seguimiento para el vendedor ────────────────────────
// Tras una conversación con interés, el vendedor (o Felix) debe llamar al cliente.
// interesado → siempre · rellamar → solo si Marcela NO dejó ya la llamada
// agendada con fecha (herramienta agendar_llamada_de_vuelta). Reunión agendada
// ya tiene su Visita; no contesta / no interesado / no llamar → nada.
function necesitaSeguimiento(categoria, rellamadaAgendada) {
  if (categoria === 'interesado') return true
  if (categoria === 'rellamar') return !rellamadaAgendada
  return false
}

// Cuándo dejar la tarea: dentro del horario de oficina (L-V 9:00–19:00 Chile).
// Si queda tiempo hoy, en 1 hora; si no, el siguiente día hábil a las 10:00.
function proximoSeguimiento(ahora = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago', hourCycle: 'h23', weekday: 'short',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(ahora).map(x => [x.type, x.value]))
  const dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday]
  const min = Number(p.hour) * 60 + Number(p.minute)
  if (dia >= 1 && dia <= 5 && min + 60 <= 19 * 60) {
    return new Date(Math.max(ahora.getTime() + 60 * 60_000, desdeHoraChile(+p.year, +p.month, +p.day, 9, 0).getTime()))
  }
  // siguiente día hábil a las 10:00 (hora de Chile)
  let y = +p.year, m = +p.month, d = +p.day, dd = dia
  do {
    const sig = new Date(Date.UTC(y, m - 1, d + 1))
    y = sig.getUTCFullYear(); m = sig.getUTCMonth() + 1; d = sig.getUTCDate(); dd = sig.getUTCDay()
  } while (dd === 0 || dd === 6)
  return desdeHoraChile(y, m, d, 10, 0)
}

const ETIQUETA_RESULTADO = {
  reunion_agendada: 'agendó reunión', rellamar: 'pidió que lo llamen otro día', interesado: 'conversó / interesado',
  no_interesado: 'no le interesa', no_contactar: 'pidió no ser contactado', numero_equivocado: 'número equivocado',
  sin_respuesta: 'no contestó', corto_ia: 'contestó y le cortó a la IA',
}

// Resumen de la última conversación con Marcela (para no repetir preguntas)
function contextoPrevio(descripcion) {
  const d = String(descripcion || '')
  const cat = d.match(/Categoría:\s*([^\n]+)/)?.[1]?.trim()
  const res = d.match(/Resumen:\s*([^\n]+)/)?.[1]?.trim()
  const datos = d.split('\n').find(l => /^(Nombre|Comuna de interés|Interés|Presupuesto|Forma de pago|Reunión):/.test(l))
  return [res && `Resumen: ${res}`, datos, cat && `Resultado: ${cat}`].filter(Boolean).join(' · ').slice(0, 900)
}

module.exports = {
  contextoPrevio,
  etapaTrasLlamada, ETIQUETA_RESULTADO, necesitaSeguimiento, proximoSeguimiento, ETAPA_POR_INTENTO,
  verificarFirmaElevenLabs, telefonosCandidatos, telefonosDelEvento, pareceTelefono, formatoTelefono, esWhatsApp,
  variablesInicio, datosRecolectados, contesto, textoActividad,
}
