import { headers } from 'next/headers'
import { getStoreByDomain } from '@/lib/stores.js'
import LoginForm from './LoginForm.jsx'

export const dynamic = 'force-dynamic'

// Login general (super admin). Las tiendas usan midominio.com/<tienda>/login,
// o /login en su dominio propio.
export default async function LoginPage({ searchParams }) {
  const store = await getStoreByDomain(headers().get('host'))
  return (
    <main className="flex min-h-screen items-center justify-center">
      <LoginForm
        title={store ? store.name : 'Entrar'}
        logo={store?.landing?.logo ?? null}
        storeId={store?._id ?? null}
        notice={searchParams?.inactiva ? 'Esta tienda está desactivada. Habla con el administrador.' : ''}
      />
    </main>
  )
}
