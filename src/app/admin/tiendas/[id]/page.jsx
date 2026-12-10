import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getStore, storeUrl } from '@/lib/stores.js'
import { listUsers } from '@/lib/users.js'
import { PageTitle, fmtDate, plain } from '@/components/ui.jsx'
import { ROLES } from '@/lib/permissions.js'
import { enterStoreAction } from '../../actions.js'
import StoreEditor from './StoreEditor.jsx'

export default async function StoreAdminPage({ params }) {
  const store = await getStore(params.id)
  if (!store) notFound()
  const users = await listUsers(store._id)

  return (
    <div className="space-y-6">
      <PageTitle
        right={
          <div className="flex shrink-0 items-center gap-3">
            <Link href="/admin" className="text-sm text-slate-500">
              ← tiendas
            </Link>
            <form action={enterStoreAction.bind(null, store._id)}>
              <button className="btn-primary">Entrar al panel</button>
            </form>
          </div>
        }
      >
        {store.name}{' '}
        <a href={`/${store._id}`} target="_blank" rel="noopener noreferrer" className="font-mono text-sm font-normal text-emerald-700 hover:underline">
          {storeUrl(store)}
        </a>
      </PageTitle>

      <StoreEditor
        storeId={store._id}
        basics={plain({ name: store.name, active: store.active, domains: store.domains.join(', '), whatsapp: store.whatsapp })}
      />

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-semibold">Usuarios de la tienda</h2>
        <table className="table table-stack">
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Último ingreso</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={String(u._id)}>
                <td>
                  {u.name || '—'} <span className="text-xs text-slate-500">{u.email}</span>
                </td>
                <td data-label="Rol">{ROLES[u.role]}</td>
                <td data-label="Estado" className="text-xs">{u.active ? 'activo' : 'inactivo'}</td>
                <td data-label="Último ingreso" className="text-xs text-slate-500">{fmtDate(u.lastLoginAt)}</td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-slate-500">
                  Sin usuarios: crea el dueño abajo.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  )
}
