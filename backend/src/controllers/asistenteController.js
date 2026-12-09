// Chat "Asistente" del vendedor (piloto Felix). Lógica en lib/asistente.js.
const { habilitado, usuarioParaSimular, vendedoresSimulables, conversar, confirmar } = require('../lib/asistente')

// Límite simple por usuario: 60 mensajes por hora (protege la cuota gratis del LLM)
const usos = new Map()
function dentroDelLimite(usuarioId) {
  const ahora = Date.now()
  const lista = (usos.get(usuarioId) || []).filter(t => ahora - t < 3600_000)
  if (lista.length >= 60) return false
  lista.push(ahora); usos.set(usuarioId, lista)
  return true
}

const soloHabilitados = (req, res, next) =>
  habilitado(req.usuario) ? next() : res.status(403).json({ error: 'El asistente no está habilitado para tu usuario.' })

const estado = async (req, res) => {
  const puedeSimular = req.usuario.rol === 'GERENTE'
  res.json({ habilitado: habilitado(req.usuario), puedeSimular, ...(puedeSimular && { vendedores: await vendedoresSimulables() }) })
}

const chat = async (req, res) => {
  if (!dentroDelLimite(req.usuario.id)) return res.status(429).json({ error: 'Llegaste al límite de mensajes por hora. Intenta en un rato.' })
  const historial = Array.isArray(req.body?.mensajes) ? req.body.mensajes : []
  if (!historial.length) return res.status(400).json({ error: 'mensajes es requerido.' })
  const t0 = Date.now()
  try {
    // Gerencia "viendo como" un vendedor: el asistente responde con los datos de ese vendedor, solo lectura
    const simulado = await usuarioParaSimular(req.usuario, req.body?.comoUsuarioId)
    if (req.body?.comoUsuarioId && !simulado && Number(req.body.comoUsuarioId) !== req.usuario.id) {
      return res.status(403).json({ error: 'No puedes ver el asistente como ese usuario.' })
    }
    const r = simulado
      ? await conversar(simulado, historial, { observador: req.usuario })
      : await conversar(req.usuario, historial)
    console.log(`[Asistente] usuario=${req.usuario.id}${req.body?.comoUsuarioId ? ` como=${req.body.comoUsuarioId}` : ''} ${Date.now() - t0} ms · tokens=${r.tokens} · propuestas=${r.propuestas.length}`)
    delete r.tokens
    res.json(r)
  } catch (err) {
    console.error('[Asistente chat]', err.message)
    res.status(err.limite ? 429 : 502).json({ error: err.limite ? err.message : 'La IA no respondió. Intenta de nuevo.' })
  }
}

const confirmarPropuesta = async (req, res) => {
  try {
    const r = await confirmar(req.usuario, String(req.body?.id || ''), req.body?.aceptar !== false)
    res.status(r.ok ? 200 : 410).json(r)
  } catch (err) {
    console.error('[Asistente confirmar]', err)
    res.status(500).json({ ok: false, error: 'No pude guardar el cambio.' })
  }
}

module.exports = { soloHabilitados, estado, chat, confirmarPropuesta }
