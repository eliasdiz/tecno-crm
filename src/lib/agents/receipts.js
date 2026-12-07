import fs from 'node:fs/promises'
import path from 'node:path'
import { extractJson } from '../llm.js'
import { attachReceipt } from '../crm/orders.js'
import { appendMessage } from '../crm/leads.js'

// Lectura de comprobantes de transferencia. Es solo una ayuda para el
// encargado: el pago se confirma a mano, viéndolo en la app del banco.

const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    esComprobante: { type: 'boolean', description: 'true si la imagen es un comprobante de transferencia o pago' },
    banco: { type: 'string' },
    valor: { type: ['number', 'null'], description: 'Valor transferido en pesos, número entero' },
    fecha: { type: 'string', description: 'Fecha y hora en formato ISO (YYYY-MM-DDTHH:mm) si aparece' },
    referencia: { type: 'string', description: 'Descripción/referencia/mensaje escrito por quien transfirió' },
    numeroComprobante: { type: 'string', description: 'Número de comprobante, aprobación o transacción' },
    cuentaDestino: { type: 'string', description: 'Cuenta o llave de destino visible (últimos dígitos)' },
  },
  required: ['esComprobante'],
}

// Cada tienda guarda sus comprobantes en su carpeta.
export const RECEIPTS_DIR = path.resolve(process.cwd(), 'storage', 'comprobantes')

export async function handleReceipt(order, image) {
  const dir = path.join(RECEIPTS_DIR, order.storeId)
  await fs.mkdir(dir, { recursive: true })
  const ext = image.mimeType.includes('png') ? 'png' : image.mimeType.includes('pdf') ? 'pdf' : 'jpg'
  const fileName = `${order.code}-${Date.now()}.${ext}`
  await fs.writeFile(path.join(dir, fileName), Buffer.from(image.data, 'base64'))

  let extracted = null
  if (!image.mimeType.includes('pdf')) {
    extracted = await extractJson({
      instruction:
        'Lees comprobantes de transferencias bancarias colombianas (Bancolombia, Nequi, Daviplata, Bre-B, otros bancos). Extrae solo lo que se ve; no inventes. Valores en pesos como número entero.',
      text: 'Extrae los datos del comprobante.',
      image,
      schema: RECEIPT_SCHEMA,
    }).catch((error) => {
      console.error('[receipts] no se pudo leer el comprobante', error)
      return null
    })
  }

  await attachReceipt(order, { filePath: fileName, extracted })
  const text = `¡Recibido! 🙌 El encargado está verificando tu pago del pedido *${order.code}* y te confirmamos por aquí en un momento.`
  await appendMessage(order.storeId, order.phone, 'user', '[El cliente envió un comprobante de pago]')
  await appendMessage(order.storeId, order.phone, 'assistant', text, { by: 'sistema' })
  return text
}
