// Llama a los leads NUEVOS que entraron fuera del horario de llamadas
// (o cuya llamada inmediata no partió). Ver lib/autollamada.js.
const { autollamarLead, leadsPendientes, dentroDeHorario } = require('../lib/autollamada')

let corriendo = false

async function autollamadas() {
  if (process.env.VOZ_AUTOLLAMADA !== 'on' || !dentroDeHorario() || corriendo) return
  corriendo = true
  try {
    // Pocas por vuelta y espaciadas: el plan de ElevenLabs limita llamadas simultáneas
    for (const { id } of await leadsPendientes(3)) {
      console.log('[Autollamadas job]', id, await autollamarLead(id))
      await new Promise(r => setTimeout(r, 60_000))
    }
  } catch (err) {
    console.error('[Autollamadas job]', err)
  } finally {
    corriendo = false
  }
}

module.exports = { autollamadas }
