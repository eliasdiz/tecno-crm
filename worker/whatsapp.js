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
//
// Solo para pruebas en local: TEST_AUTO_CONFIRM_PAYMENTS=<storeId>[,<storeId>]
// da por pagado cualquier comprobante de esas tiendas, sea del valor que sea,
// sin que el encargado lo confirme. Solo aplica si la tienda está en modo prueba.
// Nunca ponerlo en el servidor.

import pkg from 'whatsapp-web.js'
import qrcode from 'qrcode-terminal'
import { getDb } from '../src/lib/db.js'
import { isWebId } from '../src/lib/util.js'
import { storeIdFromArgs, watchStore } from './store.js'
import { handleLogout, lockSession } from './session.js'
import { qrOptions, trackLink } from './link.js'
import { maskPhone, phoneFromWid } from './phone.js'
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
import { confirmPayment, getOpenOrder } from '../src/lib/crm/orders.js'
import { notifyManager } from '../src/lib/crm/messaging.js'
import { continueWithNote, handleCustomerMessage, resumeAfterHuman } from '../src/lib/agents/salesAgent.js'
import { prepareManagerReply, recordForwardedMedia } from '../src/lib/crm/managerReplies.js'
import { handleReceipt } from '../src/lib/agents/receipts.js'

const { Client, LocalAuth, MessageMedia } = pkg

const STORE_ID = storeIdFromArgs()
const SESSION = `bot-${STORE_ID}`
lockSession(SESSION)
const current = await watchStore(STORE_ID)
const wa = () => current.store.whatsapp
const MANAGER = () => wa().managerPhone
const DEBOUNCE_MS = 4000
const autoConfirmPayments = () =>
  wa().testMode && String(process.env.TEST_AUTO_CONFIRM_PAYMENTS || '').split(',').map((s) => s.trim()).includes(STORE_ID)

const log = (...args) => console.log(new Date().toLocaleTimeString('es-CO'), ...args)

const client = new Client({
  authStrategy: new LocalAuth({ clientId: SESSION }),
  ...qrOptions(),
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
    if (outgoing) return await phoneFromWid(client, msg.to)
    const phone = await phoneFromWid(client, msg.from)
    const contact = await msg.getContact().catch(() => null)
    return { phone, name: contact?.pushname || contact?.name || '' }
  } catch {
    return outgoing ? null : { phone: null, name: '' }
  }
}

// ── Envío ───────────────────────────────────────────────────────────

const botSending = new Map() // phone → timestamp (para no confundir nuestros envíos con los tuyos)
const widCache = new Map()

async function sendText(phone, text) {
  return sendTo(phone, text)
}

async function sendMedia(phone, media) {
  return sendTo(phone, media)
}

