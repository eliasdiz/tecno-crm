'use client'

import { useTransition } from 'react'
import { updatePriceAction } from '../actions.js'
import { fmtDate } from '@/components/ui.jsx'
import { formatCOP } from '@/lib/util.js'

export default function PricesTable({ rows }) {
  const [pending, start] = useTransition()
  return (
    <div className="card overflow-x-auto">
      <table className="table table-stack">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Proveedor</th>
            <th>Costo</th>
            <th>Precio cliente</th>
            <th>Entrega</th>
            <th>Disponible</th>
            <th>Actualizado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p._id}>
              <td className="font-medium md:font-normal">
                {[p.marca, p.modelo, p.capacidad, p.estado].filter(Boolean).join(' ')}
                {p.descripcion && <div className="text-xs text-slate-500">{p.descripcion}</div>}
              </td>
              <td data-label="Proveedor">{p.supplierName}</td>
              <td data-label="Costo">
                <input
                  className="input w-32"
                  inputMode="numeric"
                  defaultValue={p.cost ?? ''}
                  disabled={pending}
                  onBlur={(e) => {
                    if (String(e.target.value) !== String(p.cost ?? '')) start(() => updatePriceAction(p._id, e.target.value))
                  }}
                />
              </td>
              <td data-label="Precio cliente">{formatCOP(p.sale)}</td>
              <td data-label="Entrega">{p.deliveryTime || '—'}</td>
              <td data-label="Disponible">
                <input
                  type="checkbox"
                  defaultChecked={p.available}
                  disabled={pending}
                  onChange={(e) => start(() => updatePriceAction(p._id, '', e.target.checked))}
                />
              </td>
              <td data-label="Actualizado" className="text-xs text-slate-500">
                {fmtDate(p.updatedAt)} · {p.source}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="py-6 text-center text-slate-500">
                Sin precios todavía.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
