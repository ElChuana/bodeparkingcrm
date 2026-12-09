// Cliente de chat con herramientas (tool calling) para APIs compatibles con OpenAI.
// Sirve para Groq (default), Gemini (endpoint /v1beta/openai), Cerebras, OpenRouter…
// Se cambia de proveedor solo con variables de entorno:
//   ASISTENTE_LLM_URL    default https://api.groq.com/openai/v1/chat/completions
//   ASISTENTE_LLM_MODEL  default "qwen/qwen3.8-27b,openai/gpt-oss-20b": lista en orden; si uno
//                        agota su cuota diaria se usa el siguiente. No se usa la 120b para no
//                        comerle la cuota a la clasificación de llamadas de Marcela (lib/groq.js).
//   ASISTENTE_LLM_KEY    default GROQ_API_KEY

const sleep = ms => new Promise(r => setTimeout(r, ms))

function config() {
  return {
    url: process.env.ASISTENTE_LLM_URL || 'https://api.groq.com/openai/v1/chat/completions',
    modelos: String(process.env.ASISTENTE_LLM_MODEL || 'qwen/qwen3.8-27b,openai/gpt-oss-20b').split(',').map(m => m.trim()).filter(Boolean),
    key: process.env.ASISTENTE_LLM_KEY || process.env.GROQ_API_KEY,
  }
}

/**
 * Una vuelta del modelo. Devuelve el `message` de la respuesta
 * ({ content, tool_calls? }) y el uso de tokens.
 */
// Modelos que agotaron su cuota diaria (se reintentan al día siguiente)
const agotados = new Map()

async function chat({ messages, tools, temperature = 0.2, maxTokens = 1800 }) {
  const { url, modelos, key } = config()
  if (!key) throw new Error('Falta la API key del LLM (ASISTENTE_LLM_KEY o GROQ_API_KEY)')
  const hoy = new Date().toISOString().slice(0, 10)
  const disponibles = modelos.filter(m => agotados.get(m) !== hoy)
  let ultimoError
  for (const model of (disponibles.length ? disponibles : modelos)) {
    try {
      return await chatModelo({ url, model, key, messages, tools, temperature, maxTokens })
    } catch (err) {
      ultimoError = err
      if (!err.limite) throw err
      if (err.diario) agotados.set(model, hoy)
      console.warn(`[LLM] ${model} sin cuota (${err.diario ? 'diaria' : 'por minuto'}), pruebo el siguiente`)
    }
  }
  throw ultimoError
}

async function chatModelo({ url, model, key, messages, tools, temperature, maxTokens }) {
  const body = { model, messages, temperature, max_tokens: maxTokens, ...(tools?.length ? { tools, tool_choice: 'auto' } : {}) }
  // Plan gratis de Groq: 8.000 tokens por minuto por modelo. Si se pasa, Groq
  // dice cuánto esperar: se espera hasta ~40 s en total antes de rendirse.
  let esperado = 0
  for (let intento = 0; intento < 4; intento++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    })
    if (res.status === 429) {
      const t = await res.text()
      const m = t.match(/try again in (?:(\d+)m)?([\d.]+)(m?s)/)
      const espera = m ? Math.ceil((+(m[1] || 0)) * 60 + parseFloat(m[2]) / (m[3] === 'ms' ? 1000 : 1)) + 1 : 10
      const diario = /per day|TPD|RPD/i.test(t)
      if (diario || esperado + espera > 40) throw Object.assign(new Error('Límite de uso de la IA alcanzado; intenta en un rato.'), { limite: true, diario })
      esperado += espera
      await sleep(espera * 1000)
      continue
    }
    if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const data = await res.json()
    return { message: data?.choices?.[0]?.message || {}, uso: data?.usage || null, model }
  }
  throw Object.assign(new Error('Límite de uso de la IA alcanzado; intenta en un rato.'), { limite: true })
}

module.exports = { chat, config }
