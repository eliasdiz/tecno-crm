import { notFound } from 'next/navigation'
import { getPublicStore } from '@/lib/stores.js'
import { StoreLanding, storeMetadata } from '@/components/landing/StoreLanding.jsx'

export const dynamic = 'force-dynamic'

// midominio.com/<tienda>: la landing de la tienda, con su marca.
export async function generateMetadata({ params }) {
  const store = await getPublicStore(params.store)
  return store ? storeMetadata(store) : { title: 'No encontrado' }
}

export default async function StorePage({ params }) {
  const store = await getPublicStore(params.store)
  if (!store) notFound()
  return <StoreLanding store={store} />
}
