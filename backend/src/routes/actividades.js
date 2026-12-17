const express = require('express')
const router = express.Router()
const { listarTodas, listarPendientes, miDia } = require('../controllers/actividadesController')
const { autenticar } = require('../middleware/auth')

router.use(autenticar)

router.get('/pendientes', listarPendientes)
router.get('/mi-dia', miDia)
router.get('/', listarTodas)

module.exports = router
