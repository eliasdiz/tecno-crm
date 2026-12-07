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
        <input name="q" defaultValue={q} className="input max-w-sm" placeholder="Buscar (ej. iphone 13)" />
        <select name="estado" defaultValue={estado} className="input w-36">
          <option value="">Nuevo y usado</option>
          <option value="nuevo">Nuevo</option>
          <option value="usado">Usado</option>
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th className="sticky left-0 bg-white">Producto</th>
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
                <td className="sticky left-0 whitespace-nowrap bg-white">
                  {[row.modelo, row.capacidad].filter(Boolean).join(' ')}
                  {row.estado && <span className="ml-1 text-xs text-slate-500">{row.estado}</span>}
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
                <td colSpan={suppliers.length + 2} className="py-6 text-center text-slate-500">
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

      <section className="card">
        <h2 className="mb-2 font-semibold">Últimos cambios de precio</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Proveedor</th>
              <th>Producto</th>
              <th>Antes</th>
              <th>Ahora</th>
              <th>Origen</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={String(h._id)}>
                <td>{fmtDate(h.at)}</td>
                <td>{h.supplierName}</td>
                <td>{h.key.replace(/\|/g, ' · ')}</td>
                <td>{formatCOP(h.previousCost)}</td>
                <td>{formatCOP(h.newCost)}</td>
                <td>{h.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
