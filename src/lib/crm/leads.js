import { getDb } from '../db.js'
import { normalizePhone } from '../util.js'

const MAX_MESSAGES = 80

// Etapas del lead en el embudo.
export const STAGES = ['nuevo', 'cotizando', 'interesado', 'pago_pendiente', 'pagado', 'perdido']

function where(storeId, phone) {
  if (!storeId) throw new Error('leads: falta storeId')
  return { storeId, phone: normalizePhone(phone) }
}

export async function getLead(storeId, phone) {
  const db = await getDb()
  return db.collection('leads').findOne(where(storeId, phone))
}

export async function upsertLead(storeId, phone, { name } = {}) {
  const db = await getDb()
  const now = new Date()
  return db.collection('leads').findOneAndUpdate(
    where(storeId, phone),
    {
      $setOnInsert: {
        messages: [],
        stage: 'nuevo',
        score: 0,
        signals: [],
        summary: '',
        interest: null,
        botPausedUntil: null,
        createdAt: now,
      },
      ...(name ? { $set: { name } } : {}),
    },
    { upsert: true, returnDocument: 'after' },
  )
}

export async function appendMessage(storeId, phone, role, content, extra = {}) {
  const db = await getDb()
  const now = new Date()
  await db.collection('leads').updateOne(where(storeId, phone), {
    $push: { messages: { $each: [{ role, content, at: now, ...extra }], $slice: -MAX_MESSAGES } },
    $set: { lastMessageAt: now, ...(role === 'user' ? { lastCustomerMessageAt: now } : {}) },
  })
}

export async function updateLead(storeId, phone, fields) {
  const db = await getDb()
  await db.collection('leads').updateOne(where(storeId, phone), { $set: { ...fields, updatedAt: new Date() } })
}

export function isBotPaused(lead, now = new Date()) {
  return Boolean(lead?.botPausedUntil && new Date(lead.botPausedUntil) > now)
}

// Toma de conversación por el encargado: el bot se calla mientras él esté
// activo. Cada mensaje del encargado renueva la ventana (whatsapp.takeoverMinutes
// de la tienda); cuando pasa sin que escriba, el agente vuelve a responder.
export async function pauseBot(storeId, phone, minutes) {
  const until = minutes > 0 ? new Date(Date.now() + minutes * 60000) : null
  await updateLead(storeId, phone, {
    botPausedUntil: until,
    ...(minutes > 0 ? { lastHumanAt: new Date(), pendingReply: false } : {}),
  })
  return until
}

// El cliente escribió mientras el bot estaba en pausa: si el encargado no le
// contesta antes de que termine la pausa, el agente retoma (ver worker).
export async function markPendingReply(storeId, phone) {
  await updateLead(storeId, phone, { pendingReply: true })
}

/** Leads de la tienda cuya pausa ya terminó y tienen mensajes del cliente sin responder. */
export async function leadsToResume(storeId, now = new Date()) {
  const db = await getDb()
  return db
    .collection('leads')
    .find({ storeId, pendingReply: true, botPausedUntil: { $lte: now } })
    .project({ phone: 1 })
    .toArray()
}
