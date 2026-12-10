import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/db.js'
import { getLead } from '@/lib/crm/leads.js'
import { requirePanel } from '@/lib/session.js'
import { describeProduct, formatCOP } from '@/lib/util.js'
import { Badge, PageTitle, Score, fmtDate, plain } from '@/components/ui.jsx'
import ConversationControls from './ConversationControls.jsx'

export default async function ConversationPage({ params }) {
  const { storeId } = await requirePanel('conversaciones')
  const lead = await getLead(storeId, decodeURIComponent(params.phone))
  if (!lead) notFound()
  const db = await getDb()
  const orders = await db.collection('orders').find({ storeId, phone: lead.phone }).sort({ createdAt: -1 }).toArray()
  const paused = lead.botPausedUntil && new Date(lead.botPausedUntil) > new Date()

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      <div className="md:col-span-2">
        <PageTitle right={<Link href="/panel/conversaciones" className="text-sm text-slate-500">← volver</Link>}>
          {lead.name || 'Sin nombre'} <span className="text-base font-normal text-slate-500">+{lead.phone}</span>
        </PageTitle>
        <div className="card max-h-[65vh] space-y-2 overflow-y-auto">
          {lead.messages
            .filter((m) => !m.hidden)
            .map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[80%] whitespace-pre-line rounded-xl px-3 py-2 text-sm ${
                    m.role === 'user' ? 'bg-slate-100' : m.by === 'humano' ? 'bg-amber-100' : 'bg-brand-tint'
                  }`}
                >
                  {m.content}
                  <div className="mt-1 text-right text-[10px] text-slate-500">
                    {m.role === 'user' ? 'cliente' : m.by ?? 'bot'} · {fmtDate(m.at)}
                  </div>
                </div>
              </div>
            ))}
        </div>
        <ConversationControls phone={lead.phone} paused={Boolean(paused)} stage={lead.stage} />
      </div>

      <aside className="space-y-4">
        <div className="card space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">Etapa</span>
            <Badge value={lead.stage} />
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Intención</span>
            <Score value={lead.score} />
          </div>
          {lead.interest && (
            <div>
              <span className="text-slate-500">Interés:</span> {describeProduct(lead.interest)}
            </div>
          )}
          {lead.summary && (
            <div>
              <span className="text-slate-500">Resumen:</span> {lead.summary}
            </div>
          )}
          {lead.signals?.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-slate-600">
              {lead.signals.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
          <div className="text-xs text-slate-500">
            Bot: {paused ? `en pausa hasta ${fmtDate(lead.botPausedUntil)}` : 'activo'}
          </div>
        </div>

        <div className="card text-sm">
          <h3 className="mb-2 font-semibold">Pedidos</h3>
          {orders.length === 0 && <p className="text-slate-500">Sin pedidos.</p>}
          {plain(orders).map((o) => (
            <div key={o.code} className="mb-2 flex justify-between">
              <Link href="/panel/pagos" className="text-brand-text hover:underline">
                {o.code}
              </Link>
              <span>{formatCOP(o.amount)}</span>
              <Badge value={o.status} />
            </div>
          ))}
        </div>
      </aside>
    </div>
  )
}
