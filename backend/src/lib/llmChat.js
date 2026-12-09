// Cliente de chat con herramientas (tool calling) para APIs compatibles con OpenAI.
// Sirve para Groq (default), Gemini (endpoint /v1beta/openai), Cerebras, OpenRouter…
// Se cambia de proveedor solo con variables de entorno:
//   ASISTENTE_LLM_URL    default https://api.groq.com/openai/v1/chat/completions
//   ASISTENTE_LLM_MODEL  default "qwen/qwen3.8-27b,openai/gpt-oss-20b": lista en orden; si uno
//                        agota su cuota diaria se usa el siguiente. No se usa la 120b para no
//                        comerle la cuota a la clasificación de llamadas de Marcela (lib/groq.js).
//   ASISTENTE_LLM_KEY    default GROQ_API_KEY
// Si el principal no es Groq, Groq queda de respaldo automático.
// Producción (dic-2026): Cloudflare Workers AI @cf/zai-org/glm-4.7-flash (gratis
// 10.000 neurons/día ≈ 140 preguntas; no entrena con los datos).

const sleep = ms => new Promise(r => setTimeout(r, ms))

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODELOS = 'qwen/qwen3.8-27b,openai/gpt-oss-20b'
const lista = (v) => String(v || '').split(',').map(m => m.trim()).filter(Boolean)

// Proveedores en orden. El principal sale de ASISTENTE_LLM_*; si no es Groq,
// Groq queda de respaldo automático (más lento, pero gratis y ya configurado).
function proveedores() {
  const url = process.env.ASISTENTE_LLM_URL || GROQ_URL
  const lista1 = [{ nombre: url.includes('groq.com') ? 'groq' : new URL(url).hostname, url,
    modelos: lista(process.env.ASISTENTE_LLM_MODEL || GROQ_MODELOS), key: process.env.ASISTENTE_LLM_KEY || process.env.GROQ_API_KEY }]
  if (!url.includes('groq.com') && process.env.GROQ_API_KEY) {
    lista1.push({ nombre: 'groq (respaldo)', url: GROQ_URL, modelos: lista(GROQ_MODELOS), key: process.env.GROQ_API_KEY })
  }
  return lista1.filter(p => p.key && p.modelos.length)
}
const config = () => proveedores()[0] || {}

// Modelos que agotaron su cuota diaria (se reintentan al día siguiente)
const agotados = new Map()

/**
 * Una vuelta del modelo. Devuelve el `message` de la respuesta
 * ({ content, tool_calls? }), el uso de tokens y qué modelo respondió.
 * Recorre proveedores y modelos en orden: si uno falla (cuota, caída, error 5xx)
 * pasa al siguiente. Errores de petición inválida (400) no se reintentan.
 */
async function chat({ messages, tools, temperature = 0.2, maxTokens = 1800 }) {
  const provs = proveedores()
  if (!provs.length) throw new Error('Falta la API key del LLM (ASISTENTE_LLM_KEY o GROQ_API_KEY)')
  const hoy = new Date().toISOString().slice(0, 10)
  let ultimoError
  for (const prov of provs) {
    const disponibles = prov.modelos.filter(m => agotados.get(m) !== hoy)
    for (const model of (disponibles.length ? disponibles : prov.modelos)) {
      try {
        return await chatModelo({ url: prov.url, model, key: prov.key, messages, tools, temperature, maxTokens })
      } catch (err) {
        ultimoError = err
        if (err.status === 400) throw err
        if (err.diario) agotados.set(model, hoy)
        console.warn(`[LLM] ${prov.nombre} ${model} falló (${err.message.slice(0, 120)}), pruebo el siguiente`)
      }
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
    if (!res.ok) throw Object.assign(new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`), { status: res.status })
    const data = await res.json()
    return { message: data?.choices?.[0]?.message || {}, uso: data?.usage || null, model }
  }
  throw Object.assign(new Error('Límite de uso de la IA alcanzado; intenta en un rato.'), { limite: true })
}

module.exports = { chat, config, proveedores }
