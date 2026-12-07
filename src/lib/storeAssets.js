import { randomBytes } from 'node:crypto'
import { Binary } from 'mongodb'
import { getDb } from './db.js'

// Imágenes de cada tienda, guardadas en Mongo para no depender del disco del
// servidor. Rutas públicas (la landing y el login las usan):
//   /api/tiendas/<tienda>/logo        el logo (y favicon)
//   /api/tiendas/<tienda>/img/<id>    fotos de la página: portada, catálogo, categorías

export const LOGO_MAX_BYTES = 1024 * 1024
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024

// Solo formatos de mapa de bits, revisados por sus primeros bytes. SVG no:
// puede llevar scripts y se serviría desde nuestro dominio.
const SIGNATURES = [
  ['image/png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/webp', (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'],
]

export function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null
  return SIGNATURES.find(([, test]) => test(buffer))?.[0] ?? null
}

export function logoUrl(storeId, version = Date.now()) {
  return `/api/tiendas/${storeId}/logo?v=${version}`
}

/** Guarda el logo y devuelve su URL (con versión, para que el navegador no use el viejo). */
export async function saveLogo(storeId, buffer) {
  if (buffer.length > LOGO_MAX_BYTES) throw new Error('El logo debe pesar menos de 1 MB')
  const contentType = detectImageType(buffer)
  if (!contentType) throw new Error('El logo debe ser PNG, JPG o WebP')
  const db = await getDb()
  const updatedAt = new Date()
  await db
    .collection('storeAssets')
    .updateOne(
      { _id: `${storeId}:logo` },
      { $set: { storeId, kind: 'logo', contentType, data: new Binary(buffer), size: buffer.length, updatedAt } },
      { upsert: true },
    )
  return logoUrl(storeId, updatedAt.getTime())
}

export async function getLogo(storeId) {
  const db = await getDb()
  return db.collection('storeAssets').findOne({ _id: `${storeId}:logo` })
}

export async function deleteLogo(storeId) {
  const db = await getDb()
  await db.collection('storeAssets').deleteOne({ _id: `${storeId}:logo` })
}

/** Guarda una foto de la página y devuelve su URL. */
export async function saveImage(storeId, buffer) {
  if (buffer.length > IMAGE_MAX_BYTES) throw new Error('La imagen debe pesar menos de 2 MB')
  const contentType = detectImageType(buffer)
  if (!contentType) throw new Error('La imagen debe ser PNG, JPG o WebP')
  const id = randomBytes(8).toString('hex')
  const db = await getDb()
  await db.collection('storeAssets').insertOne({
    _id: `${storeId}:img:${id}`,
    storeId,
    kind: 'img',
    contentType,
    data: new Binary(buffer),
    size: buffer.length,
    updatedAt: new Date(),
  })
  return `/api/tiendas/${storeId}/img/${id}`
}

export async function getImage(storeId, id) {
  if (!/^[a-f0-9]{16}$/.test(id)) return null
  const db = await getDb()
  return db.collection('storeAssets').findOne({ _id: `${storeId}:img:${id}` })
}

/**
 * Borra las fotos que ya no usa la página. Las subidas hace menos de un día
 * se dejan: pueden ser de un formulario que todavía no se ha guardado.
 */
export async function deleteUnusedImages(storeId, usedUrls) {
  const used = new Set(usedUrls.map((u) => u.split('/img/')[1]).filter(Boolean).map((id) => `${storeId}:img:${id}`))
  const db = await getDb()
  const old = await db
    .collection('storeAssets')
    .find({ storeId, kind: 'img', updatedAt: { $lt: new Date(Date.now() - 24 * 3600 * 1000) } }, { projection: { _id: 1 } })
    .toArray()
  const unused = old.map((a) => a._id).filter((id) => !used.has(id))
  if (unused.length) await db.collection('storeAssets').deleteMany({ _id: { $in: unused } })
  return unused.length
}
