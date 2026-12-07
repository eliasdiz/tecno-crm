// Precio para el cliente: lo busca el Agente A (herramienta `cotizar`) en la
// tabla de precios de la tienda, que se llena sola con las listas de sus
// proveedores. Si no hay un precio reciente, no se le pregunta a nadie: se le
// avisa al encargado para que responda él.

import { getDb } from '../db.js'
import { getSettings } from './settings.js'
import { notifyManager } from './messaging.js'
import { findOffers } from './prices.js'
import { updateLead } from './leads.js'
import { describeProduct, productKey, salePrice, formatCOP } from '../util.js'

function offerSummary(offer, settings) {
  return {
    producto: describeProduct(offer),
    precioCliente: salePrice(offer.cost, settings),
    precioClienteTexto: formatCOP(salePrice(offer.cost, settings)),
    tiempoEntrega: offer.deliveryTime || 'por confirmar',
    detalle: offer.descripcion || '',
  }
}

const MISS_ALERT_COOLDOWN_MS = 2 * 3600000

/**
 * `product` = { tipo, categoria, marca, modelo, capacidad, estado, color }.
 * Devuelve { estado: 'listo' | 'sin_precio' | 'encargado', ... }.
 */
export async function lookupPrice(storeId, phone, product) {
  const settings = await getSettings(storeId)

  // El cliente quiere VENDER su equipo: eso lo evalúa el encargado en persona.
  if (product.tipo === 'venta') {
    await notifyManager(storeId, {
      type: 'compra_a_cliente',
      phone,
      text: `📲 Un cliente quiere vendernos: ${describeProduct(product)}\nCliente: +${phone}\nRevisa la conversación en el panel.`,
    })
    return {
      estado: 'encargado',
      mensaje: 'El encargado revisa la oferta de compra; puede pedir fotos o que traiga el equipo a la tienda.',
    }
  }

  const offers = await findOffers(storeId, product, { maxAgeHours: settings.precioVigenteHoras })
  if (offers.length) {
    await updateLead(storeId, phone, { stage: 'cotizando', interest: product })
    return {
      estado: 'listo',
      mejor: offerSummary(offers[0], settings),
      alternativas: offers.slice(1, 3).map((o) => offerSummary(o, settings)),
    }
  }

  // Sin precio vigente: queda registrado (sirve para saber qué piden y no
  // está en las listas) y se avisa al encargado una sola vez por producto.
  const db = await getDb()
  const key = productKey(product)
  const [lastKnown] = await findOffers(storeId, product)
  const recent = await db
    .collection('priceMisses')
    .findOne({ storeId, phone, key, at: { $gte: new Date(Date.now() - MISS_ALERT_COOLDOWN_MS) } })
  await db.collection('priceMisses').insertOne({
    storeId,
    phone,
    key,
    product,
    description: describeProduct(product),
    lastKnown: lastKnown
      ? { supplierName: lastKnown.supplierName, cost: lastKnown.cost, updatedAt: lastKnown.updatedAt }
      : null,
    at: new Date(),
  })
  if (!recent) {
    // El aviso lo ven también los vendedores: precio al cliente, nunca el costo.
    const last = lastKnown
      ? `\nÚltimo precio al cliente según listas: ${formatCOP(salePrice(lastKnown.cost, settings))} (lista del ${new Date(lastKnown.updatedAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}, ya vencida).`
      : '\nNo aparece en ninguna lista.'
    await notifyManager(storeId, {
      type: 'sin_precio',
      phone,
      text: `❓ +${phone} pregunta por ${describeProduct(product)} y no está en las listas recientes.${last}\nRespóndele tú desde el chat.`,
    })
  }
  await updateLead(storeId, phone, { stage: 'cotizando', interest: product, needsHuman: true })
  return { estado: 'sin_precio' }
}
