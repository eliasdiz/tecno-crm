// Worker de WhatsApp del bot de UNA tienda: vincula su número con QR
// (whatsapp-web.js), le pasa los mensajes de clientes al Agente A y envía lo
// que haya en el `outbox` de esa tienda. Las listas de los proveedores las lee
// otro proceso: worker/proveedores.js.
//
//   npm run whatsapp -- --store la-manzana
//
// Seguridad (store.whatsapp.testMode, en /admin):
//   - Solo se leen y se responden chats de allowedNumbers y del encargado.
//     Todo lo demás se ignora.
//   - A los proveedores nunca se les responde (sus listas las lee
//     worker/proveedores.js).
//   - Nunca se responde en grupos, estados ni canales.
//   - Si el encargado escribe a mano en un chat, el bot se calla mientras
//     siga activo: cada mensaje suyo renueva takeoverMinutes (30 por
//     defecto). Después el agente retoma, y si el cliente escribió en la
//     pausa sin que le respondieras, le contesta solo.

import pkg from 'whatsapp-web.js'
import qrcode from 'qrcode-terminal'
import { getDb } from '../src/lib/db.js'
import { normalizePhone, isWebId } from '../src/lib/util.js'
import { storeIdFromArgs, watchStore } from './store.js'
import { handleLogout, lockSession } from './session.js'
import {
  getLead,
  isBotPaused,
  pauseBot,
  upsertLead,
  appendMessage,
  markPendingReply,
  leadsToResume,
} from '../src/lib/crm/leads.js'
import { findSupplierByPhone } from '../src/lib/crm/prices.js'
import { getOpenOrder } from '../src/lib/crm/orders.js'
import { handleCustomerMessage, resumeAfterHuman } from '../src/lib/agents/salesAgent.js'
import { handleReceipt } from '../src/lib/agents/receipts.js'

const { Client, LocalAuth } = pkg

const STORE_ID = storeIdFromArgs()
const SESSION = `bot-${STORE_ID}`
lockSession(SESSION)
const current = await watchStore(STORE_ID)
const wa = () => current.store.whatsapp
const MANAGER = () => wa().managerPhone
const DEBOUNCE_MS = 4000

const log = (...args) => console.log(new Date().toLocaleTimeString('es-CO'), ...args)

const client = new Client({
  authStrategy: new LocalAuth({ clientId: SESSION }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  },
})

// ── Quién puede hablar con el bot ───────────────────────────────────

async function isAllowed(phone) {
  if (!wa().testMode) return true
  return phone === MANAGER() || wa().allowedNumbers.includes(phone)
}

function isIgnoredChat(id) {
  return !id || id === 'status@broadcast' || id.endsWith('@g.us') || id.endsWith('@newsletter') || id.endsWith('@broadcast')
}

async function phoneOf(msg, { outgoing = false } = {}) {
  try {
    if (outgoing) {
      const chat = await msg.getChat()
      const contact = await chat.getContact()
      return normalizePhone(contact.number || chat.id.user)
    }
    const contact = await msg.getContact()
    return { phone: normalizePhone(contact.number || msg.from.split('@')[0]), name: contact.pushname || contact.name || '' }
  } catch {
    return outgoing ? null : { phone: null, name: '' }
  }
}

// ── Envío ───────────────────────────────────────────────────────────

const botSending = new Map() // phone → timestamp (para no confundir nuestros envíos con los tuyos)
const widCache = new Map()

async function sendText(phone, text) {
  if (wa().testMode && !(await isAllowed(phone))) {
    throw new Error(`Bloqueado por modo prueba: +${phone} no está en los números permitidos`)
  }
  let wid = widCache.get(phone)
  if (!wid) {
    const numberId = await client.getNumberId(phone)
    if (!numberId) throw new Error(`+${phone} no tiene WhatsApp`)
    wid = numberId._serialized
    widCache.set(phone, wid)
  }
  botSending.set(phone, Date.now())
  await client.sendMessage(wid, text)
}

