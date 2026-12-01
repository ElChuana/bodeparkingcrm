// Llama a los leads NUEVOS que entraron fuera del horario de llamadas
// (o cuya llamada inmediata no partió). Ver lib/autollamada.js.
const { autollamarLead, leadsPendientes, dentroDeHorario, reintentarNoContesta } = require('../lib/autollamada')

let corriendo = false

async function autollamadas() {
  const directo = dentroDeHorario(new Date(), 'directo')
  const recontacto = dentroDeHorario(new Date(), 'recontacto')
  if (process.env.VOZ_AUTOLLAMADA !== 'on' || (!directo && !recontacto) || corriendo) return
  corriendo = true
  try {
    // Llamada 1 (horario directo). Pocas por vuelta y espaciadas: el plan de ElevenLabs limita llamadas simultáneas
    if (directo) {
      for (const { id } of await leadsPendientes(3)) {
        console.log('[Autollamadas job]', id, await autollamarLead(id))
        await new Promise(r => setTimeout(r, 60_000))
      }
    }
    // Intentos 2 y 3 de los que no contestaron (horario de recontacto; lo valida reintentarNoContesta)
    for (const linea of await reintentarNoContesta(2)) console.log('[Autollamadas job] reintento', linea)
  } catch (err) {
    console.error('[Autollamadas job]', err)
  } finally {
    corriendo = false
  }
}

module.exports = { autollamadas }
