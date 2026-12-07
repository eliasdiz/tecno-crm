import { headers } from 'next/headers'
import Link from 'next/link'
import { getStoreByDomain } from '@/lib/stores.js'
import { StoreLanding } from '@/components/landing/StoreLanding.jsx'

export const dynamic = 'force-dynamic'

// Raíz. Las tiendas viven en midominio.com/<tienda>. Si una tienda trae su
// propio dominio (opcional), su landing también se ve en la raíz de ese dominio.
export default async function HomePage() {
  const store = await getStoreByDomain(headers().get('host'))
  if (store) return <StoreLanding store={store} />
  return (
    <main className="flex min-h-screen items-center justify-center">
      <Link href="/login" className="btn-primary">
        Entrar
      </Link>
    </main>
  )
}
