import { requirePanel } from '@/lib/session.js'
import { PANEL_NAV, ROLES, can } from '@/lib/permissions.js'
import { loginPathFor } from '@/lib/auth.js'
import { themeVars } from '@/lib/brand.js'
import PanelShell from './PanelShell.jsx'

export const dynamic = 'force-dynamic'

// El panel lleva la marca de la tienda del usuario, no la del dominio.
export async function generateMetadata() {
  const { store } = await requirePanel('inicio')
  const icon = store.landing?.favicon
  return { title: `${store.name} · Panel`, robots: { index: false }, icons: icon ? { icon } : undefined }
}

export default async function PanelLayout({ children }) {
  const { user, store } = await requirePanel('inicio')
  const nav = PANEL_NAV.filter(([, , perm]) => can(user, perm)).map(([href, label]) => [href, label])

  return (
    <div style={themeVars(store.landing?.theme, 'light')}>
      <PanelShell
        nav={nav}
        store={{ name: store.name, logo: store.landing?.logo ?? null, active: store.active }}
        user={{ name: user.name || user.email, role: ROLES[user.role] }}
        loginPath={user.role === 'superadmin' ? '/login' : loginPathFor(store._id)}
        superadmin={user.role === 'superadmin'}
      >
        {children}
      </PanelShell>
    </div>
  )
}