let outboxBusy = false
async function processOutbox() {
  if (outboxBusy || !ready) return
  outboxBusy = true
  try {
    const db = await getDb()
    for (;;) {
      const item = await db
        .collection('outbox')
        .findOneAndUpdate(
          { storeId: STORE_ID, status: 'pendiente', notBefore: { $lte: new Date() } },
          { $set: { status: 'enviando', attemptAt: new Date() } },
          { sort: { notBefore: 1 } },
        )
      if (!item) break
      try {
        await sendText(item.to, item.text)
        await db.collection('outbox').updateOne({ _id: item._id }, { $set: { status: 'enviado', sentAt: new Date() } })
        log(`→ +${item.to} [${item.kind}] ${item.text.slice(0, 60).replace(/\n/g, ' ')}`)
      } catch (error) {
        const blocked = error.message.startsWith('Bloqueado')
        await db
          .collection('outbox')
          .updateOne({ _id: item._id }, { $set: { status: blocked ? 'bloqueado' : 'error', error: error.message } })
        log(`✗ +${item.to}: ${error.message}`)
      }
      // Pausa corta entre mensajes consecutivos.
      await new Promise((r) => setTimeout(r, 1200 + Math.random() * 1500))
    }
  } catch (error) {
    console.error('[outbox]', error)
  } finally {
    outboxBusy = false
  }
}

async function sendReplies(phone, messages) {
  for (const text of messages) {
    await sendText(phone, text)
    await new Promise((r) => setTimeout(r, 800 + Math.random() * 1200))
  }
}

// ── Entrada ─────────────────────────────────────────────────────────

// Los clientes escriben en ráfagas ("hola" / "a cómo el 13?" / "usado"):
// se juntan los mensajes de DEBOUNCE_MS antes de responder.
const buffers = new Map()
const busy = new Set()

function enqueueCustomerText(phone, name, text) {
  const entry = buffers.get(phone) ?? { name, texts: [], timer: null }
  entry.texts.push(text)
  entry.name = name || entry.name
  clearTimeout(entry.timer)
  entry.timer = setTimeout(() => flushCustomer(phone), DEBOUNCE_MS)
  buffers.set(phone, entry)
}

async function flushCustomer(phone) {
  if (busy.has(phone)) {
    // Sigue procesando el mensaje anterior: reintenta en un momento.
    const entry = buffers.get(phone)
    if (entry) entry.timer = setTimeout(() => flushCustomer(phone), 1500)
    return
  }
  const entry = buffers.get(phone)
  buffers.delete(phone)
  if (!entry?.texts.length) return
  busy.add(phone)
  try {
    const lead = await getLead(STORE_ID, phone)
    if (isBotPaused(lead)) {
      await upsertLead(STORE_ID, phone, { name: entry.name })
      await appendMessage(STORE_ID, phone, 'user', entry.texts.join('\n'))
      await markPendingReply(STORE_ID, phone)
      log(`⏸ +${phone}: estás atendiendo tú (se guarda; si no respondes en la pausa, retoma el agente)`)
      return
    }
    const replies = await handleCustomerMessage(STORE_ID, phone, { name: entry.name, text: entry.texts.join('\n') })
    await sendReplies(phone, replies)
  } catch (error) {
    console.error(`[cliente +${phone}]`, error)
  } finally {
    busy.delete(phone)
  }
}

async function downloadImage(msg) {
  if (!msg.hasMedia) return null
  const media = await msg.downloadMedia().catch(() => null)
  if (!media?.data) return null
  if (!/^image\/|application\/pdf/.test(media.mimetype)) return null
  return { mimeType: media.mimetype.split(';')[0], data: media.data }
}

