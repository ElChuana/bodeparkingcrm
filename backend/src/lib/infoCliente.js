// Información que Marcela (IA) le manda al cliente cuando la pide en la llamada
// ("mándamelo por correo / por WhatsApp"). Funciones puras: los datos salen de
// calcularDisponibilidad (rangos agregados por proyecto, nunca unidades sueltas).
//
// Reglas de contenido:
//  - Solo proyectos con stock, filtrados por el interés del cliente.
//  - Precios como rango "desde–hasta" en pesos (y UF), referenciales.
//  - NUNCA se habla de arriendo ni de quién lo administra (política de la empresa).
//  - Sin rentabilidades: van en la reunión con el asesor.

const { escaparHtml } = require('./htmlSeguro')

const TELEFONO_EQUIPO = process.env.TELEFONO_EQUIPO || '+56 9 2216 6678'
const AZUL = '#0091C3'
const GRIS = '#3D3D3D'

const NOMBRE_TIPO = { BODEGA: 'Bodegas', ESTACIONAMIENTO: 'Estacionamientos' }

// 'bodega' | 'estacionamiento' | 'ambos' | cualquier otra cosa → tipos a mostrar
function tiposPorInteres(interes) {
  const s = String(interes || '').toLowerCase()
  if (/ambos|las dos|los dos/.test(s)) return ['BODEGA', 'ESTACIONAMIENTO']
  if (/estac/.test(s)) return ['ESTACIONAMIENTO']
  if (/bodeg/.test(s)) return ['BODEGA']
  return ['BODEGA', 'ESTACIONAMIENTO']
}

const pesos = (n) => '$' + Math.round(n).toLocaleString('es-CL')
const rangoPesos = (r) => !r ? null : (r.min === r.max ? pesos(r.min) : `${pesos(r.min)} a ${pesos(r.max)}`)
const rangoUF = (r) => !r ? null : (r.min === r.max ? `${r.min} UF` : `${r.min} a ${r.max} UF`)
const rangoM2 = (r) => !r ? null : (r.min === r.max ? `${r.min} m²` : `${r.min} a ${r.max} m²`)

const nombrePropio = (s) => String(s || '').trim().toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase())

// Filas planas { tipo, comuna, direccion, disponibles, m2, precioCLP, precioUF }, por tipo y precio
function filasInfo(disp, interes) {
  const tipos = tiposPorInteres(interes)
  const filas = []
  for (const e of disp?.edificios || []) {
    for (const u of e.unidades || []) {
      if (!tipos.includes(u.tipo) || !u.disponibles) continue
      filas.push({ tipo: u.tipo, comuna: e.comuna, direccion: e.direccion, disponibles: u.disponibles, m2: u.m2, precioCLP: u.precioCLP, precioUF: u.precioUF })
    }
  }
  return filas.sort((a, b) => tipos.indexOf(a.tipo) - tipos.indexOf(b.tipo) || (a.precioUF?.min ?? 0) - (b.precioUF?.min ?? 0))
}

// Una línea por proyecto, para el parámetro de la plantilla de WhatsApp.
// Meta no acepta saltos de línea ni tabs en los parámetros → se separa con " · ".
function resumenWhatsapp(filas) {
  const partes = []
  for (const tipo of ['BODEGA', 'ESTACIONAMIENTO']) {
    const del = filas.filter(f => f.tipo === tipo)
    if (!del.length) continue
    const items = del.map(f => `${f.comuna}, ${f.direccion}: ${rangoPesos(f.precioCLP) || rangoUF(f.precioUF)}`)
    partes.push(`${NOMBRE_TIPO[tipo]}: ${items.join('; ')}`)
  }
  return partes.join(' · ').replace(/\s+/g, ' ').slice(0, 900)
}

