import { listFollowedChannels, listSuppliers } from '@/lib/crm/prices.js'
import { describeAnswer, listRecentQueries } from '@/lib/crm/supplierQueries.js'
import { requirePanel } from '@/lib/session.js'
import { PageTitle, fmtDate, plain } from '@/components/ui.jsx'
import { describeProduct } from '@/lib/util.js'
import SuppliersManager from './SuppliersManager.jsx'

const STATUS = {
  pendiente: ['Por enviar', 'text-slate-500'],
  enviando: ['Enviando', 'text-slate-500'],
  enviada: ['Esperando respuesta', 'text-amber-600'],
  respondida: ['Respondió', 'text-emerald-700'],
  sin_respuesta: ['No respondió a tiempo', 'text-rose-600'],
  no_enviada: ['No se envió', 'text-rose-600'],
}

export default async function SuppliersPage() {
  const { storeId } = await requirePanel('proveedores')
  const [suppliers, channels, queries] = await Promise.all([
    listSuppliers(storeId),
    listFollowedChannels(storeId),
    listRecentQueries(storeId, { limit: 20 }),
  ])
  return (
    <div className="space-y-6">
      <div>
        <PageTitle>Proveedores</PageTitle>
        <p className="mb-4 text-sm text-slate-500">
          Cada hora se leen los chats y los canales de los proveedores activos en el WhatsApp donde mandan sus listas
          (texto, foto, PDF o Excel) y se actualiza la tabla de precios. Usa el mismo número con el que te escriben y, si
          publican en un canal, elígelo. Solo se les escribe para confirmar un precio con dudas (ver Configuración).
        </p>
        <SuppliersManager
          suppliers={plain(suppliers)}
          channels={plain(channels.map((c) => ({ id: c.channelId, name: c.name })))}
        />
      </div>

      <section className="card">
        <h2 className="mb-1 font-semibold">Consultas a proveedores</h2>
        <p className="mb-3 text-xs text-slate-500">
          Preguntas que se les hicieron para confirmar un precio dudoso antes de dárselo a un cliente.
        </p>
        {queries.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {queries.map((q) => {
              const [label, color] = STATUS[q.status] ?? [q.status, 'text-slate-500']
              return (
                <li key={String(q._id)} className="flex flex-col gap-1 py-2 md:flex-row md:items-start md:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {describeProduct(q.product)} · {q.supplierName}
                    </div>
                    {q.question && <div className="text-xs text-slate-500">“{q.question}”</div>}
                    {q.answer && <div className="text-xs">Respuesta: {describeAnswer(q.answer)}</div>}
                    {q.error && <div className="text-xs text-rose-600">{q.error}</div>}
                  </div>
                  <div className="shrink-0 text-xs md:text-right">
                    <div className={color}>{label}</div>
                    <div className="text-slate-500">{fmtDate(q.sentAt ?? q.createdAt)}</div>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Todavía no hay consultas.</p>
        )}
      </section>
    </div>
  )
}
