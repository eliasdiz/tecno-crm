import Anthropic from '@anthropic-ai/sdk'
import { GoogleGenAI } from '@google/genai'

// Capa única sobre el proveedor de IA (Gemini o Claude, según AI_PROVIDER).
// Dos operaciones:
//   runAgent()    conversación con herramientas (Agente A)
//   extractJson() sacar datos estructurados de texto o imagen
//                 (listas de proveedores, comprobantes de pago)

export const PROVIDER = process.env.AI_PROVIDER === 'anthropic' ? 'anthropic' : 'gemini'
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash'
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'
const MAX_TOKENS = 2048

const cache = globalThis

function geminiClient() {
  if (!process.env.GOOGLE_API_KEY) throw new Error('Define GOOGLE_API_KEY en .env.local')
  cache.geminiClient ||= new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY })
  return cache.geminiClient
}

// Gemini responde 503/429 o se queda colgado cuando está saturado. Se prueba
// una cadena de modelos: el principal (GEMINI_MODEL) y luego los de respaldo
// (GEMINI_FALLBACK_MODEL, separados por coma). Cada modelo tiene pocos
// reintentos y un tiempo máximo, para no dejar al cliente esperando minutos.
// (El SDK de Anthropic ya reintenta solo.)
const GEMINI_FALLBACK_MODELS = (process.env.GEMINI_FALLBACK_MODEL || '')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean)
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 30000)
const RETRYABLE = [429, 500, 503, 'TIMEOUT']

function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`Gemini no respondió en ${ms} ms`), { status: 'TIMEOUT' })), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function withRetry(fn, attempts) {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (error) {
      const status = error?.status ?? error?.code
      if (i >= attempts - 1 || !RETRYABLE.includes(status) || status === 'TIMEOUT') throw error
      const wait = 1200 * 2 ** i + Math.random() * 400
      console.warn(`[llm] Gemini ${status}, reintento ${i + 1} en ${Math.round(wait)} ms`)
      await new Promise((r) => setTimeout(r, wait))
    }
  }
}

function gemini() {
  const client = geminiClient()
  return {
    models: {
      generateContent: async (params, { timeoutMs = GEMINI_TIMEOUT_MS } = {}) => {
        const chain = [params.model, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== params.model)]
        for (let i = 0; ; i++) {
          const model = chain[i]
          const last = i === chain.length - 1
          try {
            return await withRetry(
              () => withTimeout(client.models.generateContent({ ...params, model }), timeoutMs),
              last ? 3 : 2,
            )
          } catch (error) {
            const status = error?.status ?? error?.code
            if (last || !RETRYABLE.includes(status)) throw error
            console.warn(`[llm] ${model} saturado (${status}), uso ${chain[i + 1]}`)
          }
        }
      },
    },
  }
}

function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Define ANTHROPIC_API_KEY en .env.local')
  cache.anthropicClient ||= new Anthropic()
  return cache.anthropicClient
}

// Ambos proveedores exigen que la conversación empiece por el usuario y que
// los turnos se alternen; el historial guardado puede no cumplirlo (mensajes
// proactivos del bot, varios mensajes seguidos del cliente).
export function normalizeHistory(messages) {
  const out = []
  for (const m of messages) {
    const role = m.role === 'assistant' ? 'assistant' : 'user'
    const content = String(m.content ?? '').trim()
    if (!content) continue
    const last = out[out.length - 1]
    if (last && last.role === role) last.content += `\n${content}`
    else out.push({ role, content })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  return out
}

/**
 * @param {object} p
 * @param {string} p.system
 * @param {{role:'user'|'assistant', content:string}[]} p.messages
 * @param {{name:string, description:string, parameters:object}[]} p.tools
 * @param {(name:string, input:object) => Promise<object>} p.runTool
 * @returns {Promise<string>} texto final para el cliente
 */
export async function runAgent({ system, messages, tools = [], runTool, maxRounds = 6 }) {
  const history = normalizeHistory(messages)
  if (history.length === 0) return ''
  return PROVIDER === 'anthropic'
    ? runAnthropic({ system, history, tools, runTool, maxRounds })
    : runGemini({ system, history, tools, runTool, maxRounds })
}

// A veces el modelo escribe como texto los argumentos de una herramienta
// ({"puntaje": 55, ...}). Eso nunca debe llegarle al cliente.
const NARRATION =
  /^(por ahora,?\s*|ahora\s*|primero,?\s*)?(registrar[ée]|voy a (registrar|consultar|buscar|guardar|anotar|verificar en el sistema)|consultar[ée] (el sistema|la herramienta|las listas)|guardar[ée]|anotar[ée]|(he )?registrad[oa])/i

export function stripToolEcho(text) {
  return String(text ?? '')
    .split(/\n{2,}/)
    .filter((block) => {
      const t = block.trim().replace(/^```(?:json)?|```$/g, '').trim()
      // Restos de un bloque de código: "text", "json", "tool_code" solos.
      if (/^(text|json|tool_code|python|code)$/i.test(t)) return false
      // El modelo narra lo que hace con las herramientas ("*Por ahora, registraré tu interés.*").
      if (NARRATION.test(t.replace(/^[*_]+/, ''))) return false
      if (!/^[{[]/.test(t)) return true
      try {
        JSON.parse(t)
        return false
      } catch {
        return !/"(puntaje|resumen|senales|motivo|producto|valor|tipo|modelo)"\s*:/.test(t)
      }
    })
    .join('\n\n')
    .trim()
}

async function runGemini({ system, history, tools, runTool, maxRounds }) {
  const contents = history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))
  const config = { systemInstruction: system, maxOutputTokens: MAX_TOKENS }
  if (tools.length) {
    config.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parametersJsonSchema: t.parameters,
        })),
      },
    ]
  }

  // Gemini a veces escribe la respuesta en la misma vuelta en que llama una
  // herramienta y después devuelve vacío: se junta el texto de todas las vueltas.
  const said = []
  for (let round = 0; round <= maxRounds; round++) {
    const last = round === maxRounds
    if (last) {
      // Se acabaron las vueltas o no dijo nada: se le pide la respuesta sin herramientas.
      contents.push({ role: 'user', parts: [{ text: '(Sistema) Escribe ahora tu respuesta al cliente.' }] })
    }
    const response = await gemini().models.generateContent({
      model: GEMINI_MODEL,
      config: last && tools.length ? { ...config, toolConfig: { functionCallingConfig: { mode: 'NONE' } } } : config,
      contents,
    })
    const parts = response.candidates?.[0]?.content?.parts ?? []
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall)
    const text = parts
      .filter((p) => p.text && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim()
    if (stripToolEcho(text)) said.push(stripToolEcho(text))
    if (calls.length === 0 || last) {
      if (said.length || last) return said.join('\n\n')
      contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] })
      round = maxRounds - 1 // la próxima vuelta es la de "escribe tu respuesta"
      continue
    }

    // El turno del modelo va intacto (con sus firmas de razonamiento).
    contents.push({ role: 'model', parts })
    const responses = []
    for (const call of calls) {
      const result = await safeRunTool(runTool, call.name, call.args ?? {})
      responses.push({
        functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: result },
      })
    }
    contents.push({ role: 'user', parts: responses })
  }
  return said.join('\n\n')
}

