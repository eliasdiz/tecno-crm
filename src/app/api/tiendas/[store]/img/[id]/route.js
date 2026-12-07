import { getImage } from '@/lib/storeAssets.js'
import { isValidStoreSlug } from '@/lib/stores.js'

export const dynamic = 'force-dynamic'

// Foto pública de la página de una tienda. Cada foto tiene su propio id (una
// foto nueva es otra URL), así que se guarda en caché para siempre.
export async function GET(_request, { params }) {
  if (!isValidStoreSlug(params.store)) return new Response('No encontrado', { status: 404 })
  const img = await getImage(params.store, params.id)
  if (!img) return new Response('No encontrado', { status: 404 })
  return new Response(Buffer.from(img.data.buffer), {
    headers: {
      'Content-Type': img.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
