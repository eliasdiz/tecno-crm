import { getLogo } from '@/lib/storeAssets.js'
import { isValidStoreSlug } from '@/lib/stores.js'

export const dynamic = 'force-dynamic'

// Logo público de la tienda. La URL lleva ?v=<fecha>, así que se puede
// guardar en caché mucho tiempo: un logo nuevo tiene otra URL.
export async function GET(_request, { params }) {
  if (!isValidStoreSlug(params.store)) return new Response('No encontrado', { status: 404 })
  const logo = await getLogo(params.store)
  if (!logo) return new Response('No encontrado', { status: 404 })
  return new Response(Buffer.from(logo.data.buffer), {
    headers: {
      'Content-Type': logo.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
