import { ObjectId } from 'mongodb'
import { getDb } from '../db.js'
import { expandVariants, normalizePhone, productKey, productMatches, normalizeCapacity, normalizeCondition } from '../util.js'

// ── Proveedores ──────────────────────────────────────────────────────

function oid(id, what = 'registro') {
  if (!ObjectId.isValid(id)) throw new Error(`${what} inválido`)
  return new ObjectId(id)
}

export async function listSuppliers(storeId, { onlyActive = false } = {}) {
  if (!storeId) throw new Error('listSuppliers: falta storeId')
  const db = await getDb()
  return db
    .collection('suppliers')
    .find(onlyActive ? { storeId, active: true } : { storeId })
    .sort({ name: 1 })
    .toArray()
}

export async function findSupplierByPhone(storeId, phone) {
  const db = await getDb()
  return db.collection('suppliers').findOne({ storeId, phone: normalizePhone(phone) })
}

/**
 * Un proveedor manda sus listas por chat (`phone`), por su canal de WhatsApp
 * (`channelId`, ej. "120363…@newsletter") o por los dos. Hace falta al menos uno.
 */
export async function saveSupplier(storeId, { id, name, contactName = '', phone, channelId, channelName, categories = [], active = true, notes = '' }) {
  if (!storeId) throw new Error('saveSupplier: falta storeId')
  const db = await getDb()
  const doc = {
    storeId,
    name: String(name ?? '').trim(),
    // Cómo saludarlo cuando se le pregunta por un equipo ("Hola Juan…").
    contactName: String(contactName ?? '').trim().slice(0, 40),
    phone: normalizePhone(phone ?? ''),
    channelId: /^\d+@newsletter$/.test(String(channelId ?? '')) ? String(channelId) : null,
    channelName: '',
    categories: categories.map((c) => String(c).trim().toLowerCase()).filter(Boolean),
    active: Boolean(active),
    notes: String(notes ?? ''),
    updatedAt: new Date(),
  }
  doc.channelName = doc.channelId ? String(channelName ?? '').trim().slice(0, 120) : ''
  if (!doc.name) throw new Error('El nombre es obligatorio')
  if (!doc.phone && !doc.channelId) throw new Error('Pon el WhatsApp del proveedor, su canal o los dos')
  if (doc.phone && doc.phone.length < 10) throw new Error('El WhatsApp no parece un número válido')
  try {
    if (id) {
      const res = await db.collection('suppliers').updateOne({ _id: oid(id, 'Proveedor'), storeId }, { $set: doc })
      if (!res.matchedCount) throw new Error('Proveedor no encontrado')
      return id
    }
    const { insertedId } = await db.collection('suppliers').insertOne({ ...doc, createdAt: new Date() })
    return insertedId
  } catch (error) {
    if (error?.code === 11000) {
      throw new Error(/channelId/.test(error.message) ? 'Ese canal ya está asignado a otro proveedor' : 'Ya tienes un proveedor con ese número')
    }
    throw error
  }
}

export async function deleteSupplier(storeId, id) {
  const db = await getDb()
  // No se borra: se desactiva para conservar su historial de precios.
  await db.collection('suppliers').updateOne({ _id: oid(id, 'Proveedor'), storeId }, { $set: { active: false } })
}

// ── Canales de WhatsApp ──────────────────────────────────────────────
// El lector guarda los canales que sigue el WhatsApp vinculado, para que en el
// panel se elija el del proveedor de una lista (un canal no tiene número).

export async function saveFollowedChannels(storeId, channels) {
  const db = await getDb()
  const now = new Date()
  const ops = channels.map((c) => ({
    updateOne: {
      filter: { _id: `${storeId}:${c.id}` },
      update: { $set: { storeId, channelId: c.id, name: c.name || 'Canal sin nombre', seenAt: now } },
      upsert: true,
    },
  }))
  if (ops.length) await db.collection('waChannels').bulkWrite(ops)
  // Los que ya no sigue desaparecen de la lista.
  await db.collection('waChannels').deleteMany({ storeId, seenAt: { $lt: now } })
}

export async function listFollowedChannels(storeId) {
  const db = await getDb()
  return db.collection('waChannels').find({ storeId }).sort({ name: 1 }).toArray()
}

// ── Precios ──────────────────────────────────────────────────────────

/**
 * Guarda el precio de un ítem de un proveedor. Si ya existía y cambió, deja
 * el cambio en priceHistory. `item.variantes` (ver mergeListItems) son las
 * opciones del mismo producto con otro precio, ej. otro color. Devuelve { price, changed, previous }.
 */
