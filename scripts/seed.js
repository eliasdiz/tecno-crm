// Arranque de la plataforma (se puede correr varias veces, no duplica nada):
//   npm run seed
//
// 1. Crea el super admin con SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD si no existe.
// 2. Crea la tienda La Tienda de la Manzana (src/config/stores/la-manzana.js)
//    si no existe, con el WhatsApp de prueba de ALLOWED_NUMBERS / MANAGER_PHONE.
// 3. Migra los datos de la versión de una sola tienda: todo documento sin
//    storeId pasa a la-manzana (y settings 'main' → 'la-manzana').

import { getDb } from '../src/lib/db.js'
import { createStore, getStore, cleanWhatsapp } from '../src/lib/stores.js'
import { createUser, findUserByEmail } from '../src/lib/users.js'
import { LA_MANZANA } from '../src/config/stores/la-manzana.js'

const db = await getDb()

// 1 ── Super admin
const email = process.env.SUPERADMIN_EMAIL
const password = process.env.SUPERADMIN_PASSWORD
if (!email || !password) {
  console.log('⚠️  Define SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD en .env.local para crear el super admin.')
} else if (await findUserByEmail(email)) {
  console.log(`✓ Super admin ${email} ya existe`)
} else {
  await createUser({ email, password, name: 'Super admin', role: 'superadmin' })
  console.log(`✓ Super admin ${email} creado`)
}

// 2 ── Tienda de Andrés
const storeId = LA_MANZANA._id
if (await getStore(storeId)) {
  console.log(`✓ Tienda ${storeId} ya existe`)
} else {
  await createStore({
    ...LA_MANZANA,
    active: true,
    whatsapp: cleanWhatsapp({
      testMode: process.env.WA_TEST_MODE !== 'false',
      allowedNumbers: process.env.ALLOWED_NUMBERS ?? '',
      managerPhone: process.env.MANAGER_PHONE ?? '',
      takeoverMinutes: process.env.HUMAN_TAKEOVER_MINUTES ?? 30,
    }),
  })
  console.log(`✓ Tienda ${storeId} creada`)
}

// 3 ── Migración de datos sin tienda
const COLLECTIONS = ['leads', 'suppliers', 'prices', 'priceHistory', 'supplierMessages', 'priceSyncRuns', 'priceMisses', 'orders', 'outbox', 'alerts']
for (const name of COLLECTIONS) {
  const { modifiedCount } = await db.collection(name).updateMany({ storeId: { $exists: false } }, { $set: { storeId } })
  if (modifiedCount) console.log(`  ${name}: ${modifiedCount} documento(s) → ${storeId}`)
}
const legacySettings = await db.collection('settings').findOne({ _id: 'main' })
if (legacySettings && !(await db.collection('settings').findOne({ _id: storeId }))) {
  const { _id, ...rest } = legacySettings
  await db.collection('settings').insertOne({ _id: storeId, ...rest })
  await db.collection('settings').deleteOne({ _id: 'main' })
  console.log(`  settings: main → ${storeId}`)
}
const legacyCounter = await db.collection('counters').findOne({ _id: 'orders' })
if (legacyCounter && !(await db.collection('counters').findOne({ _id: `orders:${storeId}` }))) {
  await db.collection('counters').insertOne({ _id: `orders:${storeId}`, seq: legacyCounter.seq })
  await db.collection('counters').deleteOne({ _id: 'orders' })
  console.log(`  counters: orders → orders:${storeId}`)
}

console.log('Listo.')
process.exit(0)
