import dns from 'node:dns'
import { MongoClient } from 'mongodb'

// Conexión a MongoDB compartida por el panel (Next) y los workers.
// Multi-tienda: todo documento de negocio lleva `storeId` y toda consulta lo
// filtra. Colecciones:
//   stores          tiendas (_id = storeId): negocio, catálogo, landing, WhatsApp
//   users           usuarios del panel (superadmin, dueno, vendedor)
//   leads           un documento por tienda + teléfono: conversación, puntaje, etapa
//   suppliers       proveedores (nombre, teléfono y/o canal de WhatsApp, categorías)
//   waChannels      canales que sigue el WhatsApp del lector (_id = '<storeId>:<canal>')
//   prices          último precio de cada producto por proveedor
//   priceHistory    cada cambio de precio (antes → después)
//   supplierMessages  mensajes de proveedores ya leídos (lista, repetido, error…)
//   priceSyncRuns   cada lectura de listas (worker/proveedores.js)
//   priceMisses     preguntas de clientes sin precio en las listas
//   orders          pedidos y su pago (transferencia + verificaciones)
//   outbox          mensajes de WhatsApp por enviar (el worker de la tienda los manda)
//   alerts          avisos para el encargado en el panel
//   settings        configuración editable (_id = storeId)
//   counters        secuencias (_id = 'orders:<storeId>')
//   storeAssets     imágenes de marca (_id = '<storeId>:logo'), ver storeAssets.js
//   receiptFiles    comprobantes de pago (_id = '<storeId>:<archivo>'), ver agents/receipts.js
//   waLinks         los dos WhatsApp de cada tienda (_id = '<storeId>:precios|ventas'), ver crm/whatsappLinks.js

const globalCache = globalThis

function applyDnsWorkaround() {
  const servers = process.env.MONGODB_DNS_SERVERS?.split(',').map((s) => s.trim()).filter(Boolean)
  if (servers?.length) {
    dns.setServers(servers)
    dns.promises.setServers(servers)
  }
}

// Se aplica al cargar el módulo y otra vez antes de cada intento de conexión:
// en `next dev` la primera conexión en frío fallaba con querySrv ECONNREFUSED.
applyDnsWorkaround()

// Índices de la versión de una sola tienda: chocan con varias tiendas.
const LEGACY_INDEXES = [
  ['leads', 'phone_1'],
  ['suppliers', 'phone_1'],
  // Antes el teléfono era obligatorio; ahora puede ir vacío si el proveedor tiene canal.
  ['suppliers', 'storeId_1_phone_1'],
  ['orders', 'code_1'],
  ['orders', 'phone_1_createdAt_-1'],
  ['outbox', 'status_1_notBefore_1'],
  ['alerts', 'read_1_createdAt_-1'],
  ['leads', 'lastMessageAt_-1'],
  ['prices', 'key_1_updatedAt_-1'],
  ['priceHistory', 'key_1_at_-1'],
  ['supplierMessages', 'at_-1'],
  ['priceSyncRuns', 'startedAt_-1'],
  ['priceMisses', 'phone_1_key_1_at_-1'],
  ['priceMisses', 'at_-1'],
]

async function ensureIndexes(db) {
  await Promise.all(
    LEGACY_INDEXES.map(([col, name]) => db.collection(col).dropIndex(name).catch(() => {})),
  )
  await Promise.all([
    db.collection('stores').createIndex({ domains: 1 }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('users').createIndex({ storeId: 1, role: 1 }),
    db.collection('leads').createIndex({ storeId: 1, phone: 1 }, { unique: true }),
    db.collection('leads').createIndex({ storeId: 1, lastMessageAt: -1 }),
    db.collection('leads').createIndex({ storeId: 1, pendingReply: 1, botPausedUntil: 1 }),
    db.collection('suppliers').createIndex(
      { storeId: 1, phone: 1 },
      { unique: true, name: 'storeId_phone_unico', partialFilterExpression: { phone: { $type: 'string', $gt: '' } } },
    ),
    db.collection('suppliers').createIndex(
      { storeId: 1, channelId: 1 },
      { unique: true, name: 'storeId_channel_unico', partialFilterExpression: { channelId: { $type: 'string' } } },
    ),
    db.collection('waChannels').createIndex({ storeId: 1, name: 1 }),
    db.collection('prices').createIndex({ supplierId: 1, key: 1 }, { unique: true }),
    db.collection('prices').createIndex({ storeId: 1, updatedAt: -1 }),
    db.collection('priceHistory').createIndex({ storeId: 1, at: -1 }),
    db.collection('supplierMessages').createIndex({ waId: 1 }, { unique: true }),
    db.collection('supplierMessages').createIndex({ supplierId: 1, fingerprint: 1, at: -1 }),
    db.collection('priceSyncRuns').createIndex({ storeId: 1, startedAt: -1 }),
    db.collection('priceMisses').createIndex({ storeId: 1, phone: 1, key: 1, at: -1 }),
    db.collection('priceMisses').createIndex({ storeId: 1, at: -1 }),
    db.collection('orders').createIndex({ storeId: 1, code: 1 }, { unique: true }),
    db.collection('orders').createIndex({ storeId: 1, phone: 1, createdAt: -1 }),
    db.collection('outbox').createIndex({ storeId: 1, status: 1, notBefore: 1 }),
    db.collection('alerts').createIndex({ storeId: 1, read: 1, createdAt: -1 }),
  ])
}

async function connect() {
  if (!process.env.MONGODB_URI) throw new Error('Define MONGODB_URI en .env.local')
  let client
  for (let attempt = 1; ; attempt++) {
    applyDnsWorkaround()
    client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
    try {
      await client.connect()
      break
    } catch (error) {
      await client.close().catch(() => {})
      if (attempt >= 3 || error?.syscall !== 'querySrv') throw error
      await new Promise((r) => setTimeout(r, 500 * attempt))
    }
  }
  const db = client.db(process.env.MONGODB_DB || 'tecno-crm')
  await ensureIndexes(db)
  return db
}

export async function getDb() {
  if (!globalCache.tecnoDb) {
    globalCache.tecnoDb = connect().catch((error) => {
      globalCache.tecnoDb = null
      throw error
    })
  }
  return globalCache.tecnoDb
}

export async function nextSequence(name) {
  // name = 'orders:<storeId>': cada tienda numera sus pedidos desde 1.
  const db = await getDb()
  const res = await db
    .collection('counters')
    .findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' })
  return res.seq
}