function correoInfo({ nombre, filas, reunion }) {
  const saludo = nombre ? `Hola ${escaparHtml(nombrePropio(nombre).split(' ')[0])},` : 'Hola,'
  const asunto = 'BodeParking — Información de bodegas y estacionamientos'

  const bloques = ['BODEGA', 'ESTACIONAMIENTO'].map(tipo => {
    const del = filas.filter(f => f.tipo === tipo)
    if (!del.length) return ''
    const filasHtml = del.map(f => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e6e6e6;">
          <strong style="color:${GRIS};">${escaparHtml(f.comuna)}</strong><br>
          <span style="color:#777;font-size:13px;">${escaparHtml(f.direccion)}</span>
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #e6e6e6;color:${GRIS};font-size:13px;white-space:nowrap;">${escaparHtml(rangoM2(f.m2) || '')}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e6e6e6;text-align:right;">
          <strong style="color:${GRIS};">${escaparHtml(rangoPesos(f.precioCLP) || '')}</strong><br>
          <span style="color:#777;font-size:12px;">${escaparHtml(rangoUF(f.precioUF) || '')}</span>
        </td>
      </tr>`).join('')
    return `
      <h3 style="color:${AZUL};font-size:16px;margin:24px 0 8px;">${NOMBRE_TIPO[tipo]}</h3>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr style="background:#f4f8fb;">
          <th style="padding:8px 12px;text-align:left;color:#555;font-size:12px;">Proyecto</th>
          <th style="padding:8px 12px;text-align:left;color:#555;font-size:12px;">Tamaño</th>
          <th style="padding:8px 12px;text-align:right;color:#555;font-size:12px;">Precio</th>
        </tr>${filasHtml}
      </table>`
  }).join('')

  const sinStock = !filas.length
    ? `<p style="color:${GRIS};">Hoy no tenemos unidades disponibles de ese tipo. Un asesor te avisará apenas tengamos novedades.</p>`
    : ''
  const lineaReunion = reunion
    ? `<p style="color:${GRIS};background:#f4f8fb;padding:12px 14px;border-radius:6px;">📅 Tu reunión online con un asesor quedó para el <strong>${escaparHtml(reunion)}</strong>. Antes de la reunión te enviaremos el enlace de la videollamada.</p>`
    : ''

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:${GRIS};">
    <div style="border-top:4px solid ${AZUL};padding:20px 0 4px;">
      <span style="font-size:22px;font-weight:bold;color:${AZUL};">BodeParking</span>
    </div>
    <p>${saludo}</p>
    <p>Como conversamos por teléfono, te dejo la información de las bodegas y estacionamientos que tenemos disponibles hoy. Cada unidad tiene rol propio y queda inscrita a tu nombre en el Conservador de Bienes Raíces.</p>
    ${bloques}${sinStock}
    <p style="color:#777;font-size:12px;margin-top:12px;">Precios referenciales, sujetos a disponibilidad. El valor en pesos se calcula con la UF del día.</p>
    ${lineaReunion}
    <p>Si tienes dudas, responde este correo o escríbenos por WhatsApp al <strong>${escaparHtml(TELEFONO_EQUIPO)}</strong>. También puedes ver más en <a href="https://bodeparking.cl" style="color:${AZUL};">bodeparking.cl</a>.</p>
    <p>Saludos,<br><strong>Equipo BodeParking</strong></p>
  </div>`

  const texto = [
    saludo.replace(/<[^>]+>/g, ''),
    '',
    'Como conversamos por teléfono, te dejo la información de las bodegas y estacionamientos disponibles hoy:',
    ...filas.map(f => `- ${NOMBRE_TIPO[f.tipo]} en ${f.comuna} (${f.direccion}): ${rangoPesos(f.precioCLP) || rangoUF(f.precioUF)}`),
    '',
    'Precios referenciales, sujetos a disponibilidad.',
    reunion ? `Tu reunión online quedó para el ${reunion}.` : '',
    `Dudas: responde este correo o escríbenos al ${TELEFONO_EQUIPO}. bodeparking.cl`,
  ].filter(l => l !== null).join('\n')

  return { asunto, html, texto }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
// El agente puede transcribir "juan punto perez arroba gmail punto com"
function normalizarCorreo(c) {
  let s = String(c || '').trim().toLowerCase()
  s = s.replace(/\s+arroba\s+/g, '@').replace(/\s+punto\s+/g, '.').replace(/\s+/g, '')
  return EMAIL_RE.test(s) ? s : null
}

module.exports = { tiposPorInteres, filasInfo, resumenWhatsapp, correoInfo, normalizarCorreo, TELEFONO_EQUIPO }
