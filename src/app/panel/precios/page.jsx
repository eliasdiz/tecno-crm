import { listPrices, listPriceHistory } from '@/lib/crm/prices.js'
import { lastSyncRun } from '@/lib/crm/priceLists.js'
import { getSettings } from '@/lib/crm/settings.js'
import { requirePanel } from '@/lib/session.js'
import { buildPriceMatrix, formatCOP, salePrice } from '@/lib/util.js'
import { PageTitle, fmtDate, plain } from '@/components/ui.jsx'
import PricesTable from './PricesTable.jsx'

export default async function PricesPage({ searchParams }) {
  const q = searchParams?.q ?? ''
  const estado = ['nuevo', 'usado'].includes(searchParams?.estado) ? searchParams.estado : ''
  const { storeId } = await requirePanel('precios')
  const [prices, history, settings, run] = await Promise.all([
    listPrices(storeId, { q, estado, limit: 5000 }),
    listPriceHistory(storeId, { limit: 40 }),
    getSettings(storeId),
    lastSyncRun(storeId),
  ])
  const { suppliers, rows } = buildPriceMatrix(prices, { maxAgeHours: settings.precioVigenteHoras })

  return (
    <div className="space-y-6">
      <PageTitle>Lista de precios</PageTitle>
      <p className="text-sm text-slate-500">
        Costo de cada producto en cada proveedor, leído de las listas que mandan por WhatsApp. Se actualiza sola cada hora
        (última lectura: {run ? fmtDate(run.startedAt) : 'nunca'}). En gris, precios de más de {settings.precioVigenteHoras} h:
        el agente no los usa. En verde, el más barato vigente, que es el que se cotiza con {settings.margenPct}% de margen
        (mínimo {formatCOP(settings.margenMinimo)}).
      </p>
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} className="input min-w-0 flex-1 sm:max-w-sm" placeholder="Buscar (ej. iphone 13)" />
        <select name="estado" defaultValue={estado} className="input w-36">
          <option value="">Nuevo y usado</option>
          <option value="nuevo">Nuevo</option>
          <option value="usado">Usado</option>
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      {/* Celular: una tarjeta por producto con el precio de cada proveedor */}
      <ul className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={row.key} className="card p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 font-medium">
                {[row.modelo, row.capacidad].filter(Boolean).join(' ')}
                <EstadoBadge estado={row.estado} className="ml-1 align-middle" />
              </p>
              <p className="shrink-0 text-right">
                <span className="block text-xs text-slate-500">Precio cliente</span>
                <span className="font-semibold">
                  {row.best ? formatCOP(salePrice(row.best.cost, settings)) : <span className="font-normal text-slate-400">sin precio</span>}
                </span>
              </p>
            </div>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {suppliers
                .filter((s) => row.cells[s.id])
                .map((s) => {
                  const cell = row.cells[s.id]
                  const best = row.best?.supplierId === s.id
                  const cls = !cell.available ? 'text-rose-500' : !cell.fresh ? 'text-slate-400' : best ? 'font-semibold text-emerald-700' : ''
                  return (
                    <li key={s.id} className="flex justify-between gap-3 py-1">
                      <span className="min-w-0 truncate text-slate-600">{s.name}</span>
                      <span className={`shrink-0 text-right ${cls}`}>
                        {cell.available ? formatCOP(cell.cost) : 'agotado'}
                        <Variants cell={cell} />
                      </span>
                    </li>
                  )
                })}
            </ul>
          </li>
        ))}
        {rows.length === 0 && <li className="card py-6 text-center text-sm text-slate-500">Sin precios todavía.</li>}
      </ul>

      <div className="card hidden overflow-x-auto p-0 md:block">
        <table className="table">
          <thead>
            <tr>
              <th className="sticky left-0 bg-white">Producto</th>
              <th>Estado</th>
              {suppliers.map((s) => (
                <th key={s.id} className="whitespace-nowrap text-right">
                  {s.name}
                </th>
              ))}
              <th className="whitespace-nowrap text-right">Precio cliente</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="sticky left-0 whitespace-nowrap bg-white">{[row.modelo, row.capacidad].filter(Boolean).join(' ')}</td>
                <td>
                  <EstadoBadge estado={row.estado} />
                </td>
                {suppliers.map((s) => {
                  const cell = row.cells[s.id]
                  if (!cell) return <td key={s.id} className="text-right text-slate-300">·</td>
                  const best = row.best?.supplierId === s.id
                  const cls = !cell.available
                    ? 'text-rose-500'
                    : !cell.fresh
                      ? 'text-slate-400'
                      : best
                        ? 'font-semibold text-emerald-700'
                        : ''
                  return (
                    <td
                      key={s.id}
                      className={`whitespace-nowrap text-right ${cls}`}
                      title={`${formatCOP(cell.cost)} · ${fmtDate(cell.updatedAt)}${cell.descripcion ? ` · ${cell.descripcion}` : ''}`}
                    >
                      {cell.available ? formatCOP(cell.cost) : 'agotado'}
                      <Variants cell={cell} />
                    </td>
                  )
                })}
                <td className="whitespace-nowrap text-right font-medium">
                  {row.best ? formatCOP(salePrice(row.best.cost, settings)) : <span className="text-slate-400">sin precio</span>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={suppliers.length + 3} className="py-6 text-center text-slate-500">
                  Sin precios todavía.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Corregir un precio a mano</summary>
        <div className="mt-3">
          <PricesTable rows={plain(prices).map((p) => ({ ...p, sale: p.cost ? salePrice(p.cost, settings) : null }))} />
        </div>
      </details>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-semibold">Últimos cambios de precio</h2>
        {/* Celular: dos renglones por cambio */}
        <ul className="divide-y divide-slate-100 text-sm md:hidden">
          {history.map((h) => (
            <li key={String(h._id)} className="py-2">
              <div className="flex justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{h.key.replace(/\|/g, ' · ')}</span>
                <span className="shrink-0">
                  {h.previousCost ? <span className="text-slate-400 line-through">{formatCOP(h.previousCost)}</span> : null} {formatCOP(h.newCost)}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-xs text-slate-500">
                <span className="min-w-0 truncate">{h.supplierName}</span>
                <span className="shrink-0">
                  {fmtDate(h.at)} · {h.source}
                </span>
              </div>
            </li>
          ))}
        </ul>
        <table className="table hidden md:table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Proveedor</th>
              <th>Antes</th>
              <th>Ahora</th>
              <th>Fecha</th>
              <th>Origen</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={String(h._id)}>
                <td className="font-medium md:font-normal">{h.key.replace(/\|/g, ' · ')}</td>
                <td data-label="Proveedor">{h.supplierName}</td>
                <td data-label="Antes">{formatCOP(h.previousCost)}</td>
                <td data-label="Ahora">{formatCOP(h.newCost)}</td>
                <td data-label="Fecha">{fmtDate(h.at)}</td>
                <td data-label="Origen">{h.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

// Mismo producto con varios precios en la misma lista (según el color o los detalles).
function Variants({ cell }) {
  if (!cell.available || !cell.variants.length) return null
  return (
    <span className="block text-xs font-normal text-slate-500">
      {cell.variants.map((v, i) => (
        <span key={i} className="block">
          {v.color || v.descripcion || 'Otra opción'}: {formatCOP(v.cost)}
        </span>
      ))}
    </span>
  )
}

function EstadoBadge({ estado, className = '' }) {
  if (!estado) return <span className={`text-xs text-slate-400 ${className}`}>—</span>
  const color = estado === 'nuevo' ? 'bg-emerald-50 text-emerald-700' : estado === 'usado' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${color} ${className}`}>{estado}</span>
}
