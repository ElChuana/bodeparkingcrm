const express = require('express')
const router = express.Router()
const { autenticarApiKey, bloquearSoloEscritura } = require('../middleware/apiKey')
const { logIntegracion } = require('../middleware/logIntegraciones')
const { rateLimit } = require('../middleware/rateLimit')
const { autenticar, autorizar } = require('../middleware/auth')
const {
  crearLead, disponibilidad, webhookWebinar,
  listarKeys, crearKey, desactivarKey, eliminarKey,
} = require('../controllers/publicController')
const { inicio: vozInicio, agendar: vozAgendar, horarios: vozHorarios, rellamada: vozRellamada, enviarInfo: vozEnviarInfo, postLlamada: vozPostLlamada, soloKeyVoz } = require('../controllers/vozController')

// Tope por API Key (o por IP si la key es inválida). Holgado frente al tráfico
// real —decenas de requests/hora— pero corta un flood con la key filtrada.
const limiteEscritura = rateLimit({ max: 60,  ventanaMs: 60_000, nombre: 'public-escritura' })
const limiteLectura   = rateLimit({ max: 120, ventanaMs: 60_000, nombre: 'public-lectura' })

// API pública para integraciones externas (autenticación por API Key)
router.post('/leads',            logIntegracion, autenticarApiKey, limiteEscritura, crearLead)
// GET /leads/:id eliminado por IDOR (2026-07-30) — ver nota en publicController.js
// bloquearSoloEscritura va en TODA ruta de lectura: el flag existía en el
// modelo desde antes pero no estaba cableado a ninguna ruta, así que una key
// marcada "solo escritura" igual podía leer el inventario con precios.
router.get('/disponibilidad',    logIntegracion, autenticarApiKey, bloquearSoloEscritura, limiteLectura, disponibilidad)
router.post('/webhooks/webinar', logIntegracion, autenticarApiKey, limiteEscritura, webhookWebinar)

// Agente de voz Lucía (ElevenLabs). /voz/inicio es lectura (teléfono → primer
// nombre): solo la key del agente. /voz/post-llamada no usa API Key: lo firma
// ElevenLabs con HMAC (ELEVENLABS_WEBHOOK_SECRET).
router.post('/voz/inicio',       logIntegracion, autenticarApiKey, bloquearSoloEscritura, soloKeyVoz, limiteLectura, vozInicio)
router.post('/voz/agendar',      logIntegracion, autenticarApiKey, soloKeyVoz, limiteEscritura, vozAgendar)
router.post('/voz/horarios',     logIntegracion, autenticarApiKey, bloquearSoloEscritura, soloKeyVoz, limiteLectura, vozHorarios)
router.post('/voz/rellamada',    logIntegracion, autenticarApiKey, soloKeyVoz, limiteEscritura, vozRellamada)
router.post('/voz/enviar-info',  logIntegracion, autenticarApiKey, soloKeyVoz, limiteEscritura, vozEnviarInfo)
router.post('/voz/post-llamada', logIntegracion, limiteEscritura, vozPostLlamada)

// Gestión de API Keys (requiere JWT normal, solo gerencia)
router.get('/keys',                  autenticar, autorizar('GERENTE'), listarKeys)
router.post('/keys',                 autenticar, autorizar('GERENTE'), crearKey)
router.put('/keys/:id/desactivar',   autenticar, autorizar('GERENTE'), desactivarKey)
router.delete('/keys/:id',           autenticar, autorizar('GERENTE'), eliminarKey)

module.exports = router
