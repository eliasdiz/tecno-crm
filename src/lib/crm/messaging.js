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

// Aviso al encargado: en el panel y, si la tienda tiene encargado, por WhatsApp.
export async function notifyManager(storeId, { type, phone, text, ref }) {
  await createAlert(storeId, { type, phone, text, ref })
  const store = await getStore(storeId)
  if (store?.whatsapp.managerPhone) {
    await queueMessage(storeId, store.whatsapp.managerPhone, text, { kind: 'encargado' })
  }
}
