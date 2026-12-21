import fs from 'node:fs/promises'
import path from 'node:path'
import { currentStoreId } from '@/lib/session.js'
import { RECEIPTS_DIR, getReceiptFile } from '@/lib/agents/receipts.js'

const TYPES = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' }

// Sirve un comprobante de la tienda de la sesión. Están en Mongo; los más
// viejos, en el disco (storage/comprobantes/<tienda>/).
export async function GET(_request, { params }) {
  const storeId = await currentStoreId()
  if (!storeId) return new Response('No autorizado', { status: 401 })
  const name = path.basename(decodeURIComponent(params.file))
  if (!/^PED-\d+-\d+\.(jpg|png|pdf)$/.test(name)) return new Response('No encontrado', { status: 404 })
  const headers = (type) => ({ 'Content-Type': type, 'Cache-Control': 'private, no-store' })
  const stored = await getReceiptFile(storeId, name)
  if (stored) return new Response(stored.data, { headers: headers(stored.contentType) })
  try {
    const data = await fs.readFile(path.join(RECEIPTS_DIR, storeId, name))
    return new Response(data, { headers: headers(TYPES[name.split('.').pop()]) })
  } catch {
    return new Response('No encontrado', { status: 404 })
  }
}
