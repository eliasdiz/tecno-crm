import { requirePanel } from '@/lib/session.js'
import { listUsers } from '@/lib/users.js'
import { PageTitle, plain } from '@/components/ui.jsx'
import UsersManager from './UsersManager.jsx'

export default async function UsersPage() {
  const { storeId, user } = await requirePanel('usuarios')
  const users = await listUsers(storeId)
  return (
    <div>
      <PageTitle>Usuarios</PageTitle>
      <p className="mb-4 text-sm text-slate-500">
        <b>Dueño</b>: todo el panel, incluidos costos, proveedores, configuración y usuarios. <b>Vendedor</b>: conversaciones
        y pagos (ve los pedidos pero no confirma pagos), sin costos ni configuración.
      </p>
      <UsersManager users={plain(users)} meId={user._id} />
    </div>
  )
}
