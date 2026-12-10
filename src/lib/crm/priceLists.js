// Listas de precios de proveedores.
//
// Los proveedores le mandan a Andrés por WhatsApp sus listas actualizadas
// (texto, foto, PDF o Excel), por chat o por su canal de WhatsApp. El worker
// `worker/proveedores.js` lee esos chats y canales cada hora y le pasa aquí los mensajes nuevos: cada lista se lee
// con IA y actualiza la tabla `prices` (los cambios quedan en priceHistory).
// No se le escribe nada a ningún proveedor.

import { getDb } from '../db.js'
import { extractJson } from '../llm.js'
import { upsertPrice } from './prices.js'
import { contentFingerprint, selectNewMessages } from '../util.js'

// La primera vez que se lee un proveedor se miran sus mensajes de estas horas.
export const FIRST_SYNC_HOURS = Number(process.env.PRICE_SYNC_LOOKBACK_HOURS || 48)
const MAX_ATTEMPTS = 3

const LIST_SCHEMA = {
  type: 'object',
  properties: {
    sinPrecios: { type: 'boolean', description: 'true si el mensaje no trae ningún precio ni disponibilidad' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          marca: { type: 'string' },
          modelo: { type: 'string', description: 'Modelo sin marca ni capacidad, ej. "iPhone 13 Pro", "Galaxy A55"' },
          capacidad: { type: 'string', description: 'Almacenamiento, ej. "128GB". Vacío si no aplica' },
          estado: { type: 'string', enum: ['nuevo', 'usado', ''] },
          color: { type: 'string' },
          precio: { type: ['number', 'null'], description: 'Precio en pesos colombianos, número entero. null si no hay' },
          disponible: { type: 'boolean' },
          tiempoEntrega: { type: 'string', description: 'Ej. "hoy", "mañana", "2 días". Vacío si no lo dice' },
          descripcion: { type: 'string', description: 'Detalles extra (batería, garantía, versión, eSIM)' },
        },
        required: ['modelo', 'precio', 'disponible'],
      },
    },
  },
  required: ['sinPrecios', 'items'],
}

const LIST_INSTRUCTION = `Eres un asistente que lee las listas de precios que los proveedores mayoristas de tecnología de Medellín (Colombia) mandan por WhatsApp, y extrae cada precio.
Reglas:
- Los precios están en pesos colombianos. Interpreta abreviaturas: "1.250" o "1250" en contexto de celulares = 1.250.000; "1'250.000" = 1250000; "850k" = 850000; "1.2M" = 1200000. Devuelve siempre el número completo.
- Si la lista viene de un Excel, llega como texto: una sección "## Hoja: <nombre>" por hoja y una fila por renglón con las columnas separadas por " | ". La primera fila suele ser el encabezado (modelo, capacidad, precio…) y el nombre de la hoja puede indicar el estado o la marca.
- Las listas suelen venir por secciones con títulos ("📱 NUEVOS", "USADOS", "SAMSUNG", "EXHIBICIÓN"): el título aplica a todos los renglones que siguen hasta el próximo título.
- Un ítem por cada combinación de modelo + capacidad + estado. Si varios colores tienen el mismo precio, un solo ítem. Si un color tiene precio distinto, ítems aparte con su color.
- "Nuevo", "sellado", "en caja" → nuevo. "Usado", "exhibición", "como nuevo", "reacondicionado", "batería 85%" → usado (pon la batería y detalles en descripcion). Si no se sabe, deja estado vacío.
- "Agotado", "no hay", tachado → disponible=false y precio=null.
- Ignora saludos, horarios, condiciones de venta, números de cuenta y publicidad.
- No inventes productos ni precios. Si el mensaje no trae precios, sinPrecios=true e items=[].`

export async function parseList({ text, image }) {
  return extractJson({
    instruction: LIST_INSTRUCTION,
    text: text || '(lista adjunta en imagen o PDF)',
    image,
    schema: LIST_SCHEMA,
    long: true,
  })
}

async function savePrices(supplier, items) {
  let saved = 0
  let changed = 0
  for (const item of items) {
    if (!item?.modelo || String(item.modelo).trim().length < 2) continue
    const result = await upsertPrice(supplier, item, 'lista')
    if (!result) continue
    saved++
    if (result.changed) changed++
  }
  return { saved, changed }
}

/**
 * Lee los mensajes nuevos de un proveedor.
 * `messages`: [{ id, at, text, hasImage, fromMe }] tal como salen del chat.
 * `loadMedia(id)`: descarga el adjunto de un mensaje → { mimeType, data } (foto o
 *   PDF, la IA lo ve), { text } (Excel o CSV ya pasado a texto) o null.
 * Devuelve { leidos, precios, cambios, errores }.
 */
