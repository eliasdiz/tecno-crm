import { listOrders } from '@/lib/crm/orders.js'
import { requirePanel } from '@/lib/session.js'
import { can } from '@/lib/permissions.js'
import { PageTitle, plain } from '@/components/ui.jsx'
import OrdersTable from './OrdersTable.jsx'

export default async function PaymentsPage({ searchParams }) {
  const { storeId, user } = await requirePanel('pagos')
  const orders = await listOrders(storeId, { status: searchParams?.estado })
  return (
    <div>
      <PageTitle>Pedidos y pagos</PageTitle>
      <p className="mb-4 text-sm text-slate-500">
        El pago se confirma solo después de verlo en la app del banco. La lectura automática del comprobante y sus
        alertas son una ayuda, no una prueba.
      </p>
      <OrdersTable orders={plain(orders)} canConfirm={can(user, 'pagos.confirmar')} />
    </div>
  )
}
