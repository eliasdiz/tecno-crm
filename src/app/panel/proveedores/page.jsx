import { listSuppliers } from '@/lib/crm/prices.js'
import { requirePanel } from '@/lib/session.js'
import { PageTitle, plain } from '@/components/ui.jsx'
import SuppliersManager from './SuppliersManager.jsx'

export default async function SuppliersPage() {
  const { storeId } = await requirePanel('proveedores')
  const suppliers = await listSuppliers(storeId)
  return (
    <div>
      <PageTitle>Proveedores</PageTitle>
      <p className="mb-4 text-sm text-slate-500">
        Cada hora se leen los chats de los proveedores activos en el WhatsApp donde mandan sus listas (texto, foto o PDF) y
        se actualiza la tabla de precios. Usa el mismo número con el que te escriben. Nunca se les envía nada.
      </p>
      <SuppliersManager suppliers={plain(suppliers)} />
    </div>
  )
}
