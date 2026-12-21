// Confirmación con el proveedor (el "segundo agente").
//
// Cuando el precio más barato para lo que pide un cliente tiene dudas (no dice
// si es nuevo o usado, es usado sin dato de batería, o es mucho más barato que
// los demás), antes de dárselo al cliente se le pregunta al proveedor por
// WhatsApp, desde el mismo número que lee las listas (el del dueño).
//
// Flujo: lookupPrice crea la consulta (`supplierQueries`, estado "pendiente")
// → worker/proveedores.js la envía con cuidado (horario, pausas, tope diario)
// → el proveedor responde → la IA interpreta la respuesta y la guarda en el
// precio (`prices.confirmation`) → el agente le responde a cada cliente que
// estaba esperando. Si no responde a tiempo, el agente le da otra opción al
// cliente y se avisa al encargado.

import { getDb } from '../db.js'
import { extractJson } from '../llm.js'
import { bogotaParts, normalizeCondition } from '../util.js'

// Una confirmación vale estas horas; después se vuelve a preguntar.
export const CONFIRMATION_VALID_HOURS = 6
// Una promo "muy barata": cuesta menos de este factor de la siguiente opción.
const CHEAP_FACTOR = 0.85
// Respuestas que llegan tarde (ya vencida la espera) se aceptan hasta estas horas.
const LATE_ANSWER_HOURS = 3

export function confirmationIsFresh(price, now = new Date()) {
  const at = price?.confirmation?.at
  return Boolean(at && now - new Date(at) < CONFIRMATION_VALID_HOURS * 3600000)
}

/**
 * Motivos para confirmar `offer` antes de cotizarla ([] = se puede cotizar).
 * `offers` = todas las opciones del producto, de la más barata a la más cara.
 */
export function needsConfirmation(offer, offers = [], wanted = {}, now = new Date()) {
  // El precio que dio el encargado ya está confirmado.
  if (!offer || offer.source === 'encargado' || confirmationIsFresh(offer, now)) return []
  const reasons = []
  const estado = normalizeCondition(offer.estado)
  if (!estado) reasons.push('estado')
  if ((estado || normalizeCondition(wanted.estado)) === 'usado' && !/bater|%/i.test(offer.descripcion ?? '')) {
    reasons.push('bateria')
  }
  const next = offers.find((o) => String(o._id ?? o.key) !== String(offer._id ?? offer.key) && o.cost > 0)
  if (next && offer.cost < next.cost * CHEAP_FACTOR) reasons.push('precio')
  return reasons
}

/** ¿Se pueden enviar consultas ahora? (horario de Bogotá de la tienda). */
export function withinQueryHours(settings, date = new Date()) {
  const hour = Math.floor(bogotaParts(date).minutes / 60)
  return hour >= Number(settings.consultaHoraInicio) && hour < Number(settings.consultaHoraFin)
}

/**
 * Crea (o reutiliza) la consulta al proveedor de `offer` y anota al cliente
 * para avisarle. Devuelve la consulta, o null si el proveedor no tiene número.
 */
export async function requestConfirmation(storeId, { offer, reasons, customerPhone }) {
  const db = await getDb()
  const supplier = await db.collection('suppliers').findOne({ _id: offer.supplierId, storeId })
  if (!supplier?.phone || !supplier.active) return null
  const open = await db
    .collection('supplierQueries')
    .findOneAndUpdate(
      { storeId, priceId: offer._id, status: { $in: ['pendiente', 'enviando', 'enviada'] } },
      { $addToSet: { customers: customerPhone } },
      { returnDocument: 'after' },
    )
  if (open) return open
  const doc = {
    storeId,
    supplierId: supplier._id,
    supplierName: supplier.name,
    supplierPhone: supplier.phone,
    priceId: offer._id,
    product: {
      marca: offer.marca ?? '',
      modelo: offer.modelo,
      capacidad: offer.capacidad ?? '',
      estado: offer.estado ?? '',
      color: offer.color ?? '',
    },
    cost: offer.cost,
    reasons,
    customers: [customerPhone],
    status: 'pendiente', // pendiente → enviada → respondida | sin_respuesta | no_enviada
    createdAt: new Date(),
  }
  const { insertedId } = await db.collection('supplierQueries').insertOne(doc)
  return { _id: insertedId, ...doc }
}

