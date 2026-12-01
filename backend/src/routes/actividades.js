const express = require('express')
const router = express.Router()
const { listarTodas, listarPendientes } = require('../controllers/actividadesController')
const { autenticar } = require('../middleware/auth')

router.use(autenticar)

router.get('/pendientes', listarPendientes)
router.get('/', listarTodas)

module.exports = router
