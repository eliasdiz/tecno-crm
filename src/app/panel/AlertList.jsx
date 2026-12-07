'use client'

import Link from 'next/link'
import { markAlertRead, markAlertsRead } from './actions.js'
import { fmtDate } from '@/components/ui.jsx'

export default function AlertList({ alerts }) {
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">🔔 Avisos ({alerts.length})</h2>
        {alerts.length > 0 && (
          <button className="text-xs text-slate-500 hover:underline" onClick={() => markAlertsRead()}>
            Marcar todos como leídos
          </button>
        )}
      </div>
      {alerts.length === 0 && <p className="text-sm text-slate-500">Sin avisos nuevos.</p>}
      <ul className="space-y-3 text-sm">
        {alerts.map((a) => (
          <li key={a._id} className="rounded-lg bg-slate-50 p-2">
            <div className="flex justify-between text-xs text-slate-500">
              <span>{fmtDate(a.createdAt)}</span>
              <button className="hover:underline" onClick={() => markAlertRead(a._id)}>
                leído
              </button>
            </div>
            <p className="whitespace-pre-line">{a.text}</p>
            {a.phone && (
              <Link href={`/panel/conversaciones/${a.phone}`} className="text-xs text-brand-text hover:underline">
                Ver conversación →
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
