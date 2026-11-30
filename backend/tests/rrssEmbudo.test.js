const { test } = require('node:test')
const assert = require('node:assert')
const { armarEmbudo, deCada, tendencia } = require('../src/lib/rrssEmbudo')

test('deCada elige la base que deja un entero ≥ 1', () => {
  assert.deepStrictEqual(deCada(236, 3280), { x: 7, N: 100 })
  assert.deepStrictEqual(deCada(3280, 170000), { x: 2, N: 100 })
  assert.deepStrictEqual(deCada(1200, 170000), { x: 7, N: 1000 })
  assert.deepStrictEqual(deCada(1, 25000), { x: 4, N: 100000 })
  assert.deepStrictEqual(deCada(0, 500), { x: 0, N: 100 })
  assert.strictEqual(deCada(5, 0), null)
  assert.deepStrictEqual(deCada(5, 1000, 100), { x: 1, N: 100 }, 'respeta la base pedida')
})

test('tendencia: igual si la diferencia relativa es < 10%', () => {
  assert.strictEqual(tendencia(7.2, 5.0), 'mejor')
  assert.strictEqual(tendencia(5.0, 9.0), 'peor')
  assert.strictEqual(tendencia(7.2, 7.0), 'igual')
  assert.strictEqual(tendencia(1, 0), 'mejor')
  assert.strictEqual(tendencia(0, 0), 'igual')
  assert.strictEqual(tendencia(null, 5), null)
})

const umbrales = [{ clave: 'CONV_FORMULARIO', minMuestra: 100 }, { clave: 'TASA_LEAD_COTIZACION', minMuestra: 30 }]
const t = { impresiones: 170000, clicsEnlace: 3280, leadsMeta: 240, leadsMetaForm: 236, leadsCRM: 230, contactados: 200, cotizados: 20, visitasRealizadas: 3, ventas: 1, ufVendidas: 96.33, semaforos: { CONV_FORMULARIO: 'verde', TASA_LEAD_COTIZACION: 'rojo', CTR_ENLACE: 'amarillo' } }
const tAnt = { impresiones: 150000, clicsEnlace: 3000, leadsMeta: 150, leadsMetaForm: 150, leadsCRM: 148, contactados: 140, cotizados: 20, visitasRealizadas: 4, ventas: 0 }

test('armarEmbudo: textos, semáforo y comparación', () => {
  const e = armarEmbudo(t, tAnt, umbrales)
  assert.strictEqual(e.length, 8)
  assert.strictEqual(e[0].texto, undefined, 'el primer paso no tiene tasa')
  const clics = e[1]
  assert.strictEqual(clics.texto, '2 de cada 100 vieron el anuncio y entraron')
  assert.strictEqual(clics.semaforo, 'amarillo')
  assert.strictEqual(clics.comparacion.textoAnterior, 'antes 2 de cada 100')
  assert.strictEqual(clics.comparacion.tendencia, 'igual')
  const leads = e[2]
  assert.strictEqual(leads.texto, '7 de cada 100 dejaron sus datos')
  assert.strictEqual(leads.tasa, 7.2)
  assert.strictEqual(leads.tooltip, 'De las 3.280 personas que hicieron clic, 236 dejaron sus datos = 7,2%.')
  assert.strictEqual(leads.comparacion.tendencia, 'mejor')
  assert.strictEqual(leads.comparacion.textoAnterior, 'antes 5 de cada 100')
  const crm = e[3]
  assert.strictEqual(crm.semaforo, null, 'paso sin umbral no lleva semáforo')
  assert.strictEqual(crm.texto, '97 de cada 100 llegaron al CRM')
  const cot = e[5]
  assert.strictEqual(cot.semaforo, 'rojo')
  assert.strictEqual(cot.comparacion.tendencia, 'peor')
  const ventas = e[7]
  assert.strictEqual(ventas.nota, '96,3 UF')
  assert.strictEqual(ventas.muestraChica, true, 'base 3 visitas < 20')
  assert.strictEqual(ventas.comparacion, null, 'muestra chica no compara')
})

test('armarEmbudo: muestra chica usa minMuestra del umbral y pisa el semáforo', () => {
  const chico = { ...t, clicsEnlace: 50, leadsMetaForm: 5 }
  const e = armarEmbudo(chico, tAnt, umbrales)
  assert.strictEqual(e[2].muestraChica, true)
  assert.strictEqual(e[2].semaforo, 'muestra')
  assert.strictEqual(e[2].comparacion, null)
})

test('armarEmbudo: sin período anterior no compara; sin base dice por qué', () => {
  const e = armarEmbudo(t, null, umbrales)
  assert.strictEqual(e[2].comparacion, null)
  const vacio = armarEmbudo({ impresiones: 0 }, null, [])
  assert.strictEqual(vacio[1].texto, null)
  assert.strictEqual(vacio[1].tooltip, 'Sin impresiones en el período.')
})
