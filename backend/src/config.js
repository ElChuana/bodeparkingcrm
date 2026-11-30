// Configuración compartida del backend

// Vendedor fallback para leads/reuniones que llegan sin vendedor asignado
// (Felix Betancourtt, JEFE_VENTAS). Sobreescribible por entorno.
const VENDEDOR_FALLBACK_ID = Number(process.env.VENDEDOR_FALLBACK_ID || 8)

// Nombre de la API Key del agente de voz (ElevenLabs). Es la única que puede
// usar /api/public/voz/inicio (busca un contacto por teléfono).
const VOZ_API_KEY_NOMBRE = process.env.VOZ_API_KEY_NOMBRE || 'ElevenLabs Lucía'

module.exports = { VENDEDOR_FALLBACK_ID, VOZ_API_KEY_NOMBRE }