export async function ingestSupplierMessages(supplier, messages, { loadMedia } = {}) {
  const db = await getDb()
  const col = db.collection('supplierMessages')
  const ids = messages.map((m) => m.id).filter(Boolean)
  const done = await col
    .find({ waId: { $in: ids }, $or: [{ status: { $ne: 'error' } }, { attempts: { $gte: MAX_ATTEMPTS } }] })
    .project({ waId: 1 })
    .toArray()

  const after = supplier.sync?.lastMessageAt ?? new Date(Date.now() - FIRST_SYNC_HOURS * 3600000)
  const pending = selectNewMessages(messages, { after, seenIds: new Set(done.map((d) => d.waId)) })
  const summary = { leidos: 0, precios: 0, cambios: 0, errores: 0 }
  let lastOk = null

  for (const msg of pending) {
    const base = { storeId: supplier.storeId, supplierId: supplier._id, supplierName: supplier.name, at: new Date(msg.at), text: String(msg.text ?? '').slice(0, 4000), hasImage: Boolean(msg.hasImage) }
    try {
      let items
      let status = 'leido'
      const media = msg.hasImage ? await loadMedia?.(msg.id) : null
      // Huella del texto (o del Excel) para no releer con IA la misma lista.
      const fingerprint = media?.text
        ? contentFingerprint(media.text)
        : !msg.hasImage && msg.text
          ? contentFingerprint(msg.text)
          : null

      // La misma lista reenviada: no se gasta IA, pero se renuevan los precios
      // (el proveedor los volvió a confirmar).
      const repeated = fingerprint
        ? await col.findOne({ supplierId: supplier._id, fingerprint, status: 'leido' }, { sort: { at: -1 } })
        : null

      if (repeated) {
        items = repeated.parsedItems ?? []
        status = 'repetido'
      } else {
        if (msg.hasImage && !media && !msg.text) {
          await col.updateOne({ waId: msg.id }, { $set: { ...base, status: 'no_soportado', processedAt: new Date() } }, { upsert: true })
          lastOk = msg.at
          continue
        }
        const parsed = media?.text
          ? await parseList({ text: [msg.text, media.text].filter(Boolean).join('\n\n') })
          : await parseList({ text: msg.text, image: media })
        if (!parsed) throw new Error('La IA no devolvió una lista válida')
        items = parsed.sinPrecios ? [] : parsed.items ?? []
        if (!items.length) status = 'sin_precios'
      }

      const { saved, changed } = await savePrices(supplier, items)
      await col.updateOne(
        { waId: msg.id },
        {
          $set: { ...base, fingerprint, status, items: saved, changed, parsedItems: status === 'leido' ? items : [], processedAt: new Date(), error: null },
        },
        { upsert: true },
      )
      summary.leidos++
      summary.precios += saved
      summary.cambios += changed
      lastOk = msg.at
    } catch (error) {
      summary.errores++
      const doc = await col.findOneAndUpdate(
        { waId: msg.id },
        { $set: { ...base, status: 'error', error: error.message, processedAt: new Date() }, $inc: { attempts: 1 } },
        { upsert: true, returnDocument: 'after' },
      )
      // Error pasajero (IA saturada): se para aquí y se reintenta en la próxima
      // pasada. Si ya falló varias veces, se da por perdido y se sigue.
      if ((doc?.attempts ?? 1) < MAX_ATTEMPTS) break
      lastOk = msg.at
    }
  }

  // Avanza el puntero hasta el último mensaje resuelto. Si no había nada que
  // leer (saludos, mensajes tuyos), hasta el último mensaje del proveedor.
  const newestFromSupplier = messages.filter((m) => !m.fromMe).reduce((max, m) => Math.max(max, new Date(m.at).getTime()), 0)
  const pointer = pending.length ? lastOk : newestFromSupplier ? new Date(newestFromSupplier) : null
  await db.collection('suppliers').updateOne(
    { _id: supplier._id },
    {
      $set: {
        'sync.lastRunAt': new Date(),
        ...(pointer && new Date(pointer) > new Date(after) ? { 'sync.lastMessageAt': new Date(pointer) } : {}),
        ...(summary.leidos ? { 'sync.lastListAt': new Date(), 'sync.lastItems': summary.precios } : {}),
      },
    },
  )
  return summary
}

// ── Para el panel ───────────────────────────────────────────────────

export async function recordSyncRun(storeId, run) {
  const db = await getDb()
  await db.collection('priceSyncRuns').insertOne({ storeId, ...run })
}

export async function lastSyncRun(storeId) {
  const db = await getDb()
  return db.collection('priceSyncRuns').findOne({ storeId }, { sort: { startedAt: -1 } })
}
