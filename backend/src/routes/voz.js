const express = require('express')
const router = express.Router()
const { autenticar, autorizar } = require('../middleware/auth')
const { dashboard } = require('../controllers/vozDashboardController')
const { llamarManual, estadoLlamadaManual } = require('../lib/autollamada')

router.use(autenticar)

// Dashboard del agente de voz Marcela (gerencia y jefatura)
router.get('/dashboard', autorizar('GERENTE', 'JEFE_VENTAS'), dashboard)

// Botón "Llamar con Marcela" en la ficha del lead — por ahora SOLO gerencia
router.post('/llamar/:leadId', autorizar('GERENTE'), async (req, res) => {
  try {
    const r = await llamarManual(Number(req.params.leadId), req.usuario)
    if (!r.ok) return res.status(r.status || 500).json({ error: r.error })
    res.json(r)
  } catch (err) {
    console.error('[Voz llamar]', err)
    res.status(500).json({ error: 'Error al iniciar la llamada.' })
  }
})

// Estado de la última llamada manual del lead (el botón lo consulta cada pocos segundos)
router.get('/llamada/:leadId', autorizar('GERENTE'), async (req, res) => {
  try {
    res.json(await estadoLlamadaManual(Number(req.params.leadId)))
  } catch (err) {
    console.error('[Voz estado]', err.message)
    res.json({ estado: 'desconocido', mensaje: 'No se pudo consultar ElevenLabs.' })
  }
})

module.exports = router
