const { test } = require('node:test')
const assert = require('node:assert')
const { tiposPorInteres, filasInfo, resumenWhatsapp, correoInfo, normalizarCorreo } = require('../src/lib/infoCliente')
const { cuerpoPlantillaInfo } = require('../src/lib/whatsapp')

const DISP = {
  ok: true, valorUF: 41566,
  edificios: [
    { edificio: 'Plus', comuna: 'Estación Central', direccion: 'Conde Del Maule 4325', unidades: [{ tipo: 'BODEGA', disponibles: 3, m2: { min: 6, max: 10 }, precioUF: { min: 168, max: 265 }, precioCLP: { min: 6980000, max: 11020000 } }] },
    { edificio: 'Froilán', comuna: 'La Florida', direccion: 'Froilán Roa 5780', unidades: [{ tipo: 'BODEGA', disponibles: 6, m2: { min: 3, max: 4 }, precioUF: { min: 108, max: 145 }, precioCLP: { min: 4490000, max: 6030000 } }] },
    { edificio: 'SR', comuna: 'Santiago', direccion: 'Av. Santa Rosa 250', unidades: [{ tipo: 'ESTACIONAMIENTO', disponibles: 2, m2: { min: 13, max: 13 }, precioUF: { min: 421, max: 422 }, precioCLP: { min: 17500000, max: 17540000 } }] },
  ],
}

test('tiposPorInteres', () => {
  assert.deepStrictEqual(tiposPorInteres('bodega'), ['BODEGA'])
  assert.deepStrictEqual(tiposPorInteres('ESTACIONAMIENTO'), ['ESTACIONAMIENTO'])
  assert.deepStrictEqual(tiposPorInteres('ambos'), ['BODEGA', 'ESTACIONAMIENTO'])
  assert.deepStrictEqual(tiposPorInteres(''), ['BODEGA', 'ESTACIONAMIENTO'])
})

test('filasInfo filtra por interés y ordena por precio', () => {
  const f = filasInfo(DISP, 'bodega')
  assert.deepStrictEqual(f.map(x => x.comuna), ['La Florida', 'Estación Central'])
  assert.strictEqual(filasInfo(DISP, 'ambos').length, 3)
})

test('resumenWhatsapp: una línea, sin saltos', () => {
  const r = resumenWhatsapp(filasInfo(DISP, 'ambos'))
  assert.ok(!/[\n\t]/.test(r))
  assert.match(r, /Bodegas: La Florida, Froilán Roa 5780: \$4\.490\.000 a \$6\.030\.000/)
  assert.match(r, /Estacionamientos: Santiago, Av\. Santa Rosa 250/)
})

test('correoInfo: no habla de arriendo ni rentabilidad, escapa HTML y menciona la reunión', () => {
  const { html, asunto } = correoInfo({ nombre: 'CIRO <b>DIAZ</b>', filas: filasInfo(DISP, 'ambos'), reunion: 'viernes 18 de diciembre a las 17:00' })
  assert.match(asunto, /BodeParking/)
  assert.ok(!/arriend|rentab/i.test(html))
  assert.ok(!html.includes('<b>DIAZ'))
  assert.match(html, /Hola Ciro/)
  assert.match(html, /viernes 18 de diciembre a las 17:00/)
  assert.match(html, /Santa Rosa 250/)
})

test('correoInfo sin stock', () => {
  const { html } = correoInfo({ nombre: 'Ana', filas: [], reunion: null })
  assert.match(html, /no tenemos unidades disponibles/)
})

test('normalizarCorreo: dictado por voz', () => {
  assert.strictEqual(normalizarCorreo('Ciro.Diaz@Gmail.com'), 'ciro.diaz@gmail.com')
  assert.strictEqual(normalizarCorreo('ciro punto diaz arroba gmail punto com'), 'ciro.diaz@gmail.com')
  assert.strictEqual(normalizarCorreo('ciro arroba gmail'), null)
  assert.strictEqual(normalizarCorreo(''), null)
})

test('cuerpoPlantillaInfo: nombre y resumen como parámetros', () => {
  process.env.WHATSAPP_PLANTILLA_INFO = 'info_bodeparking'
  process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID = '1442564638949026'
  const b = cuerpoPlantillaInfo({ contacto: { nombre: 'PATRICIA', telefono: '+56987654321' }, lead: {}, resumen: 'Bodegas: X' })
  assert.strictEqual(b.template_name, 'info_bodeparking')
  assert.strictEqual(b.whatsapp_user_id, '56987654321')
  assert.deepStrictEqual(b.template_params[0].parameters.map(p => p.text), ['Patricia', 'Bodegas: X'])
})
