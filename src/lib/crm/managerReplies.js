import { getDb } from '../db.js'
import { extractJson } from '../llm.js'
import { getSettings } from './settings.js'
import { upsertPrice } from './prices.js'
import { RELAY_TYPES } from './messaging.js'
import { appendMessage } from './leads.js'
import { describeProduct, formatCOP, isWebId, salePrice } from '../util.js'

// El encargado responde un aviso desde su WhatsApp (el que está en la
// configuración de la tienda) y el agente se lo pasa al cliente. Así no
// necesita tener el WhatsApp de la tienda en su celular.
//
// Cada aviso sale por `outbox` con meta.alert = { type, phone, product } y,
// al enviarse, el worker guarda el id del mensaje (waId / waKey). Si el
// encargado cita el aviso, se sabe de qué cliente habla. Si no lo cita y hay
// un solo aviso pendiente reciente, se usa ese; si hay varios, se le pide que
// cite el que quiere responder.
//
// Si el aviso era "sin_precio" y la respuesta trae un valor, ese valor queda
// como precio AL CLIENTE de ese producto (columna "Encargado" en Precios),
// vigente lo mismo que una lista (precioVigenteHoras).

const UNQUOTED_WINDOW_MS = 3 * 3600000

/** Aviso al que responde el encargado. { alert } o { problem: texto para el encargado }. */
export async function findRepliedAlert(storeId, managerPhone, { quotedKey } = {}) {
  const db = await getDb()
  const base = { storeId, to: managerPhone, status: 'enviado', 'meta.alert.phone': { $exists: true } }
  if (quotedKey) {
    const quoted = await db.collection('outbox').findOne({ ...base, $or: [{ waKey: quotedKey }, { waId: quotedKey }] })
    if (quoted) return { alert: quoted }
    return { problem: 'Ese mensaje no es un aviso de un cliente. Responde citando el aviso del cliente.' }
  }
  const pending = await db
    .collection('outbox')
    .find({ ...base, 'meta.alert.answeredAt': null, sentAt: { $gte: new Date(Date.now() - UNQUOTED_WINDOW_MS) } })
    .sort({ sentAt: -1 })
    .limit(5)
    .toArray()
  const relayable = pending.filter((a) => RELAY_TYPES.has(a.meta.alert.type))
  const clients = new Set(relayable.map((a) => a.meta.alert.phone))
  if (clients.size === 1) return { alert: relayable[0] }
  if (clients.size > 1) {
    return { problem: `Tienes avisos de ${clients.size} clientes pendientes. Responde citando el aviso del cliente (desliza el mensaje a la derecha).` }
  }
  return { problem: 'No tengo avisos pendientes para responder. Para contestarle a un cliente, responde citando su aviso.' }
}

const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    precio: { type: ['number', 'null'], description: 'Precio para el cliente en pesos, entero. null si no dice un valor.' },
    disponible: { type: ['boolean', 'null'], description: 'false si dice que no hay / agotado; true si hay; null si no lo dice.' },
    color: { type: 'string', description: 'Colores que menciona, separados por coma. Vacío si no dice.' },
  },
  required: ['precio', 'disponible', 'color'],
}

/** Saca precio/disponibilidad/color de lo que escribió el encargado. */
export async function parseManagerReply(text, product) {
  const parsed = await extractJson({
    instruction:
      'El encargado de una tienda de celulares en Colombia responde por WhatsApp sobre un producto que pidió un cliente. ' +
      'Extrae solo lo que dice; no inventes. "1.890", "1890" o "1,89" en contexto de celulares son $1.890.000. "1.8" o "1,8 millones" = 1800000.',
    text: `Producto: ${describeProduct(product || {}) || '(no se sabe)'}\nRespuesta del encargado: ${text}`,
    schema: REPLY_SCHEMA,
  }).catch(() => null)
  return {
    precio: Number.isFinite(parsed?.precio) && parsed.precio >= 10000 ? Math.round(parsed.precio) : null,
    disponible: typeof parsed?.disponible === 'boolean' ? parsed.disponible : null,
    color: typeof parsed?.color === 'string' ? parsed.color.trim() : '',
  }
}

// Costo que, con el margen de la tienda, da exactamente `price` al cliente
// (para que se compare y se ordene igual que los precios de las listas).
export function costForSalePrice(price, settings) {
  const byPct = price / (1 + Number(settings.margenPct || 0) / 100)
  const byMin = price - Number(settings.margenMinimo || 0)
  return Math.max(0, Math.floor(Math.min(byPct, byMin)))
}

