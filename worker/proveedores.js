// Lector de listas de proveedores. Se vincula por QR al WhatsApp donde los
// proveedores mandan sus listas (el de Andrés) y cada hora lee los chats y los
// canales de WhatsApp de los proveedores registrados en el panel (texto, foto,
// PDF o Excel). Para leer un canal, ese WhatsApp tiene que seguirlo.
// Lo único que envía son las consultas a proveedores cuando un precio tiene
// dudas (worker/consultas.js: con horario, pausas y tope diario). No marca
// chats como leídos ni toca ningún otro chat.
//
//   npm run proveedores -- --store la-manzana            lee cada PRICE_SYNC_MINUTES (60)
//   npm run proveedores -- --store la-manzana --once     lee una vez y se cierra (cron del sistema)
//
// Una sesión por tienda (.wwebjs_auth/session-listas-<storeId>), distinta a
// la del bot. Por ahora es el mismo número de la tienda, vinculado como otro
// dispositivo: el bot ignora a los proveedores y los canales.

import pkg from 'whatsapp-web.js'
import qrcode from 'qrcode-terminal'
import { phoneFromWid } from './phone.js'
import { getDb } from '../src/lib/db.js'
import { listSuppliers, saveFollowedChannels } from '../src/lib/crm/prices.js'
import { mediaForList } from './media.js'
import { handleLogout, lockSession } from './session.js'
import { qrOptions, trackLink } from './link.js'
import { startSupplierQueries } from './consultas.js'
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
// Los canales se leen siempre (no traen hora del último mensaje): basta con los últimos.
const CHANNEL_FETCH_LIMIT = 40
const MEDIA_TYPES = new Set(['image', 'document'])

const log = (...args) => console.log(new Date().toLocaleTimeString('es-CO'), ...args)

const SESSION = `listas-${STORE_ID}`
lockSession(SESSION)

const client = new Client({
  authStrategy: new LocalAuth({ clientId: SESSION }),
  ...qrOptions(),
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
  return phoneFromWid(client, chat.id)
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

const downloadMedia = (msg) => mediaForList(msg, log)

let channelsLogged = null

// Canales que sigue este WhatsApp. Se guardan para elegirlos en el panel.
async function followedChannels() {
  try {
    // WhatsApp Web carga los canales un rato después de conectar: si viene
    // vacío, se reintenta unas veces antes de darlo por vacío.
    let channels = []
    for (let attempt = 0; attempt < 6; attempt++) {
      channels = (await client.getChannels()).filter((c) => c?.id?._serialized)
      if (channels.length) break
      await new Promise((r) => setTimeout(r, 10000))
    }
    if (!channelsLogged || channels.length !== channelsLogged) {
      log(`📢 Canales que sigue este WhatsApp: ${channels.length}${channels.length ? ` (${channels.map((c) => c.name).join(', ')})` : ''}`)
      channelsLogged = channels.length
    }
    await saveFollowedChannels(
      STORE_ID,
      channels.map((c) => ({ id: c.id._serialized, name: c.name })),
    )
    return channels
  } catch (error) {
    console.error('[canales]', error.message)
    return []
  }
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
      await followedChannels()
      log('ℹ️  No hay proveedores activos en el panel: nada que leer.')
      return
    }
    const key = (s) => String(s._id)
    const byPhone = new Map(suppliers.filter((s) => s.phone).map((s) => [s.phone, s]))
    const byChannel = new Map(suppliers.filter((s) => s.channelId).map((s) => [s.channelId, s]))
    // Mensajes de cada proveedor, juntando su chat y su canal: así su puntero
    // de "último mensaje leído" avanza una sola vez y no se salta nada.
    const inbox = new Map()
    const add = (supplier, raw) => {
      if (!inbox.has(key(supplier))) inbox.set(key(supplier), { supplier, raw: [] })
      inbox.get(key(supplier)).raw.push(...raw)
    }

    // Chats: solo los que tuvieron actividad desde la última lectura.
    const oldest = Math.min(
      ...suppliers.map((s) => new Date(s.sync?.lastMessageAt ?? Date.now() - FIRST_SYNC_HOURS * 3600000).getTime()),
    )
    if (byPhone.size) {
      const chats = (await client.getChats()).filter((c) => !c.isGroup && !c.isChannel && c.timestamp * 1000 > oldest)
      for (const chat of chats) {
        const phone = await chatPhone(chat)
        const supplier = phone && byPhone.get(phone)
        if (!supplier) continue
        try {
          add(supplier, await chat.fetchMessages({ limit: FETCH_LIMIT }))
        } catch (error) {
          console.error(`[chat ${supplier.name}]`, error.message)
        }
      }
    }

    // Canales: la lista se refresca siempre (para el panel); se leen los asignados.
    const channels = await followedChannels()
    for (const channel of channels) {
      const supplier = byChannel.get(channel.id._serialized)
      if (!supplier) continue
      try {
        add(supplier, await channel.fetchMessages({ limit: CHANNEL_FETCH_LIMIT }))
      } catch (error) {
        console.error(`[canal ${supplier.name}]`, error.message)
      }
    }
    const missing = [...byChannel.values()].filter((s) => !channels.some((c) => c.id._serialized === s.channelId))
    for (const s of missing) log(`⚠️  ${s.name}: este WhatsApp no sigue su canal (${s.channelName || s.channelId}). Síguelo para leer sus listas.`)

    const found = new Set()
    for (const { supplier, raw } of inbox.values()) {
      found.add(key(supplier))
      try {
        const byId = new Map(raw.map((m) => [m.id._serialized, m]))
        const summary = await ingestSupplierMessages(supplier, [...byId.values()].map(toPlain), {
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
    const quiet = suppliers.filter((s) => !found.has(key(s))).map((s) => s._id)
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
let ready = false
client.on('disconnected', (reason) => {
  ready = false
  log('❌ WhatsApp desconectado:', reason)
})
trackLink(client, { storeId: STORE_ID, kind: 'precios', session: SESSION, log })
handleLogout(client, SESSION, log)

// WhatsApp Web a veces recarga la página y vuelve a emitir "ready": la
// lectura programada se arma una sola vez.
let scheduled = false

client.on('ready', async () => {
  ready = true
  log(`✅ Lector de listas de ${current.store.name} listo. ${ONCE ? 'Una sola lectura.' : `Lee cada ${EVERY_MIN} min.`}`)
  // WhatsApp Web termina de cargar el historial unos segundos después de "ready".
  await new Promise((r) => setTimeout(r, 8000))
  await syncAll(scheduled ? 'reconexión' : 'arranque')
  if (ONCE) return shutdown()
  if (scheduled) return
  scheduled = true
  setInterval(() => syncAll('programada'), EVERY_MIN * 60000)
  startSupplierQueries({ client, storeId: STORE_ID, log, chatPhone, isReady: () => ready })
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

main().catch(async (error) => {
  console.error(error)
  // Cerrar Chrome antes de salir: si queda vivo, sigue usando la carpeta de la
  // sesión y el siguiente arranque se queda colgado esperando a WhatsApp Web.
  await client.destroy().catch(() => {})
  process.exit(1)
})
