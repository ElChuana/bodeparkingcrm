const express = require('express')
const router = express.Router()
const { autenticar } = require('../middleware/auth')
const { soloHabilitados, estado, chat, confirmarPropuesta } = require('../controllers/asistenteController')

router.use(autenticar)
router.get('/estado', estado)
router.post('/chat', soloHabilitados, chat)
router.post('/confirmar', soloHabilitados, confirmarPropuesta)

module.exports = router
