import { notFound } from 'next/navigation'
import { getPublicStore } from '@/lib/stores.js'
import LoginForm from '@/app/login/LoginForm.jsx'
import { themeVars } from '@/lib/brand.js'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }) {
  const store = await getPublicStore(params.store)
  const icon = store?.landing?.favicon
  return { title: store ? `${store.name} · Entrar` : 'No encontrado', robots: { index: false }, icons: icon ? { icon } : undefined }
}

// midominio.com/<tienda>/login: solo entran los usuarios de esa tienda (y el super admin).
export default async function StoreLoginPage({ params }) {
  const store = await getPublicStore(params.store)
  if (!store) notFound()
  return (
    <main className="flex min-h-screen items-center justify-center" style={themeVars(store.landing?.theme, 'light')}>
      <LoginForm title={store.name} logo={store.landing?.logo ?? null} storeId={store._id} />
    </main>
  )
}
