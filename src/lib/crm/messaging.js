import { getDb } from '../db.js'
import { getStore } from '../stores.js'
import { normalizePhone, isWebId } from '../util.js'

// El panel (Next) y los agentes no hablan con WhatsApp directamente: dejan el
// mensaje en `outbox` y el worker de la tienda lo envía. Así el panel funciona
// aunque el worker esté apagado, y todos los envíos pasan por el mismo filtro
// de modo prueba y el mismo ritmo.

export async function queueMessage(storeId, to, text, { notBefore = new Date(), kind = 'cliente', meta = {} } = {}) {
  if (!storeId) throw new Error('queueMessage: falta storeId')
  const phone = normalizePhone(to)
  if (!phone || !String(text ?? '').trim()) return null
  // El chat web no sale por WhatsApp: el mensaje ya quedó en el historial del
  // lead y el widget lo recoge al consultar.
  if (isWebId(phone)) return null
  const db = await getDb()
  const { insertedId } = await db.collection('outbox').insertOne({
    storeId,
    to: phone,
    text: String(text),
    kind, // cliente | encargado
    meta,
    status: 'pendiente',
    notBefore,
    createdAt: new Date(),
  })
  return insertedId
}

export async function createAlert(storeId, { type, phone = null, text, ref = null }) {
  const db = await getDb()
  await db.collection('alerts').insertOne({ storeId, type, phone, text, ref, read: false, createdAt: new Date() })
}

// Avisos que el encargado puede responder desde su WhatsApp para que el
// agente se lo pase al cliente (ver managerReplies.js). Pagos y pedidos no:
// esos se confirman en el panel.
export const RELAY_TYPES = new Set(['sin_precio', 'compra_a_cliente', 'handoff', 'lead_caliente', 'consulta'])
export const REPLY_HINT = '↩️ Responde a este mensaje (deslízalo a la derecha) y se lo paso al cliente.'

// Aviso al encargado: en el panel y, si la tienda tiene encargado, por WhatsApp.
// `product` va con el aviso para poder guardar el precio si el encargado lo responde.
export async function notifyManager(storeId, { type, phone, text, ref, product = null }) {
  await createAlert(storeId, { type, phone, text, ref })
  const store = await getStore(storeId)
  if (store?.whatsapp.managerPhone) {
    const relay = phone && RELAY_TYPES.has(type)
    await queueMessage(storeId, store.whatsapp.managerPhone, relay ? `${text}\n${REPLY_HINT}` : text, {
      kind: 'encargado',
      meta: phone ? { alert: { type, phone, ref: ref ?? null, product, answeredAt: null } } : {},
    })
  }
}
