import Link from 'next/link'
import { getDb } from '@/lib/db.js'
import { requirePanel } from '@/lib/session.js'
import { formatCOP } from '@/lib/util.js'
import { PageTitle, Score, fmtDate, plain } from '@/components/ui.jsx'
import AlertList from './AlertList.jsx'

export default async function HomePage() {
  const { storeId } = await requirePanel('inicio')
  const db = await getDb()
  const [alerts, toVerify, hotLeads, misses, lastRun, outboxErrors] = await Promise.all([
    db.collection('alerts').find({ storeId, read: false }).sort({ createdAt: -1 }).limit(30).toArray(),
    db.collection('orders').find({ storeId, status: 'comprobante_recibido' }).sort({ updatedAt: -1 }).toArray(),
    db
      .collection('leads')
      .find({ storeId, stage: { $nin: ['pagado', 'perdido'] }, score: { $gte: 50 } })
      .sort({ score: -1, lastMessageAt: -1 })
      .limit(15)
      .toArray(),
    db.collection('priceMisses').find({ storeId, at: { $gte: new Date(Date.now() - 24 * 3600000) } }).sort({ at: -1 }).limit(10).toArray(),
    db.collection('priceSyncRuns').findOne({ storeId }, { sort: { startedAt: -1 } }),
    db.collection('outbox').countDocuments({ storeId, status: { $in: ['error', 'bloqueado'] } }),
  ])

  return (
    <div className="space-y-6">
      <PageTitle>Inicio</PageTitle>

      {outboxErrors > 0 && (
        <div className="card border-rose-200 bg-rose-50 text-sm text-rose-700">
          {outboxErrors} mensaje(s) de WhatsApp no se pudieron enviar (error o bloqueados por modo prueba). Revisa la consola del worker.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 font-semibold">🧾 Pagos por verificar ({toVerify.length})</h2>
          {toVerify.length === 0 && <p className="text-sm text-slate-500">Nada pendiente.</p>}
          <ul className="space-y-2 text-sm">
            {toVerify.map((o) => (
              <li key={o.code} className="flex justify-between gap-2">
                <Link href="/panel/pagos" className="min-w-0 text-brand-text hover:underline">
                  {o.code} · {o.product}
                </Link>
                <span className="shrink-0">{formatCOP(o.amount)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <h2 className="mb-3 font-semibold">🔥 Leads con intención alta</h2>
          {hotLeads.length === 0 && <p className="text-sm text-slate-500">Todavía no hay.</p>}
          <ul className="space-y-2 text-sm">
            {hotLeads.map((l) => (
              <li key={l.phone} className="flex items-center justify-between gap-2">
                <Link href={`/panel/conversaciones/${l.phone}`} className="min-w-0 truncate text-brand-text hover:underline">
                  {l.name || `+${l.phone}`} — {l.summary || 'sin resumen'}
                </Link>
                <span className="shrink-0">
                  <Score value={l.score} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <h2 className="mb-1 font-semibold">❓ Sin precio en las listas (24 h)</h2>
          <p className="mb-3 text-xs text-slate-500">
            <Link href="/panel/precios" className="hover:underline">
              Listas leídas por última vez: {lastRun ? fmtDate(lastRun.startedAt) : 'nunca'}
            </Link>
          </p>
          {misses.length === 0 && <p className="text-sm text-slate-500">Ninguna.</p>}
          <ul className="space-y-2 text-sm">
            {misses.map((m) => (
              <li key={String(m._id)} className="flex justify-between gap-2">
                <Link href={`/panel/conversaciones/${m.phone}`} className="min-w-0 text-brand-text hover:underline">
                  {m.description}
                </Link>
                <span className="shrink-0 text-xs text-slate-500">{fmtDate(m.at)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <AlertList alerts={plain(alerts)} />
        </section>
      </div>
    </div>
  )
}
