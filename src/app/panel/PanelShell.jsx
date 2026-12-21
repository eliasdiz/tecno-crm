'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CreditCard,
  Globe,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Smartphone,
  Store,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react'

const ICONS = {
  '/panel': Home,
  '/panel/conversaciones': MessageSquare,
  '/panel/pagos': CreditCard,
  '/panel/precios': Tag,
  '/panel/proveedores': Truck,
  '/panel/usuarios': Users,
  '/panel/pagina': Globe,
  '/panel/whatsapp': Smartphone,
  '/panel/config': Settings,
}

function isActive(pathname, href) {
  return href === '/panel' ? pathname === '/panel' : pathname === href || pathname.startsWith(`${href}/`)
}

/** Panel con menú lateral. En celular el menú se abre con el botón ☰. */
export default function PanelShell({ nav, store, user, loginPath, superadmin, children }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => setOpen(false), [pathname])

  async function logout() {
    await fetch('/api/login', { method: 'DELETE' })
    window.location.href = loginPath
  }

  const brand = (
    <span className="flex min-w-0 items-center gap-2.5">
      {store.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={store.logo} alt="" className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white object-contain" />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand font-bold text-brand-ink">
          {store.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="truncate font-semibold text-slate-800">{store.name}</span>
    </span>
  )

  return (
    <div className="min-h-screen md:flex">
      {/* Barra superior solo en celular */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5 md:hidden">
        <button onClick={() => setOpen(true)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" aria-label="Abrir menú">
          <Menu size={20} />
        </button>
        {brand}
      </header>

      {open && <div className="fixed inset-0 z-40 bg-slate-900/40 md:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-4">
          {brand}
          <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Cerrar menú">
            <X size={18} />
          </button>
        </div>

        {superadmin && (
          <div className="mx-3 mt-3 rounded-lg bg-slate-900 px-3 py-2 text-xs text-slate-200">
            <p>
              Super admin · viendo <b>{store.name}</b>
              {!store.active && ' (inactiva)'}
            </p>
            <Link href="/admin" className="mt-1 inline-flex items-center gap-1 underline">
              <Store size={12} /> Cambiar de tienda
            </Link>
          </div>
        )}

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {nav.map(([href, label]) => {
            const Icon = ICONS[href] ?? Home
            const active = isActive(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  active ? 'bg-brand-tint font-medium text-brand-text' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon size={18} className={active ? 'text-brand-text' : 'text-slate-400'} />
                {label}
              </Link>
            )
          })}
        </nav>

        <div className="border-t border-slate-100 px-4 py-3">
          <p className="truncate text-sm font-medium text-slate-700">{user.name}</p>
          <p className="truncate text-xs text-slate-500">{user.role}</p>
          <button onClick={logout} className="mt-2 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-rose-600">
            <LogOut size={16} /> Salir
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  )
}
