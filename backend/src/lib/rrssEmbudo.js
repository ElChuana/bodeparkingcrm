// Embudo del informe RRSS en lenguaje simple. Funciones puras (sin BD) para pantalla y PDF.
//
// Cada paso se explica como "7 de cada 100 dejaron sus datos" (la base es la potencia de 10 más chica que deja
// un entero ≥ 1), se compara con el período anterior de igual duración (▲ mejor / ▼ peor / = igual si la
// diferencia relativa es < 10%) y lleva el semáforo del KPI que ya existe en rrss_umbrales cuando lo hay.
// Con base menor a la muestra mínima dice "Muestra chica" y no compara.

const num = (v, d = 0) => (v == null || isNaN(Number(v)) ? '—' : Number(v).toLocaleString('es-CL', { maximumFractionDigits: d, minimumFractionDigits: d }))

// Muestra mínima para los pasos sin umbral propio
const MIN_MUESTRA_DEFECTO = 20

// Umbral de "igual": diferencia relativa menor a esto no se considera cambio
const TOLERANCIA_IGUAL = 0.10

const PASOS = [
  { k: 'impresiones', label: 'Impresiones', nota: 'Veces que se mostró el anuncio', base: 'las {n} veces que se mostró el anuncio' },
  { k: 'clicsEnlace', label: 'Clics en el enlace', nota: 'Entraron al formulario', verbo: 'vieron el anuncio y entraron', base: 'las {n} personas que hicieron clic', umbral: 'CTR_ENLACE' },
  // leadsMetaForm = formularios que Meta recibió en el período (tabla rrss_meta_leads). Se usa en vez del conteo de
  // Ads Manager (leadsMeta, que atribuye por fecha del clic) para que "Leads en el CRM" sea un subconjunto real.
  { k: 'leadsMetaForm', label: 'Leads en Meta', nota: 'Formularios que recibió Meta', verbo: 'dejaron sus datos', base: 'los {n} leads que registró Meta', umbral: 'CONV_FORMULARIO' },
  { k: 'leadsCRM', label: 'Leads en el CRM', nota: 'Leads de Meta que ya están en el CRM', verbo: 'llegaron al CRM', base: 'los {n} leads que llegaron al CRM' },
  { k: 'contactados', label: 'Contactados', nota: 'Con al menos una gestión del vendedor', verbo: 'fueron contactados por un vendedor', base: 'los {n} contactados' },
  { k: 'cotizados', label: 'Cotizados', nota: 'Recibieron una cotización', verbo: 'recibieron cotización', base: 'los {n} cotizados', umbral: 'TASA_LEAD_COTIZACION' },
  { k: 'visitasRealizadas', label: 'Visita presencial', nota: 'Fueron a ver la unidad', verbo: 'fueron a ver la unidad', base: 'las {n} personas que visitaron', umbral: 'TASA_COTIZACION_VISITA' },
  { k: 'ventas', label: 'Ventas', nota: null, verbo: 'compraron', base: 'las {n} ventas' },
]

/** "x de cada N": N = potencia de 10 (desde 100) más chica con la que x ≥ 1. Devuelve null sin base. */
function deCada(valor, base, N = null) {
  if (!base) return null
  const r = valor / base
  if (N == null) {
    N = 100
    if (valor > 0) while (r * N < 1 && N < 1e7) N *= 10
  }
  return { x: Math.round(r * N), N }
}

/** mejor | peor | igual comparando dos tasas (mayor es mejor en todo el embudo) */
function tendencia(tasa, tasaAnt) {
  if (tasa == null || tasaAnt == null) return null
  if (tasaAnt === 0) return tasa > 0 ? 'mejor' : 'igual'
  const rel = (tasa - tasaAnt) / tasaAnt
  if (Math.abs(rel) < TOLERANCIA_IGUAL) return 'igual'
  return rel > 0 ? 'mejor' : 'peor'
}

/**
 * Arma los pasos del embudo.
 * @param t         totales del período (impresiones, clicsEnlace, leadsMeta, leadsCRM, contactados, cotizados,
 *                  visitasRealizadas, ventas, ufVendidas, semaforos{CLAVE: verde|amarillo|rojo|muestra|null})
 * @param tAnt      mismos conteos del período anterior de igual duración (o null)
 * @param umbrales  filas de rrss_umbrales (para minMuestra)
 */
function armarEmbudo(t, tAnt = null, umbrales = []) {
  const umbralDe = (clave) => umbrales.find(u => u.clave === clave) || null
  return PASOS.map((p, i) => {
    const valor = Number(t[p.k] || 0)
    const paso = { k: p.k, label: p.label, nota: p.k === 'ventas' ? `${num(t.ufVendidas, 1)} UF` : p.nota, valor }
    if (i === 0) return paso
    const prev = PASOS[i - 1]
    const base = Number(t[prev.k] || 0)
    const umbral = p.umbral ? umbralDe(p.umbral) : null
    const minMuestra = umbral?.minMuestra || MIN_MUESTRA_DEFECTO
    paso.base = base
    paso.tasa = base ? Math.round((valor / base) * 1000) / 10 : null
    paso.muestraChica = base < minMuestra
    paso.semaforo = p.umbral ? (paso.muestraChica ? 'muestra' : (t.semaforos?.[p.umbral] ?? null)) : null
    const dc = deCada(valor, base)
    paso.texto = dc ? `${num(dc.x)} de cada ${num(dc.N)} ${p.verbo}` : null
    paso.tooltip = base
      ? `De ${prev.base.replace('{n}', num(base))}, ${num(valor)} ${p.verbo} = ${paso.tasa == null ? '—' : num(paso.tasa, paso.tasa < 1 ? 2 : 1) + '%'}.`
      : `Sin ${prev.label.toLowerCase()} en el período.`
    // Comparación con el período anterior (misma base N para que se lea de corrido)
    paso.comparacion = null
    if (!paso.muestraChica && tAnt && dc) {
      const baseAnt = Number(tAnt[prev.k] || 0), valorAnt = Number(tAnt[p.k] || 0)
      if (baseAnt >= minMuestra) {
        const tasaAnt = Math.round((valorAnt / baseAnt) * 1000) / 10
        const dcAnt = deCada(valorAnt, baseAnt, dc.N)
        paso.comparacion = { tendencia: tendencia(paso.tasa, tasaAnt), tasaAnterior: tasaAnt, textoAnterior: `antes ${num(dcAnt.x)} de cada ${num(dcAnt.N)}` }
      }
    }
    return paso
  })
}

module.exports = { armarEmbudo, deCada, tendencia, PASOS, MIN_MUESTRA_DEFECTO, TOLERANCIA_IGUAL }