// ── Mensaje al proveedor ──────────────────────────────────────────────

// "1.700" como escriben los mayoristas (miles de pesos).
export function shortPrice(cost) {
  return Math.round(Number(cost) / 1000).toLocaleString('es-CO')
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** Pregunta con redacción variada (`variant` rota la plantilla). */
export function composeQuestion(query, { contactName = '', variant = 0, date = new Date() } = {}) {
  const hour = Math.floor(bogotaParts(date).minutes / 60)
  const greet = hour < 12 ? 'buenos días' : 'buenas tardes'
  const name = contactName.trim()
  const hola = name ? `hola ${name}` : 'hola'
  // Como lo escriben los mayoristas: "iPhone 15 Pro Max 256" (sin "gb").
  const capacity = String(query.product.capacidad ?? '').replace(/gb$/i, '').replace(/tb$/i, 'TB')
  const product = [query.product.modelo, capacity].filter(Boolean).join(' ')
  const price = shortPrice(query.cost)
  const asks = []
  if (query.reasons.includes('estado')) asks.push('¿Es nuevo o usado?')
  if (query.reasons.includes('bateria')) asks.push(asks.length ? '¿Y cómo está de batería?' : '¿Cómo está de batería?')
  const extra = asks.length ? ` ${asks.join(' ')}` : ''
  const templates = [
    `${cap(hola)}, ${greet}. ¿Todavía tienes el ${product} a ${price}?${extra}`,
    `${cap(hola)}, ¿cómo vas? Una pregunta, el ${product} que tienes a ${price}, ¿sigue disponible?${extra}`,
    `${cap(greet)}${name ? ` ${name}` : ''}. ¿Me confirmas si aún hay ${product} en ${price}?${extra}`,
    `${cap(hola)}, ¿el ${product} de ${price} todavía está?${extra}`,
  ]
  return templates[Math.abs(variant) % templates.length]
}

// ── Respuesta del proveedor ───────────────────────────────────────────

const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    respondeConsulta: {
      type: 'boolean',
      description: 'true solo si responden sobre ESE equipo: si lo tiene, su estado, batería o precio (aunque sea en parte)',
    },
    disponible: { type: ['boolean', 'null'], description: 'null si no lo dice' },
    estado: { type: 'string', enum: ['nuevo', 'usado', ''] },
    bateria: { type: 'string', description: 'Ej. "85%". Vacío si no lo dice' },
    detalles: { type: 'string', description: 'Condiciones que afectan la venta: detalles físicos, garantía, caja, versión, unidades' },
    precio: { type: ['number', 'null'], description: 'Solo si el proveedor dice un precio distinto al preguntado (número completo); si no, null' },
  },
  required: ['respondeConsulta', 'disponible', 'estado', 'bateria', 'detalles', 'precio'],
}

const ANSWER_INSTRUCTION = `Le preguntamos por WhatsApp a un proveedor mayorista de celulares de Medellín por un equipo. Lee sus mensajes de respuesta y extrae lo que dice.
- "sí", "hay", "dale", "listo" → disponible=true. "no", "ya no", "se fue", "agotado", "vendido" → disponible=false.
- "sellado", "en caja", "nuevo" → nuevo. "usado", "exhibición", "como nuevo", "con detalle", "batería X%" → usado.
- Precios en pesos colombianos: "1.700" o "1700" = 1.700.000; "1'650" = 1.650.000; "1.6" = 1.600.000.
- Si los mensajes no responden sobre ese equipo (hablan de otros modelos, de lo que llega mañana, saludos, una lista general), respondeConsulta=false.
- precio: solo si el proveedor dice un valor distinto al que le preguntamos. Si confirma el mismo o no dice precio, null.
- No inventes datos: lo que no diga queda vacío o null.`

