import { ObjectId } from 'mongodb'
import { getDb, nextSequence } from '../db.js'
import { normalizePhone, formatCOP, fillTemplate } from '../util.js'
import { getSettings } from './settings.js'
import { queueMessage, notifyManager } from './messaging.js'
import { appendMessage, updateLead } from './leads.js'

// Estados del pedido:
//   pendiente_pago → comprobante_recibido → pagado → entregado
//                                         ↘ rechazado (vuelve a pendiente_pago si reenvía)
//   cancelado
// Verificaciones del pago (las tres se muestran en el panel; solo la del
// encargado mueve el pedido a "pagado"):
//   bancoApi   callback del Botón Bancolombia (pendiente: falta el sandbox)
//   correo     correo de abono de Bancolombia (pendiente: lectura de Gmail)
//   encargado  el encargado lo vio en la app del banco y confirmó

function orderId(id) {
  if (!ObjectId.isValid(id)) throw new Error('Pedido inválido')
  return new ObjectId(id)
}

export async function createOrder(storeId, { phone, product, amount }) {
  if (!storeId) throw new Error('createOrder: falta storeId')
  const db = await getDb()
  const seq = await nextSequence(`orders:${storeId}`)
  const code = `PED-${String(seq).padStart(4, '0')}`
  const order = {
    storeId,
    code,
    phone: normalizePhone(phone),
    product,
    amount: Math.round(Number(amount)),
    status: 'pendiente_pago',
    method: 'transferencia',
    payment: {
      receipts: [],
      checks: { bancoApi: null, correo: null, encargado: null },
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  }
  await db.collection('orders').insertOne(order)
  await updateLead(storeId, phone, { stage: 'pago_pendiente' })
  return order
}

export async function paymentMessageFor(order) {
  const settings = await getSettings(order.storeId)
  return fillTemplate(settings.paymentMessage, {
    codigo: order.code,
    valor: formatCOP(order.amount),
    producto: order.product,
  })
}

export async function getOpenOrder(storeId, phone) {
  const db = await getDb()
  return db
    .collection('orders')
    .findOne(
      { storeId, phone: normalizePhone(phone), status: { $in: ['pendiente_pago', 'comprobante_recibido', 'rechazado'] } },
      { sort: { createdAt: -1 } },
    )
}

export async function listOrders(storeId, { status } = {}) {
  const db = await getDb()
  return db
    .collection('orders')
    .find(status ? { storeId, status } : { storeId })
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray()
}

// Alertas automáticas sobre un comprobante. Solo ayudan al encargado: el pago
// NUNCA se da por hecho con la foto (los comprobantes falsos son comunes).
export function receiptWarnings(order, extracted, previousReceipts = []) {
  const warnings = []
  if (!extracted?.esComprobante) warnings.push('La imagen no parece un comprobante de pago')
  if (extracted?.valor != null && Math.round(extracted.valor) !== order.amount) {
    warnings.push(`El valor del comprobante (${formatCOP(extracted.valor)}) no coincide con el pedido (${formatCOP(order.amount)})`)
  }
  if (extracted?.fecha) {
    const date = new Date(extracted.fecha)
    if (!Number.isNaN(date.getTime()) && Date.now() - date.getTime() > 3 * 86400000) {
      warnings.push('La fecha del comprobante tiene más de 3 días')
    }
  }
  if (extracted?.referencia && !String(extracted.referencia).toUpperCase().includes(order.code)) {
    warnings.push(`La descripción no trae el código ${order.code}`)
  }
  if (extracted?.numeroComprobante && previousReceipts.includes(extracted.numeroComprobante)) {
    warnings.push('Este número de comprobante ya se usó en otro pedido')
  }
  return warnings
}

export async function attachReceipt(order, { filePath, extracted }) {
  const db = await getDb()
  let used = []
  if (extracted?.numeroComprobante) {
    const others = await db
      .collection('orders')
      .find({ storeId: order.storeId, _id: { $ne: order._id }, 'payment.receipts.extracted.numeroComprobante': extracted.numeroComprobante })
      .toArray()
    if (others.length) used = [extracted.numeroComprobante]
  }
  const warnings = receiptWarnings(order, extracted, used)
  const receipt = { filePath, extracted, warnings, at: new Date() }
  await db.collection('orders').updateOne(
    { _id: order._id },
    { $push: { 'payment.receipts': receipt }, $set: { status: 'comprobante_recibido', updatedAt: new Date() } },
  )
  const lines = [
    `🧾 Comprobante recibido — ${order.code}`,
    `Cliente: +${order.phone}`,
    `Producto: ${order.product}`,
    `Valor del pedido: ${formatCOP(order.amount)}`,
    extracted?.valor != null ? `Valor en el comprobante: ${formatCOP(extracted.valor)}` : null,
    warnings.length ? `⚠️ ${warnings.join(' · ')}` : '✓ Sin alertas automáticas',
    'Verifica en la app del banco y confirma en el panel → Pagos.',
  ].filter(Boolean)
  await notifyManager(order.storeId, { type: 'comprobante', phone: order.phone, text: lines.join('\n'), ref: order.code })
  return receipt
}

export async function confirmPayment(storeId, id, { by = 'encargado', note = '' } = {}) {
  const db = await getDb()
  const order = await db.collection('orders').findOne({ _id: orderId(id), storeId })
  if (!order) throw new Error('Pedido no encontrado')
  await db.collection('orders').updateOne(
    { _id: order._id },
    {
      $set: {
        status: 'pagado',
        'payment.checks.encargado': { ok: true, by, note, at: new Date() },
        updatedAt: new Date(),
      },
    },
  )
  await updateLead(storeId, order.phone, { stage: 'pagado' })
  const text = `✅ ¡Pago confirmado! Recibimos ${formatCOP(order.amount)} del pedido *${order.code}*. Ya te estamos alistando tu ${order.product}. Te escribimos para coordinar la entrega o recogida.`
  await queueMessage(storeId, order.phone, text)
  await appendMessage(storeId, order.phone, 'assistant', text, { by: 'sistema' })
}

export async function rejectPayment(storeId, id, { by = 'encargado', reason = '' } = {}) {
  const db = await getDb()
  const order = await db.collection('orders').findOne({ _id: orderId(id), storeId })
  if (!order) throw new Error('Pedido no encontrado')
  await db.collection('orders').updateOne(
    { _id: order._id },
    {
      $set: {
        status: 'rechazado',
        'payment.checks.encargado': { ok: false, by, note: reason, at: new Date() },
        updatedAt: new Date(),
      },
    },
  )
  const text = `Hola, revisamos el pago del pedido *${order.code}* y todavía no nos aparece en la cuenta${reason ? ` (${reason})` : ''}. ¿Nos confirmas por favor el comprobante o si la transferencia sigue en proceso? 🙏`
  await queueMessage(storeId, order.phone, text)
  await appendMessage(storeId, order.phone, 'assistant', text, { by: 'sistema' })
}

export async function setOrderStatus(storeId, id, status) {
  const allowed = ['entregado', 'cancelado', 'pendiente_pago']
  if (!allowed.includes(status)) throw new Error('Estado no permitido')
  const db = await getDb()
  const res = await db.collection('orders').updateOne({ _id: orderId(id), storeId }, { $set: { status, updatedAt: new Date() } })
  if (!res.matchedCount) throw new Error('Pedido no encontrado')
}
