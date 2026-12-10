// Adjuntos de las listas de proveedores (chat o canal), listos para la IA.
import { isSpreadsheet, spreadsheetToText } from '../src/lib/spreadsheet.js'

/**
 * Descarga el adjunto de un mensaje de whatsapp-web.js:
 * - foto o PDF → { mimeType, data } (la IA los ve directamente)
 * - Excel (.xlsx) o CSV → { text }
 * - otro formato (.xls viejo, audio, video…) o error → null
 */
export async function mediaForList(msg, log = console.log) {
  const media = await msg.downloadMedia().catch(() => null)
  if (!media?.data) return null
  const mimeType = media.mimetype.split(';')[0]
  if (/^image\/|^application\/pdf$/.test(mimeType)) return { mimeType, data: media.data }
  if (isSpreadsheet(mimeType, media.filename ?? '')) {
    try {
      const text = spreadsheetToText({ data: media.data, mimeType, filename: media.filename ?? '' })
      return text ? { text } : null
    } catch (error) {
      log(`⚠️  No se pudo leer el archivo ${media.filename ?? ''}: ${error.message}`)
      return null
    }
  }
  return null
}