async function runAnthropic({ system, history, tools, runTool, maxRounds }) {
  const messages = history.map((m) => ({ role: m.role, content: m.content }))
  const toolDefs = tools.length
    ? tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
    : undefined

  const said = []
  for (let round = 0; round <= maxRounds; round++) {
    const last = round === maxRounds
    if (last) messages.push({ role: 'user', content: '(Sistema) Escribe ahora tu respuesta al cliente.' })
    const message = await anthropic().messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: MAX_TOKENS,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: toolDefs,
      ...(last && toolDefs ? { tool_choice: { type: 'none' } } : {}),
      messages,
    })
    const text = message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim()
    if (stripToolEcho(text)) said.push(stripToolEcho(text))
    const toolUses = message.content.filter((b) => b.type === 'tool_use')
    if (message.stop_reason === 'refusal') return ''
    if (toolUses.length === 0 || message.stop_reason === 'max_tokens' || last) {
      if (said.length || last) return said.join('\n\n')
      messages.push({ role: 'assistant', content: message.content.length ? message.content : [{ type: 'text', text: '…' }] })
      round = maxRounds - 1
      continue
    }

    messages.push({ role: 'assistant', content: message.content })
    const results = []
    for (const use of toolUses) {
      const result = await safeRunTool(runTool, use.name, use.input ?? {})
      results.push({
        type: 'tool_result',
        tool_use_id: use.id,
        content: JSON.stringify(result),
        is_error: Boolean(result.error),
      })
    }
    messages.push({ role: 'user', content: results })
  }
  return said.join('\n\n')
}

async function safeRunTool(runTool, name, input) {
  try {
    return (await runTool(name, input)) ?? { ok: true }
  } catch (error) {
    console.error(`[tool ${name}]`, error)
    return { error: 'La herramienta falló. Sigue la conversación sin inventar datos.' }
  }
}

/**
 * Extrae JSON que cumple `schema` a partir de texto y/o una imagen.
 * @param {{instruction:string, text?:string, image?:{mimeType:string, data:string}, schema:object}} p
 */
// `long`: listas grandes de proveedores (más tokens de salida y más tiempo).
export async function extractJson({ instruction, text = '', image, schema, long = false }) {
  if (PROVIDER === 'anthropic') {
    const content = []
    if (image) {
      const type = image.mimeType === 'application/pdf' ? 'document' : 'image'
      content.push({ type, source: { type: 'base64', media_type: image.mimeType, data: image.data } })
    }
    content.push({ type: 'text', text: text || '(sin texto)' })
    const message = await anthropic().messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: long ? 16000 : 4096,
      system: instruction,
      tools: [{ name: 'resultado', description: 'Devuelve los datos extraídos.', input_schema: schema }],
      tool_choice: { type: 'tool', name: 'resultado' },
      messages: [{ role: 'user', content }],
    })
    return message.content.find((b) => b.type === 'tool_use')?.input ?? null
  }

  const parts = [{ text: text || '(sin texto)' }]
  if (image) parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } })
  // El esquema va en las instrucciones y no como responseJsonSchema: con esquema
  // forzado, gemini-3-flash-preview se queda colgado hasta el timeout (probado
  // 2026-12-16: 120 s por mensaje; sin esquema, ~3 s).
  const response = await gemini().models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction: `${instruction}\n\nResponde SOLO con un objeto JSON que cumpla este JSON Schema (mismos nombres de campo):\n${JSON.stringify(schema)}`,
      responseMimeType: 'application/json',
      maxOutputTokens: long ? 32768 : 8192,
    },
  }, long ? { timeoutMs: Math.max(GEMINI_TIMEOUT_MS, 120000) } : undefined)
  try {
    return JSON.parse(response.text)
  } catch {
    console.error('[extractJson] respuesta no es JSON:', response.text?.slice(0, 300))
    return null
  }
}
