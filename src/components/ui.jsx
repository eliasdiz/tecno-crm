// Piezas de presentación compartidas (servidor y cliente).

export function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

export function fmtDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const STATUS_COLORS = {
  pendiente_pago: 'bg-amber-100 text-amber-800',
  comprobante_recibido: 'bg-sky-100 text-sky-800',
  pagado: 'bg-emerald-100 text-emerald-800',
  rechazado: 'bg-rose-100 text-rose-800',
  entregado: 'bg-slate-200 text-slate-700',
  cancelado: 'bg-slate-100 text-slate-500',
  nuevo: 'bg-slate-100 text-slate-700',
  cotizando: 'bg-sky-100 text-sky-800',
  interesado: 'bg-amber-100 text-amber-800',
  pago_pendiente: 'bg-orange-100 text-orange-800',
  perdido: 'bg-slate-100 text-slate-500',
}

export function Badge({ value }) {
  return <span className={`badge ${STATUS_COLORS[value] ?? 'bg-slate-100 text-slate-700'}`}>{String(value ?? '—').replace(/_/g, ' ')}</span>
}

export function Score({ value }) {
  const n = Number(value ?? 0)
  const color = n >= 70 ? 'bg-rose-500' : n >= 50 ? 'bg-amber-500' : n >= 20 ? 'bg-sky-500' : 'bg-slate-300'
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <span className={`inline-block h-2 w-10 rounded-full bg-slate-100`}>
        <span className={`block h-2 rounded-full ${color}`} style={{ width: `${Math.max(4, n) * 0.4}px` }} />
      </span>
      {n}
    </span>
  )
}

export function PageTitle({ children, right }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="min-w-0 break-words text-xl font-semibold">{children}</h1>
      {right}
    </div>
  )
}
