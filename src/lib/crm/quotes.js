// Precio para el cliente: lo busca el Agente A (herramienta `cotizar`) en la
// tabla de precios de la tienda, que se llena sola con las listas de sus
// proveedores. Si el precio más barato tiene dudas (sin estado, usado sin
// batería, promo muy barata) se le confirma al proveedor antes de dárselo al
// cliente (ver supplierQueries.js). Si no hay un precio reciente, se le avisa
// al encargado para que responda él.

import { getDb } from '../db.js'
import { getSettings } from './settings.js'
import { notifyManager } from './messaging.js'
import { findOffers } from './prices.js'
import { updateLead } from './leads.js'
import { needsConfirmation, requestConfirmation, withinQueryHours, confirmationIsFresh } from './supplierQueries.js'
import { describeProduct, hasColor, listColors, productKey, salePrice, formatCOP, normalizeCondition } from '../util.js'
import { offerSalePrice } from './managerReplies.js'

function offerSummary(offer, settings) {
  const confirmed = confirmationIsFresh(offer) ? offer.confirmation : null
  return {
    producto: describeProduct({ ...offer, color: '', estado: confirmed?.estado || offer.estado }),
    colores: listColors(offer.color),
    precioCliente: offerSalePrice(offer, settings),
    precioClienteTexto: formatCOP(offerSalePrice(offer, settings)),
    tiempoEntrega: offer.deliveryTime || 'por confirmar',
    detalle: [
      confirmed ? 'confirmado con bodega hace poco' : '',
      confirmed?.bateria ? `batería ${confirmed.bateria}` : '',
      confirmed?.detalles || offer.descripcion || '',
    ]
      .filter(Boolean)
      .join(' · '),
  }
}

// Opciones además de la mejor: otros proveedores u otros colores con otro precio.
const MAX_ALTERNATIVES = 4

const MISS_ALERT_COOLDOWN_MS = 2 * 3600000

/**
 * `product` = { tipo, categoria, marca, modelo, capacidad, estado, color }.
 * Devuelve { estado: 'listo' | 'confirmando' | 'sin_precio' | 'encargado', ... }.
 */
export async function lookupPrice(storeId, phone, product) {
  const settings = await getSettings(storeId)

  // El cliente quiere VENDER su equipo: eso lo evalúa el encargado en persona.
  if (product.tipo === 'venta') {
    await notifyManager(storeId, {
      type: 'compra_a_cliente',
      phone,
      text: `📲 Un cliente quiere vendernos: ${describeProduct(product)}\nCliente: +${phone}\nRevisa la conversación en el panel o dime qué le ofrecemos.`,
      product,
    })
    return {
      estado: 'encargado',
      mensaje: 'El encargado revisa la oferta de compra; puede pedir fotos o que traiga el equipo a la tienda.',
    }
  }

  const found = await findOffers(storeId, product, { maxAgeHours: settings.precioVigenteHoras })
  // Siempre la más barata, entre proveedores y dentro de cada uno. Si pidió un
  // color, la más barata en ese color va primero.
  const inColor = found.filter((o) => hasColor(o.color, product.color))
  const offers = [...inColor, ...found.filter((o) => !inColor.includes(o))]
  if (offers.length) {
    await updateLead(storeId, phone, { stage: 'cotizando', interest: product })
    const best = offers[0]
    const reasons = settings.consultarProveedores ? needsConfirmation(best, found, product) : []
    if (reasons.length) {
      // Otra opción para ofrecer mientras tanto: con estado claro y sin ser una promo rara.
      const other = offers
        .slice(1)
        .find((o) => !needsConfirmation(o, found, product).some((r) => r === 'estado' || r === 'precio'))
      const query = await requestConfirmation(storeId, { offer: best, reasons, customerPhone: phone })
      if (query) {
        return {
          estado: 'confirmando',
          mensaje: withinQueryHours(settings)
            ? 'Se está confirmando disponibilidad y estado de la opción más barata; en unos minutos hay respuesta.'
            : `Se confirma disponibilidad y estado mañana desde las ${settings.consultaHoraInicio}:00.`,
          alternativa: other ? offerSummary(other, settings) : null,
        }
      }
      // El proveedor no tiene número para preguntarle: se cotiza otra opción
      // clara o, si no hay, esta misma aclarando que el estado se confirma.
      if (other) return { estado: 'listo', mejor: offerSummary(other, settings), alternativas: [] }
      return {
        estado: 'listo',
        mejor: offerSummary(best, settings),
        alternativas: [],
        nota: 'Estado y condiciones sin confirmar: dile el precio aclarando que le confirmas el estado exacto (batería, si es nuevo o usado) antes de apartarlo.',
      }
    }
    return {
      estado: 'listo',
      mejor: offerSummary(offers[0], settings),
      alternativas: offers.slice(1, 1 + MAX_ALTERNATIVES).map((o) => offerSummary(o, settings)),
    }
  }

  // No hay en el estado que pidió, pero sí en el otro (pidió nuevo y solo hay
  // usado, o al revés): se le ofrece eso sin molestar al encargado.
  if (normalizeCondition(product.estado)) {
    const [otherState] = (
      await findOffers(storeId, { ...product, estado: '' }, { maxAgeHours: settings.precioVigenteHoras })
    ).filter((o) => normalizeCondition(o.estado) && normalizeCondition(o.estado) !== normalizeCondition(product.estado))
    if (otherState) {
      await updateLead(storeId, phone, { stage: 'cotizando', interest: product })
      return {
        estado: 'sin_precio',
        enOtroEstado: offerSummary(otherState, settings),
        mensaje: `No hay ${product.estado}, pero sí ${otherState.estado}. Ofrécele esa opción con su precio y pregúntale si le sirve.`,
      }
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
      text: `❓ +${phone} pregunta por ${describeProduct(product)} y no está en las listas recientes.${last}\nDime el precio (y el color si quieres).`,
      product,
    })
  }
  await updateLead(storeId, phone, { stage: 'cotizando', interest: product, needsHuman: true })
  return { estado: 'sin_precio' }
}
