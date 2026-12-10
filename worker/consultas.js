// Consultas a proveedores desde el WhatsApp del lector (ver
// src/lib/crm/supplierQueries.js). Envía las preguntas pendientes con cuidado
// para que se vea como alguien escribiendo a mano:
//   - solo en el horario de la tienda (8:00–20:00 por defecto) y con tope diario
//   - una a la vez, con 30–90 s al azar entre una y otra y "escribiendo…"
//   - redacción variada y saludo con el nombre del contacto
//   - solo a proveedores registrados (con los que ya hay conversación)
// Luego espera la respuesta, la interpreta con IA y retoma con cada cliente.

import { getDb } from '../src/lib/db.js'
import { getSettings } from '../src/lib/crm/settings.js'
import { getLead, isBotPaused } from '../src/lib/crm/leads.js'
import { notifyManager, queueMessage } from '../src/lib/crm/messaging.js'
import { continueAfterSupplierCheck } from '../src/lib/agents/salesAgent.js'
import {
  answerHasData,
  applyConfirmation,
  composeQuestion,
  describeAnswer,
  interpretAnswer,
  openQueryFromSupplier,
  withinQueryHours,
} from '../src/lib/crm/supplierQueries.js'
import { bogotaParts, describeProduct } from '../src/lib/util.js'

const TICK_MS = 15000
const MIN_GAP_MS = 30000
const MAX_GAP_MS = 90000
const SAME_SUPPLIER_GAP_MS = 3 * 60000
// Los proveedores responden en varios mensajes ("sí", "usado", "batería 85"):
// se espera este silencio antes de interpretar.
const ANSWER_SETTLE_MS = 45000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const randomGap = () => MIN_GAP_MS + Math.random() * (MAX_GAP_MS - MIN_GAP_MS)

function startOfBogotaDay(now = new Date()) {
  const { minutes } = bogotaParts(now)
  const d = new Date(now.getTime() - minutes * 60000)
  d.setUTCSeconds(0, 0)
  return d
}

