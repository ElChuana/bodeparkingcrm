const { test } = require('node:test')
const assert = require('node:assert')
const { whatsappUserId, cuerpoPlantilla } = require('../src/lib/whatsapp')

// WhatsApp de Marcela: plantilla de primer contacto
test('whatsappUserId: celular chileno sin "+"; fijo o inválido → null', () => {
  assert.strictEqual(whatsappUserId('+56 9 9332 4677'), '56993324677')
  assert.strictEqual(whatsappUserId('993324677'), '56993324677')
  assert.strictEqual(whatsappUserId('+56 2 3385 7509'), null)
  assert.strictEqual(whatsappUserId(''), null)
})

test('cuerpoPlantilla: nombre en {{1}} y variables del agente sin saludo duplicado', () => {
  process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID = '1442564638949026'
  process.env.ELEVENLABS_AGENT_ID = 'agent_x'
  const b = cuerpoPlantilla({ contacto: { nombre: 'PILAR', apellido: 'SEPULVEDA', telefono: '+56978666678' }, lead: { unidadInteres: { tipo: 'BODEGA' } } })
  assert.strictEqual(b.whatsapp_user_id, '56978666678')
  assert.strictEqual(b.template_name, 'primer_llamada')
  assert.strictEqual(b.template_language_code, 'es_CL')
  assert.deepStrictEqual(b.template_params, [{ type: 'body', parameters: [{ type: 'text', text: 'Pilar' }] }])
  const v = b.conversation_initiation_client_data.dynamic_variables
  assert.strictEqual(v.primer_mensaje, '')
  assert.strictEqual(v.nombre_completo, 'Pilar Sepulveda')
  assert.strictEqual(v.interes_previo, 'BODEGA')
})