export async function upsertPrice(supplier, item, source = 'respuesta') {
  const db = await getDb()
  const key = productKey(item)
  if (!key) return null
  const now = new Date()
  const cost = item.precio == null ? null : Math.round(Number(item.precio))
  const current = await db.collection('prices').findOne({ supplierId: supplier._id, key })

  const fields = {
    storeId: supplier.storeId,
    supplierId: supplier._id,
    supplierName: supplier.name,
    key,
    marca: item.marca ?? '',
    modelo: item.modelo ?? '',
    capacidad: normalizeCapacity(item.capacidad),
    estado: normalizeCondition(item.estado),
    color: item.color ?? '',
    descripcion: item.descripcion ?? '',
    cost,
    available: item.disponible !== false && cost != null,
    deliveryTime: item.tiempoEntrega ?? '',
    variants: (item.variantes ?? []).map((v) => ({
      cost: Math.round(Number(v.precio)),
      color: v.color ?? '',
      descripcion: v.descripcion ?? '',
      deliveryTime: v.tiempoEntrega ?? '',
    })),
    source,
    updatedAt: now,
  }

  await db.collection('prices').updateOne(
    { supplierId: supplier._id, key },
    { $set: fields, $setOnInsert: { createdAt: now } },
    { upsert: true },
  )

  const changed = Boolean(current && current.cost !== cost)
  if (!current || changed) {
    await db.collection('priceHistory').insertOne({
      storeId: supplier.storeId,
      supplierId: supplier._id,
      supplierName: supplier.name,
      key,
      previousCost: current?.cost ?? null,
      newCost: cost,
      source,
      at: now,
    })
  }
  return { price: fields, changed, previous: current?.cost ?? null }
}

export async function updatePriceManually(storeId, id, { cost, available }) {
  const db = await getDb()
  const price = await db.collection('prices').findOne({ _id: oid(id, 'Precio'), storeId })
  if (!price) throw new Error('Precio no encontrado')
  const newCost = cost === '' || cost == null ? price.cost : Math.round(Number(cost))
  const costChanged = newCost !== price.cost
  await db.collection('prices').updateOne(
    { _id: price._id },
    // Un costo corregido a mano reemplaza el precio al cliente que hubiera dado el encargado.
    { $set: { cost: newCost, available: available ?? price.available, source: 'manual', updatedAt: new Date(), ...(costChanged ? { variants: [] } : {}) }, $unset: { customerPrice: '' } },
  )
  if (costChanged) {
    await db.collection('priceHistory').insertOne({
      storeId,
      supplierId: price.supplierId,
      supplierName: price.supplierName,
      key: price.key,
      previousCost: price.cost,
      newCost,
      source: 'manual',
      at: new Date(),
    })
  }
}

/** Precios disponibles que sirven para `wanted`, del más barato al más caro. */
export async function findOffers(storeId, wanted, { maxAgeHours, since } = {}) {
  if (!storeId) throw new Error('findOffers: falta storeId')
  const db = await getDb()
  const filter = { storeId, available: true, cost: { $ne: null } }
  if (since) filter.updatedAt = { $gte: since }
  else if (maxAgeHours) filter.updatedAt = { $gte: new Date(Date.now() - maxAgeHours * 3600000) }
  const candidates = await db.collection('prices').find(filter).sort({ updatedAt: -1 }).limit(3000).toArray()
  const wantedState = normalizeCondition(wanted.estado)
  return candidates
    .filter((p) => productMatches(wanted, p))
    .flatMap(expandVariants)
    // Si el proveedor ya confirmó el estado (en una lista sin estado), manda ese.
    .filter((p) => !wantedState || !p.confirmation?.estado || normalizeCondition(p.confirmation.estado) === wantedState)
    .sort((a, b) => a.cost - b.cost)
}

export async function listPrices(storeId, { q = '', estado = '', limit = 300 } = {}) {
  const db = await getDb()
  const filter = q ? { storeId, key: { $regex: q.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } } : { storeId }
  if (estado) filter.estado = estado
  return db.collection('prices').find(filter).sort({ updatedAt: -1 }).limit(limit).toArray()
}

export async function listPriceHistory(storeId, { limit = 100 } = {}) {
  const db = await getDb()
  return db.collection('priceHistory').find({ storeId }).sort({ at: -1 }).limit(limit).toArray()
}
