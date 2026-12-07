import Link from 'next/link'
import { getDb } from '@/lib/db.js'
import { requirePanel } from '@/lib/session.js'
import { describeProduct } from '@/lib/util.js'
import { Badge, PageTitle, Score, fmtDate } from '@/components/ui.jsx'

export default async function ConversationsPage({ searchParams }) {
  const { storeId } = await requirePanel('conversaciones')
  const stage = searchParams?.etapa
  const db = await getDb()
  const leads = await db
    .collection('leads')
    .find(stage ? { storeId, stage } : { storeId }, { projection: { messages: { $slice: -1 } } })
    .sort({ lastMessageAt: -1 })
    .limit(200)
    .toArray()

  return (
    <div>
      <PageTitle>Conversaciones</PageTitle>
      <div className="mb-3 flex gap-2 text-sm">
        {['', 'nuevo', 'cotizando', 'interesado', 'pago_pendiente', 'pagado', 'perdido'].map((s) => (
          <Link
            key={s || 'todas'}
            href={s ? `/panel/conversaciones?etapa=${s}` : '/panel/conversaciones'}
            className={`rounded-full px-3 py-1 ${stage === s || (!stage && !s) ? 'bg-brand text-brand-ink' : 'bg-white border border-slate-200'}`}
          >
            {s ? s.replace('_', ' ') : 'todas'}
          </Link>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Interés</th>
              <th>Etapa</th>
              <th>Intención</th>
              <th>Último mensaje</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.phone}>
                <td>
                  <Link href={`/panel/conversaciones/${l.phone}`} className="font-medium text-brand-text hover:underline">
                    {l.name || 'Sin nombre'}
                  </Link>
                  <div className="text-xs text-slate-500">+{l.phone}</div>
                  {l.botPausedUntil && new Date(l.botPausedUntil) > new Date() && (
                    <span className="badge bg-amber-100 text-amber-800">bot en pausa</span>
                  )}
                  {l.needsHuman && <span className="badge ml-1 bg-rose-100 text-rose-800">pide encargado</span>}
                </td>
                <td>{l.interest ? describeProduct(l.interest) : '—'}</td>
                <td>
                  <Badge value={l.stage} />
                </td>
                <td>
                  <Score value={l.score} />
                </td>
                <td className="max-w-xs">
                  <div className="truncate text-slate-600">{l.messages?.[0]?.content ?? ''}</div>
                  <div className="text-xs text-slate-400">{fmtDate(l.lastMessageAt)}</div>
                </td>
              </tr>
            ))}
            {leads.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-500">
                  Todavía no hay conversaciones.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
