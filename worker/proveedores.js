// Lector de listas de proveedores. Se vincula por QR al WhatsApp donde los
// proveedores mandan sus listas (el de Andrés) y cada hora lee los chats de
// los proveedores registrados en el panel. SOLO LEE: no envía mensajes, no
// marca chats como leídos y no toca ningún otro chat.
//
//   npm run proveedores -- --store la-manzana            lee cada PRICE_SYNC_MINUTES (60)
//   npm run proveedores -- --store la-manzana --once     lee una vez y se cierra (cron del sistema)
//
// Una sesión por tienda (.wwebjs_auth/session-listas-<storeId>), distinta a
// la del bot: normalmente es el WhatsApp del dueño.

import pkg from 'whatsapp-web.js'
import qrcode from 'qrcode-terminal'
import { getDb } from '../src/lib/db.js'
import { normalizePhone } from '../src/lib/util.js'
import { listSuppliers } from '../src/lib/crm/prices.js'
import {
  FIRST_SYNC_HOURS,
  ingestSupplierMessages,
  recordSyncRun,
} from '../src/lib/crm/priceLists.js'
import { storeIdFromArgs, watchStore } from './store.js'

const { Client, LocalAuth } = pkg

const STORE_ID = storeIdFromArgs()
const current = await watchStore(STORE_ID)
const ONCE = process.argv.includes('--once')
const EVERY_MIN = Number(process.env.PRICE_SYNC_MINUTES || 60)
const FETCH_LIMIT = 100
const MEDIA_TYPES = new Set(['image', 'document'])

const log = (...args) => console.log(new Date().toLocaleTimeString('es-CO'), ...args)

const client = new Client({
  authStrategy: new LocalAuth({ clientId: `listas-${STORE_ID}` }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  },
})

// Teléfono de un chat individual. Los chats nuevos de WhatsApp pueden venir
// con id "@lid" (sin número): ahí se pregunta al contacto.
async function chatPhone(chat) {
  if (chat.isGroup) return null
  if (chat.id.server === 'c.us') return normalizePhone(chat.id.user)
  try {
    const contact = await chat.getContact()
    return normalizePhone(contact.number)
  } catch {
    return null
  }
}

function toPlain(msg) {
  const hasImage = msg.hasMedia && MEDIA_TYPES.has(msg.type)
  return {
    id: msg.id._serialized,
    at: new Date(msg.timestamp * 1000),
    // En fotos y documentos el texto es el pie de foto.
    text: msg.type === 'chat' ? msg.body : msg._data?.caption ?? '',
    hasImage,
    fromMe: msg.fromMe,
  }
}

async function downloadMedia(msg) {
  const media = await msg.downloadMedia().catch(() => null)
  if (!media?.data) return null
  const mimeType = media.mimetype.split(';')[0]
  // La IA lee fotos y PDF. Excel u otros formatos quedan como "no_soportado".
  if (!/^image\/|^application\/pdf$/.test(mimeType)) return null
  return { mimeType, data: media.data }
}

let running = false

async function syncAll(reason) {
  if (running) return
  running = true
  const startedAt = new Date()
  const results = []
  try {
    const suppliers = await listSuppliers(STORE_ID, { onlyActive: true })
    if (!suppliers.length) {
      log('ℹ️  No hay proveedores activos en el panel: nada que leer.')
      return
    }
    const byPhone = new Map(suppliers.map((s) => [s.phone, s]))

    // Solo los chats con actividad desde la última lectura de cada proveedor.
    const oldest = Math.min(
      ...suppliers.map((s) => new Date(s.sync?.lastMessageAt ?? Date.now() - FIRST_SYNC_HOURS * 3600000).getTime()),
    )
    const chats = (await client.getChats()).filter((c) => !c.isGroup && c.timestamp * 1000 > oldest)

    const found = new Set()
    for (const chat of chats) {
      const phone = await chatPhone(chat)
      const supplier = phone && byPhone.get(phone)
      if (!supplier) continue
      found.add(supplier.phone)
      try {
        const raw = await chat.fetchMessages({ limit: FETCH_LIMIT })
        const byId = new Map(raw.map((m) => [m.id._serialized, m]))
        const summary = await ingestSupplierMessages(supplier, raw.map(toPlain), {
          loadMedia: (id) => (byId.has(id) ? downloadMedia(byId.get(id)) : null),
        })
        results.push({ supplierId: supplier._id, name: supplier.name, ...summary })
        if (summary.leidos || summary.errores) {
          log(
            `📦 ${supplier.name}: ${summary.leidos} mensaje(s), ${summary.precios} precio(s)` +
              `${summary.cambios ? `, ${summary.cambios} cambiaron` : ''}${summary.errores ? `, ${summary.errores} con error` : ''}`,
          )
        }
      } catch (error) {
        results.push({ supplierId: supplier._id, name: supplier.name, error: error.message })
        console.error(`[proveedor ${supplier.name}]`, error)
      }
    }

    // Los que no escribieron desde la última vez igual quedan con la hora de revisión.
    const db = await getDb()
    const quiet = suppliers.filter((s) => !found.has(s.phone)).map((s) => s._id)
    if (quiet.length) await db.collection('suppliers').updateMany({ _id: { $in: quiet } }, { $set: { 'sync.lastRunAt': new Date() } })

    const totals = results.reduce((t, r) => ({ precios: t.precios + (r.precios ?? 0), cambios: t.cambios + (r.cambios ?? 0) }), { precios: 0, cambios: 0 })
    log(`✅ Lectura terminada (${reason}): ${found.size}/${suppliers.length} proveedores con mensajes nuevos, ${totals.precios} precios, ${totals.cambios} cambios`)
  } catch (error) {
    console.error('[sync]', error)
    results.push({ error: error.message })
  } finally {
    await recordSyncRun(STORE_ID, { startedAt, finishedAt: new Date(), reason, results }).catch(() => {})
    running = false
  }
}

client.on('qr', (qr) => {
  console.log('\n📱 Escanea con el WhatsApp donde llegan las listas de los proveedores:')
  console.log('   WhatsApp → Dispositivos vinculados → Vincular un dispositivo\n')
  qrcode.generate(qr, { small: true })
})
client.on('authenticated', () => log('🔐 Sesión autenticada'))
client.on('auth_failure', (m) => log('❌ Falló la autenticación:', m))
client.on('disconnected', (reason) => log('❌ WhatsApp desconectado:', reason))

client.on('ready', async () => {
  log(`✅ Lector de listas de ${current.store.name} listo. ${ONCE ? 'Una sola lectura.' : `Lee cada ${EVERY_MIN} min.`}`)
  // WhatsApp Web termina de cargar el historial unos segundos después de "ready".
  await new Promise((r) => setTimeout(r, 8000))
  await syncAll('arranque')
  if (ONCE) return shutdown()
  setInterval(() => syncAll('programada'), EVERY_MIN * 60000)
})

async function shutdown() {
  log('Cerrando…')
  try {
    await client.destroy()
  } finally {
    process.exit(0)
  }
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

async function main() {
  await getDb()
  await client.initialize()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
