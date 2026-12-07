import Link from 'next/link'
import LogoutButton from '@/components/LogoutButton.jsx'
import { requireSuperadmin } from '@/lib/session.js'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Super admin', robots: { index: false } }

export default async function AdminLayout({ children }) {
  const user = await requireSuperadmin()
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-800 bg-slate-900 text-slate-100">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <Link href="/admin" className="font-semibold">
            Super admin
          </Link>
          <span className="text-sm text-slate-400">Tiendas</span>
          <div className="ml-auto flex items-center gap-3 text-xs text-slate-400">
            <span>{user.email}</span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  )
}