export async function interpretAnswer(query, question, replies) {
  return extractJson({
    instruction: ANSWER_INSTRUCTION,
    text: `Pregunta que le hicimos: "${question}"\nEquipo: ${[query.product.modelo, query.product.capacidad].join(' ')} a ${query.cost} pesos\n\nSus respuestas:\n${replies.map((r) => `- ${r}`).join('\n')}`,
    schema: ANSWER_SCHEMA,
  })
}

/** Guarda lo que confirmó el proveedor en el precio. */
export async function applyConfirmation(query, answer) {
  const db = await getDb()
  const now = new Date()
  const price = await db.collection('prices').findOne({ _id: query.priceId })
  if (!price) return null
  const newCost = answer.precio && answer.precio > 1000 && Math.round(answer.precio) !== price.cost ? Math.round(answer.precio) : null
  // Otras opciones del mismo producto (otro color, otro precio). Se preguntó por la de `query.cost`.
  const others = (price.variants ?? []).filter((v) => v.cost !== query.cost)
  if (answer.disponible === false && others.length) {
    // Se acabó esa opción, pero quedan las demás: pasa a la siguiente más barata.
    const next = { ...others[0], variants: others.length > 1 ? others : [] }
    await db.collection('prices').updateOne({ _id: price._id }, { $set: next, $unset: { confirmation: '' } })
    return { ...price, ...next, confirmation: undefined }
  }
  const set = {
    confirmation: {
      cost: newCost ?? query.cost,
      at: now,
      disponible: answer.disponible,
      estado: answer.estado || '',
      bateria: answer.bateria || '',
      detalles: answer.detalles || '',
      precio: newCost,
    },
  }
  if (answer.disponible === false) set.available = false
  if (newCost && newCost !== price.cost) {
    set.cost = newCost
    if (price.variants?.length) {
      set.variants = price.variants
        .map((v) => (v.cost === query.cost ? { ...v, cost: newCost } : v))
        .sort((a, b) => a.cost - b.cost)
      set.cost = set.variants[0].cost
    }
    await db.collection('priceHistory').insertOne({
      storeId: price.storeId,
      supplierId: price.supplierId,
      supplierName: price.supplierName,
      key: price.key,
      previousCost: price.cost,
      newCost,
      source: 'consulta',
      at: now,
    })
  }
  await db.collection('prices').updateOne({ _id: price._id }, { $set: set })
  return { ...price, ...set }
}

/** Consulta abierta (o vencida hace poco) a la que puede estar respondiendo este proveedor. */
export async function openQueryFromSupplier(storeId, supplierPhone, now = new Date()) {
  const db = await getDb()
  return db.collection('supplierQueries').findOne(
    {
      storeId,
      supplierPhone,
      $or: [
        { status: 'enviada' },
        { status: 'sin_respuesta', sentAt: { $gte: new Date(now - LATE_ANSWER_HOURS * 3600000) } },
      ],
    },
    { sort: { sentAt: -1 } },
  )
}

/** ¿La respuesta trae algo útil? (si no, se sigue esperando). */
export function answerHasData(answer) {
  return Boolean(answer?.respondeConsulta && (answer.disponible != null || answer.estado || answer.bateria || answer.precio))
}

/** Texto para el panel y para la nota interna del agente. */
export function describeAnswer(answer) {
  if (answer.disponible === false) return 'ya no lo tiene'
  return [
    answer.disponible ? 'sí lo tiene' : '',
    answer.estado,
    answer.bateria ? `batería ${answer.bateria}` : '',
    answer.detalles,
    answer.precio ? 'cambió el precio' : '',
  ]
    .filter(Boolean)
    .join(', ')
}

export async function listRecentQueries(storeId, { limit = 30 } = {}) {
  const db = await getDb()
  return db.collection('supplierQueries').find({ storeId }).sort({ createdAt: -1 }).limit(limit).toArray()
}
