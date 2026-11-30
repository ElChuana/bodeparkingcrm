const express = require('express')
const router = express.Router()
const { autenticar, autorizar } = require('../middleware/auth')
const { dashboard } = require('../controllers/vozDashboardController')

// Dashboard del agente de voz Marcela (solo gerencia/jefatura)
router.use(autenticar)
router.use(autorizar('GERENTE', 'JEFE_VENTAS'))
router.get('/dashboard', dashboard)

module.exports = router