export function startSupplierQueries({ client, storeId, log, chatPhone, isReady }) {
  let busy = false
  let nextSendAt = 0
  const settleTimers = new Map()

  // ── Avisarle a los clientes que esperaban ──────────────────────────
  async function resumeCustomers(query, note) {
    for (const phone of query.customers ?? []) {
      try {
        const lead = await getLead(storeId, phone)
        if (!lead) continue
        if (isBotPaused(lead)) {
          // El encargado está atendiendo ese chat: que él le cuente.
          await notifyManager(storeId, { type: 'consulta', phone, text: `ℹ️ Para +${phone}: ${note}` })
          continue
        }
        const replies = await continueAfterSupplierCheck(storeId, phone, note)
        for (const text of replies) await queueMessage(storeId, phone, text)
        log(`↩️  Le retomé a +${phone} (${describeProduct(query.product)})`)
      } catch (error) {
        console.error(`[consulta → +${phone}]`, error)
      }
    }
  }

  // ── Enviar la siguiente pregunta pendiente ─────────────────────────
  async function sendNext(settings, db) {
    const col = db.collection('supplierQueries')
    const sentToday = await col.countDocuments({ storeId, sentAt: { $gte: startOfBogotaDay() } })
    const pending = await col.find({ storeId, status: 'pendiente' }).sort({ createdAt: 1 }).toArray()
    if (!pending.length) return

    if (sentToday >= Number(settings.consultaTopeDia)) {
      // Tope del día: no se pregunta; el cliente recibe otra opción y se avisa al encargado.
      for (const q of pending) {
        const claimed = await col.findOneAndUpdate({ _id: q._id, status: 'pendiente' }, { $set: { status: 'no_enviada', closedAt: new Date(), error: 'tope diario' } })
        if (!claimed) continue
        log(`⏸️  Tope de ${settings.consultaTopeDia} consultas diarias: no se le preguntó a ${q.supplierName} por ${describeProduct(q.product)}`)
        await notifyManager(storeId, {
          type: 'consulta',
          text: `⏸️ Se llegó al tope de consultas a proveedores de hoy. Confirma tú con ${q.supplierName}: ${describeProduct(q.product)}.`,
        })
        await resumeCustomers(q, `No se pudo confirmar con bodega el ${describeProduct(q.product)}. Ofrécele otra opción con cotizar o dile que el encargado le confirma.`)
      }
      return
    }

    // La más antigua cuyo proveedor no haya recibido nada hace poco.
    const recentBySupplier = new Set(
      (await col.find({ storeId, sentAt: { $gte: new Date(Date.now() - SAME_SUPPLIER_GAP_MS) } }).project({ supplierPhone: 1 }).toArray()).map(
        (q) => q.supplierPhone,
      ),
    )
    const query = pending.find((q) => !recentBySupplier.has(q.supplierPhone))
    if (!query) return
    const claimed = await col.findOneAndUpdate({ _id: query._id, status: 'pendiente' }, { $set: { status: 'enviando', claimedAt: new Date() } })
    if (!claimed) return

    try {
      const supplier = await db.collection('suppliers').findOne({ _id: query.supplierId })
      const text = composeQuestion(query, { contactName: supplier?.contactName ?? '', variant: sentToday })
      const wid = await client.getNumberId(query.supplierPhone)
      if (!wid) throw new Error('ese número no tiene WhatsApp')
      const chat = await client.getChatById(wid._serialized)
      // "escribiendo…" un rato proporcional al mensaje, como una persona.
      await chat.sendStateTyping().catch(() => {})
      await sleep(Math.min(9000, 2000 + text.length * 70) + Math.random() * 1500)
      await chat.sendMessage(text)
      await chat.clearState().catch(() => {})
      await col.updateOne({ _id: query._id }, { $set: { status: 'enviada', sentAt: new Date(), question: text } })
      log(`❓ A ${query.supplierName}: "${text}"`)
    } catch (error) {
      await col.updateOne({ _id: query._id }, { $set: { status: 'no_enviada', closedAt: new Date(), error: error.message } })
      log(`✗ No se pudo preguntar a ${query.supplierName}: ${error.message}`)
      await resumeCustomers(query, `No se pudo confirmar con bodega el ${describeProduct(query.product)}. Ofrécele otra opción con cotizar o dile que el encargado le confirma.`)
    }
    nextSendAt = Date.now() + randomGap()
  }

  // ── Consultas sin respuesta a tiempo ───────────────────────────────
  async function expireOld(settings, db) {
    const limit = new Date(Date.now() - Number(settings.consultaEsperaMin) * 60000)
    for (;;) {
      const query = await db
        .collection('supplierQueries')
        .findOneAndUpdate({ storeId, status: 'enviada', sentAt: { $lt: limit } }, { $set: { status: 'sin_respuesta', closedAt: new Date() } })
      if (!query) break
      log(`⌛ ${query.supplierName} no respondió por ${describeProduct(query.product)}`)
      await notifyManager(storeId, {
        type: 'consulta',
        text: `⌛ ${query.supplierName} no respondió en ${settings.consultaEsperaMin} min si tiene ${describeProduct(query.product)}. Clientes esperando: ${query.customers.map((p) => `+${p}`).join(', ')}.`,
      })
      await resumeCustomers(
        query,
        `Bodega todavía no confirma el ${describeProduct(query.product)}. Ofrécele la otra opción que tengas (usa cotizar) o dile que apenas confirmemos le avisamos.`,
      )
    }
  }

  async function tick() {
    if (busy || !isReady()) return
    busy = true
    try {
      const settings = await getSettings(storeId)
      const db = await getDb()
      // Una que quedó "enviando" porque el proceso se cayó a mitad: no se reintenta
      // (pudo haber salido) y el cliente recibe otra opción al vencer.
      await db
        .collection('supplierQueries')
        .updateMany(
          { storeId, status: 'enviando', claimedAt: { $lt: new Date(Date.now() - 10 * 60000) } },
          { $set: { status: 'enviada', sentAt: new Date(Date.now() - 10 * 60000), question: '' } },
        )
      await expireOld(settings, db)
      if (settings.consultarProveedores && withinQueryHours(settings) && Date.now() >= nextSendAt) {
        await sendNext(settings, db)
      }
    } catch (error) {
      console.error('[consultas]', error)
    } finally {
      busy = false
    }
  }
  setInterval(tick, TICK_MS)

  // ── Respuestas del proveedor ───────────────────────────────────────
  async function settle(queryId, chat) {
    settleTimers.delete(String(queryId))
    const db = await getDb()
    const query = await db.collection('supplierQueries').findOne({ _id: queryId })
    if (!query || !['enviada', 'sin_respuesta'].includes(query.status)) return
    const after = new Date(query.sentAt).getTime() / 1000
    const replies = (await chat.fetchMessages({ limit: 30 }))
      .filter((m) => !m.fromMe && m.timestamp >= after)
      .map((m) => (m.type === 'chat' ? m.body : m._data?.caption ?? ''))
      .filter((t) => t?.trim())
    if (!replies.length) return
    const answer = await interpretAnswer(query, query.question, replies)
    if (!answerHasData(answer)) return // habló de otra cosa: se sigue esperando
    if (answer.precio && Math.round(answer.precio) === query.cost) answer.precio = null
    const closed = await db.collection('supplierQueries').findOneAndUpdate(
      { _id: query._id, status: query.status },
      { $set: { status: 'respondida', answeredAt: new Date(), answer, replies } },
    )
    if (!closed) return
    await applyConfirmation(query, answer)
    const summary = describeAnswer(answer)
    log(`✅ ${query.supplierName} respondió por ${describeProduct(query.product)}: ${summary}`)
    const note =
      answer.disponible === false
        ? `Bodega confirmó que el ${describeProduct(query.product)} ya no está. Usa cotizar otra vez para darle la mejor opción que quede.`
        : `Bodega confirmó el ${describeProduct(query.product)}: ${summary}. Usa cotizar otra vez para darle el precio confirmado.`
    await resumeCustomers(query, note)
  }

  client.on('message', async (msg) => {
    try {
      if (msg.fromMe || msg.isStatus) return
      const chat = await msg.getChat()
      if (chat.isGroup || chat.isChannel) return
      const phone = await chatPhone(chat)
      if (!phone) return
      const query = await openQueryFromSupplier(storeId, phone)
      if (!query) return
      const key = String(query._id)
      clearTimeout(settleTimers.get(key))
      settleTimers.set(
        key,
        setTimeout(() => settle(query._id, chat).catch((e) => console.error('[respuesta proveedor]', e)), ANSWER_SETTLE_MS),
      )
    } catch (error) {
      console.error('[mensaje proveedor]', error)
    }
  })
}