client.on('message', async (msg) => {
  try {
    if (msg.fromMe || isIgnoredChat(msg.from)) return
    const { phone, name } = await phoneOf(msg)
    if (!phone || !(await isAllowed(phone))) return
    if (phone === MANAGER()) return // el encargado no conversa con el bot

    const text = (msg.body || '').trim()

    // Un proveedor no es un cliente: el bot no le contesta.
    if (await findSupplierByPhone(STORE_ID, phone)) return

    // Comprobante de pago: imagen/PDF de un cliente con pedido abierto.
    if (msg.hasMedia) {
      const order = await getOpenOrder(STORE_ID, phone)
      const image = await downloadImage(msg)
      if (order && image) {
        const reply = await handleReceipt(order, image)
        await sendText(phone, reply)
        log(`🧾 Comprobante de +${phone} para ${order.code}`)
        if (text) enqueueCustomerText(phone, name, text)
        return
      }
      const kind = msg.type === 'ptt' || msg.type === 'audio' ? '[nota de voz]' : `[${msg.type}]`
      enqueueCustomerText(phone, name, text ? `${kind} ${text}` : `${kind} (el cliente envió un archivo; si es una nota de voz pídele amablemente que escriba)`)
      return
    }

    if (!text) return
    log(`← +${phone}: ${text.slice(0, 80)}`)
    enqueueCustomerText(phone, name, text)
  } catch (error) {
    console.error('[message]', error)
  }
})

// Si tú escribes a mano en un chat, el bot se hace a un lado.
client.on('message_create', async (msg) => {
  try {
    if (!msg.fromMe || isIgnoredChat(msg.to)) return
    const phone = await phoneOf(msg, { outgoing: true })
    if (!phone || phone === MANAGER()) return
    const sentByBot = Date.now() - (botSending.get(phone) ?? 0) < 8000
    if (sentByBot || !(await isAllowed(phone))) return
    if (await findSupplierByPhone(STORE_ID, phone)) return
    const lead = await getLead(STORE_ID, phone)
    if (!lead) return
    await appendMessage(STORE_ID, phone, 'assistant', msg.body || '[mensaje del encargado]', { by: 'humano' })
    const minutes = wa().takeoverMinutes
    if (minutes > 0) {
      await pauseBot(STORE_ID, phone, minutes)
      log(`🙋 Escribiste a mano a +${phone}: el bot se calla ${minutes} min desde tu último mensaje`)
    }
  } catch (error) {
    console.error('[message_create]', error)
  }
})

// ── Arranque ────────────────────────────────────────────────────────

let ready = false

client.on('qr', (qr) => {
  console.log('\n📱 Escanea este QR: WhatsApp → Dispositivos vinculados → Vincular un dispositivo\n')
  qrcode.generate(qr, { small: true })
})
client.on('authenticated', () => log('🔐 Sesión autenticada'))
client.on('auth_failure', (m) => log('❌ Falló la autenticación:', m))
client.on('disconnected', (reason) => {
  ready = false
  log('❌ WhatsApp desconectado:', reason)
})
handleLogout(client, SESSION, log)
client.on('ready', () => {
  ready = true
  const permitted = [...wa().allowedNumbers, MANAGER()].filter(Boolean)
  log(
    `✅ WhatsApp de ${current.store.name} listo. Modo prueba: ${
      wa().testMode ? `SÍ (permitidos: ${permitted.map((p) => `+${p}`).join(', ') || 'ninguno'})` : 'NO — responde a todos'
    }`,
  )
})

// Terminó la pausa del encargado y el cliente quedó sin respuesta: retoma el agente.
async function resumePaused() {
  if (!ready) return
  for (const { phone } of await leadsToResume(STORE_ID)) {
    if (busy.has(phone)) continue
    busy.add(phone)
    try {
      const replies = await resumeAfterHuman(STORE_ID, phone)
      if (!isWebId(phone)) await sendReplies(phone, replies)
      log(`▶ Retomo +${phone}: el encargado no respondió durante la pausa`)
    } catch (error) {
      console.error(`[resume +${phone}]`, error)
    } finally {
      busy.delete(phone)
    }
  }
}

async function main() {
  await getDb() // falla rápido si Mongo no está configurado
  if (wa().testMode && !wa().allowedNumbers.length) {
    log('⚠️  Modo prueba sin números permitidos: el bot no le va a responder a nadie. Agrégalos en /admin.')
  }
  setInterval(processOutbox, 2000)
  setInterval(() => resumePaused().catch((e) => console.error('[resume]', e)), 60000)
  await client.initialize()
}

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

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