export const managerSupplier = (storeId) => ({ _id: `encargado:${storeId}`, storeId, name: 'Encargado' })

/** Guarda el precio que dio el encargado. Devuelve el precio al cliente guardado o null. */
export async function saveManagerPrice(storeId, product, { precio, disponible, color }) {
  if (!product?.modelo || (precio == null && disponible !== false)) return null
  const settings = await getSettings(storeId)
  const supplier = managerSupplier(storeId)
  const cost = precio == null ? null : costForSalePrice(precio, settings)
  const result = await upsertPrice(
    supplier,
    {
      marca: product.marca,
      modelo: product.modelo,
      capacidad: product.capacidad,
      estado: product.estado,
      color: color || product.color || '',
      descripcion: '',
      precio: cost,
      disponible: disponible !== false && cost != null,
    },
    'encargado',
  )
  if (!result) return null
  const db = await getDb()
  await db
    .collection('prices')
    .updateOne({ supplierId: supplier._id, key: result.price.key }, precio == null ? { $unset: { customerPrice: '' } } : { $set: { customerPrice: precio } })
  return precio
}

/**
 * Lo que escribió el encargado → nota para el agente y respuesta para el encargado.
 * Devuelve { problem } si no se sabe a qué cliente va, o
 * { customerPhone, note, ack } para que el worker retome al cliente.
 */
export async function prepareManagerReply(storeId, managerPhone, { text = '', mediaCount = 0, quotedKey }) {
  const found = await findRepliedAlert(storeId, managerPhone, { quotedKey })
  if (found.problem) return { problem: found.problem }
  const { alert } = found.alert.meta
  if (!RELAY_TYPES.has(alert.type)) {
    return { problem: 'Los pagos y pedidos se confirman en el panel → Pagos. Ese mensaje no se lo pasé al cliente.' }
  }
  const db = await getDb()
  await db.collection('outbox').updateOne({ _id: found.alert._id }, { $set: { 'meta.alert.answeredAt': new Date() } })

  let saved = null
  let parsed = { precio: null, disponible: null, color: '' }
  if (alert.type === 'sin_precio' && alert.product && text.trim()) {
    parsed = await parseManagerReply(text, alert.product)
    saved = await saveManagerPrice(storeId, alert.product, parsed)
  }

  const about = alert.product ? ` sobre ${describeProduct(alert.product)}` : ''
  const files = mediaCount ? `Al cliente ya le llegaron ${mediaCount} foto(s)/archivo(s) que mandó el encargado. ` : ''
  const said = text.trim()
    ? `El encargado respondió${about}: "${text.trim()}". Pásale esa información al cliente con tus palabras, como si fuera tuya, y sigue con la venta. `
    : `Dile algo corto sobre lo que le llegó${about} (sin describir lo que no sabes) y sigue con la venta. `
  const note =
    files +
    said +
    (parsed.precio != null ? `${formatCOP(parsed.precio)} es el precio para el cliente: úsalo tal cual. ` : '') +
    'No le digas que se lo preguntaste a nadie.'

  const who = isWebId(alert.phone) ? 'al cliente del chat web' : `a +${alert.phone}`
  const settings = saved != null ? await getSettings(storeId) : null
  const ack = [
    `✅ ${mediaCount ? `Le pasé ${mediaCount} archivo(s)${text.trim() ? ' y tu mensaje' : ''}` : 'Se lo paso'} ${who}.`,
    saved != null
      ? `Guardé ${formatCOP(saved)} como precio de ${describeProduct(alert.product)} por ${settings.precioVigenteHoras} h (Precios → columna "Encargado").`
      : parsed.disponible === false && alert.product
        ? `Quedó ${describeProduct(alert.product)} como agotado.`
        : '',
  ]
    .filter(Boolean)
    .join('\n')
  return { customerPhone: alert.phone, note, ack }
}

/** Precio al cliente de una oferta (el del encargado va tal cual). */
export function offerSalePrice(offer, settings) {
  return offer.customerPrice ?? salePrice(offer.cost, settings)
}

/** Deja en el historial del cliente que le llegaron archivos del encargado (el panel y el agente lo ven). */
export async function recordForwardedMedia(storeId, phone, count) {
  if (!count) return
  await appendMessage(storeId, phone, 'assistant', `[Se enviaron ${count} foto(s)/archivo(s) del encargado]`, { by: 'humano' })
}