async function sendTo(phone, content) {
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
  return client.sendMessage(wid, content)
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
        const sent = await sendText(item.to, item.text)
        // El id del mensaje: si el encargado responde citando un aviso, así se sabe de qué cliente habla.
        await db
          .collection('outbox')
          .updateOne({ _id: item._id }, { $set: { status: 'enviado', sentAt: new Date(), waId: sent?.id?._serialized ?? null, waKey: sent?.id?.id ?? null } })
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
    if (!phone) return log(`⚠️  Mensaje de ${msg.from} ignorado: no pude saber su número`)
    if (!(await isAllowed(phone))) return log(`🙈 ${maskPhone(phone)} no está en los números permitidos (modo prueba): lo ignoro`)
    if (phone === MANAGER()) return handleManagerMessage(msg, phone)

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
        if (autoConfirmPayments()) {
          await confirmPayment(STORE_ID, order._id, { by: 'prueba automática', note: 'Modo prueba: comprobante aceptado sin verificar' })
          await notifyManager(STORE_ID, {
            type: 'comprobante',
            phone,
            text: `🧪 Prueba: el pago del pedido ${order.code} se dio por confirmado automáticamente, sin verificar el comprobante.`,
            ref: order.code,
          })
          log(`🧪 ${order.code} confirmado automáticamente (TEST_AUTO_CONFIRM_PAYMENTS)`)
        }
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

// El encargado responde un aviso desde su WhatsApp: el agente se lo pasa al
// cliente y, si trae precio, lo guarda (src/lib/crm/managerReplies.js).
// Las fotos de un álbum llegan como mensajes sueltos: se juntan los que
// lleguen seguidos (texto, fotos, videos, documentos) y van como una sola respuesta.
const MANAGER_DEBOUNCE_MS = 6000
const managerBuffer = { msgs: [], timer: null }

function handleManagerMessage(msg, managerPhone) {
  managerBuffer.msgs.push(msg)
  clearTimeout(managerBuffer.timer)
  managerBuffer.timer = setTimeout(() => {
    const msgs = managerBuffer.msgs.splice(0)
    flushManager(msgs, managerPhone).catch((error) => console.error('[encargado]', error))
  }, MANAGER_DEBOUNCE_MS)
}

async function flushManager(msgs, managerPhone) {
  const texts = msgs.map((m) => (m.body && m.type === 'chat' ? m.body : m._data?.caption || '').trim()).filter(Boolean)
  const media = msgs.filter((m) => m.hasMedia)
  let quotedKey = null
  for (const m of msgs) {
    if (!m.hasQuotedMsg) continue
    quotedKey = m._data?.quotedStanzaID || (await m.getQuotedMessage().catch(() => null))?.id?.id || null
    if (quotedKey) break
  }
  if (!texts.length && !media.length) return
  const result = await prepareManagerReply(STORE_ID, managerPhone, { text: texts.join('\n'), mediaCount: media.length, quotedKey })
  if (result.problem) {
    log(`ℹ️  Encargado: ${result.problem}`)
    return sendText(managerPhone, result.problem)
  }
  const customer = result.customerPhone
  log(`↪ Encargado → ${maskPhone(customer)}: ${media.length ? `${media.length} archivo(s) ` : ''}${texts.join(' ').slice(0, 60)}`)
  // Si el agente está respondiéndole a ese cliente, espera a que termine.
  for (let i = 0; busy.has(customer) && i < 60; i++) await new Promise((r) => setTimeout(r, 1000))
  busy.add(customer)
  let failed = 0
  try {
    if (media.length && !isWebId(customer)) {
      for (const m of media) {
        try {
          const file = await m.downloadMedia()
          if (!file?.data) throw new Error('no se pudo descargar')
          await sendMedia(customer, new MessageMedia(file.mimetype, file.data, file.filename))
          await new Promise((r) => setTimeout(r, 700 + Math.random() * 800))
        } catch (error) {
          failed++
          console.error('[encargado media]', error.message)
        }
      }
      await recordForwardedMedia(STORE_ID, customer, media.length - failed)
    }
    const replies = await continueWithNote(STORE_ID, customer, result.note)
    if (!isWebId(customer)) await sendReplies(customer, replies)
  } finally {
    busy.delete(customer)
  }
  await sendText(managerPhone, failed ? `${result.ack}\n⚠️ ${failed} archivo(s) no se pudieron reenviar.` : result.ack)
}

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
trackLink(client, { storeId: STORE_ID, kind: 'ventas', session: SESSION, log })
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
  if (autoConfirmPayments()) {
    log('🧪 PRUEBA: cualquier comprobante se da por pagado sin verificar (TEST_AUTO_CONFIRM_PAYMENTS).')
  } else if (process.env.TEST_AUTO_CONFIRM_PAYMENTS && !wa().testMode) {
    log('⚠️  TEST_AUTO_CONFIRM_PAYMENTS se ignora: la tienda no está en modo prueba.')
  }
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

main().catch(async (error) => {
  console.error(error)
  // Cerrar Chrome antes de salir: si queda vivo, sigue usando la carpeta de la
  // sesión y el siguiente arranque se queda colgado esperando a WhatsApp Web.
  await client.destroy().catch(() => {})
  process.exit(1)
})
