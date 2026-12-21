import { getDb } from '../db.js'

// Vinculación de los dos WhatsApp de cada tienda, desde el panel.
//
//   precios   lee las listas de los proveedores y les pregunta cuando un
//             precio tiene dudas (worker/proveedores.js)
//   ventas    atiende a los clientes (worker/whatsapp.js)
//
// Por ahora los dos van en el número de la tienda, como dos dispositivos
// vinculados (dos sesiones). También pueden ir en números distintos.
//
// Colección `waLinks` (_id = '<storeId>:<kind>'). El panel escribe lo que se
// quiere (wanted / unlink) y el servidor de WhatsApp (worker/supervisor.js)
// arranca o detiene los procesos. Cada proceso reporta su estado, el QR
// mientras espera que lo escaneen y un latido cada 30 s (seenAt).

export const LINK_KINDS = {
  precios: {
    label: 'Agente de precios',
    who: 'Número de la tienda (otra sesión)',
    does: 'Lee las listas de los proveedores (chats y canales) y les pregunta cuando un precio tiene dudas.',
    script: 'worker/proveedores.js',
    session: (storeId) => `listas-${storeId}`,
  },
  ventas: {
    label: 'Agente de ventas',
    who: 'Número de la tienda',
    does: 'Atiende a los clientes por WhatsApp: cotiza, toma pedidos y recibe comprobantes.',
    script: 'worker/whatsapp.js',
    session: (storeId) => `bot-${storeId}`,
  },
}

// Sin latido en este tiempo, el proceso se da por caído.
export const HEARTBEAT_STALE_MS = 2 * 60 * 1000

export const linkId = (storeId, kind) => `${storeId}:${kind}`

function assertKind(kind) {
  if (!LINK_KINDS[kind]) throw new Error(`Tipo de WhatsApp desconocido: ${kind}`)
}

const EMPTY = { wanted: false, unlink: false, status: 'apagado', qr: null, phone: null, name: null, error: null }

// Esperando el QR o sin arrancar, y sin número: nunca quedó vinculado.
export const neverLinked = (link) => !link?.phone && ['qr', 'apagado', undefined].includes(link?.status)

export async function getLinks(storeId) {
  const db = await getDb()
  const docs = await db.collection('waLinks').find({ storeId }).toArray()
  return Object.fromEntries(
    Object.keys(LINK_KINDS).map((kind) => [kind, { ...EMPTY, ...(docs.find((d) => d.kind === kind) ?? {}), kind }]),
  )
}

export async function getLink(storeId, kind) {
  const db = await getDb()
  return db.collection('waLinks').findOne({ _id: linkId(storeId, kind) })
}

/** El panel pide vincular: el supervisor arranca el proceso y aparece el QR. */
export async function requestLink(storeId, kind) {
  assertKind(kind)
  const db = await getDb()
  const now = new Date()
  await db.collection('waLinks').updateOne(
    { _id: linkId(storeId, kind) },
    {
      $set: { storeId, kind, wanted: true, unlink: false, error: null, requestedAt: now, updatedAt: now },
      $setOnInsert: { status: 'apagado', qr: null, phone: null, name: null },
    },
    { upsert: true },
  )
}

/**
 * El panel pide desvincular: el proceso cierra la sesión en WhatsApp, se borra
 * la sesión guardada y no se vuelve a arrancar. Si el QR no se ha escaneado no
 * hay nada que desvincular: solo se deja de pedir (Cancelar).
 */
export async function requestUnlink(storeId, kind) {
  assertKind(kind)
  const db = await getDb()
  if (neverLinked(await getLink(storeId, kind))) {
    await reportLink(storeId, kind, { wanted: false, unlink: false, error: null })
    return
  }
  await db
    .collection('waLinks')
    .updateOne(
      { _id: linkId(storeId, kind) },
      { $set: { wanted: false, unlink: true, updatedAt: new Date() } },
    )
}

/** Lo que reportan el proceso de WhatsApp y el supervisor. */
export async function reportLink(storeId, kind, patch) {
  const db = await getDb()
  await db.collection('waLinks').updateOne(
    { _id: linkId(storeId, kind) },
    { $set: { ...patch, storeId, kind, updatedAt: new Date() } },
    { upsert: true },
  )
}

/** Para el supervisor: lo que hay que tener corriendo o desvincular. */
export async function pendingLinks() {
  const db = await getDb()
  return db
    .collection('waLinks')
    .find({ $or: [{ wanted: true }, { unlink: true }] })
    .toArray()
}

/**
 * Estado para mostrar en el panel. Puro (lo usan la página y los tests).
 * Devuelve { state, text } con state ∈ apagado | esperando | qr | conectado |
 * sin_senal | reconectando | desvinculando | error.
 */
export function describeLink(link, now = Date.now()) {
  const seen = link.seenAt ? new Date(link.seenAt).getTime() : 0
  const stale = !seen || now - seen > HEARTBEAT_STALE_MS
  if (link.unlink) return { state: 'desvinculando', text: 'Desvinculando…' }
  // Arrancado a mano (npm run whatsapp / proveedores), sin pasar por el panel.
  if (!link.wanted && !stale && link.status === 'conectado') return { state: 'conectado', text: 'Conectado' }
  // Un proceso siempre encendido (VPS) puede tener un QR listo sin que nadie lo
  // pida: no se muestra hasta darle "Vincular".
  if (!link.wanted) {
    return link.error ? { state: 'apagado', text: link.error } : { state: 'apagado', text: 'Sin vincular' }
  }
  const requested = link.requestedAt ? new Date(link.requestedAt).getTime() : 0
  if (stale) {
    // Recién pedido: el servidor aún no lo arranca.
    if (now - Math.max(seen, requested) < HEARTBEAT_STALE_MS) return { state: 'esperando', text: 'Arrancando…' }
    return {
      state: 'sin_senal',
      text: 'Sin señal del servidor de WhatsApp. Revisa que esté encendido.',
    }
  }
  if (link.status === 'qr' && link.qr) return { state: 'qr', text: 'Escanea el QR' }
  if (link.status === 'conectado') return { state: 'conectado', text: 'Conectado' }
  if (link.status === 'reconectando') return { state: 'reconectando', text: link.error || 'Reconectando…' }
  if (link.status === 'error') return { state: 'error', text: link.error || 'Error' }
  return { state: 'esperando', text: 'Arrancando…' }
}
