import Link from 'next/link'
import { getDb } from '@/lib/db.js'
import { listStores, storeUrl } from '@/lib/stores.js'
import { PageTitle, fmtDate } from '@/components/ui.jsx'
import { enterStoreAction } from './actions.js'
import NewStoreForm from './NewStoreForm.jsx'

export default async function AdminPage() {
  const stores = await listStores()
  const db = await getDb()
  const since = new Date(Date.now() - 30 * 86400000)
  const stats = Object.fromEntries(
    await Promise.all(
      stores.map(async (s) => [
        s._id,
        {
          users: await db.collection('users').countDocuments({ storeId: s._id, active: true }),
          leads30: await db.collection('leads').countDocuments({ storeId: s._id, lastMessageAt: { $gte: since } }),
          paid30: await db.collection('orders').countDocuments({ storeId: s._id, status: { $in: ['pagado', 'entregado'] }, createdAt: { $gte: since } }),
        },
      ]),
    ),
  )

  return (
    <div className="space-y-6">
      <PageTitle>Tiendas</PageTitle>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="card overflow-x-auto md:col-span-2">
          <table className="table table-stack">
            <thead>
              <tr>
                <th>Tienda</th>
                <th>Dirección</th>
                <th>Usuarios</th>
                <th>Clientes 30 d</th>
                <th>Pagados 30 d</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s._id} className={s.active ? '' : 'opacity-50'}>
                  <td>
                    <Link href={`/admin/tiendas/${s._id}`} className="font-medium text-emerald-700 hover:underline">
                      {s.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {s._id} · desde {fmtDate(s.createdAt)}
                      {!s.active && ' · inactiva'}
                      {s.whatsapp.testMode && ' · modo prueba'}
                    </div>
                  </td>
                  <td data-label="Dirección" className="text-xs">
                    <a href={`/${s._id}`} target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:underline">
                      {storeUrl(s) || `/${s._id}`}
                    </a>
                    {s.domains.length > 0 && <div className="text-slate-500">también: {s.domains.join(', ')}</div>}
                  </td>
                  <td data-label="Usuarios">{stats[s._id].users}</td>
                  <td data-label="Clientes 30 d">{stats[s._id].leads30}</td>
                  <td data-label="Pagados 30 d">{stats[s._id].paid30}</td>
                  <td className="pt-2">
                    <form action={enterStoreAction.bind(null, s._id)}>
                      <button className="btn-ghost whitespace-nowrap">Entrar al panel</button>
                    </form>
                  </td>
                </tr>
              ))}
              {stores.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No hay tiendas. Crea la primera aquí al lado o corre npm run seed.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <NewStoreForm baseUrl={(process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')} />
      </div>
    </div>
  )
}
