'use client'

import { useState, useTransition } from 'react'
import { upsertSupplierAction, deactivateSupplierAction } from '../actions.js'
import { fmtDate } from '@/components/ui.jsx'

const EMPTY = { id: '', name: '', phone: '', categories: '', notes: '', active: true }

export default function SuppliersManager({ suppliers }) {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  return (
    <div className="grid gap-6 md:grid-cols-3">
      <form
        className="card space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          setError('')
          start(async () => {
            try {
              await upsertSupplierAction(form)
              setForm(EMPTY)
            } catch (err) {
              setError(err.message)
            }
          })
        }}
      >
        <h2 className="font-semibold">{form.id ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
        <input className="input" placeholder="Nombre" value={form.name} onChange={set('name')} />
        <input className="input" placeholder="WhatsApp (300 123 4567)" value={form.phone} onChange={set('phone')} />
        <input
          className="input"
          placeholder="Categorías: celular, tablet, accesorio (vacío = todas)"
          value={form.categories}
          onChange={set('categories')}
        />
        <textarea className="input" placeholder="Notas" value={form.notes} onChange={set('notes')} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.active} onChange={set('active')} /> Activo
        </label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary" disabled={pending}>
            Guardar
          </button>
          {form.id && (
            <button type="button" className="btn-ghost" onClick={() => setForm(EMPTY)}>
              Cancelar
            </button>
          )}
        </div>
      </form>

      <div className="card overflow-x-auto md:col-span-2">
        <table className="table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>WhatsApp</th>
              <th>Categorías</th>
              <th>Última lista</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s._id} className={s.active ? '' : 'opacity-50'}>
                <td>
                  {s.name}
                  {s.notes && <div className="text-xs text-slate-500">{s.notes}</div>}
                </td>
                <td>+{s.phone}</td>
                <td>{s.categories?.join(', ') || 'todas'}</td>
                <td className="text-xs">
                  {s.sync?.lastListAt ? (
                    <>
                      {fmtDate(s.sync.lastListAt)}
                      <div className="text-slate-500">{s.sync.lastItems ?? 0} precios</div>
                    </>
                  ) : (
                    <span className="text-slate-500">ninguna todavía</span>
                  )}
                </td>
                <td className="text-xs">{s.active ? 'activo' : 'inactivo'}</td>
                <td className="space-x-2 whitespace-nowrap text-xs">
                  <button
                    className="text-brand-text hover:underline"
                    onClick={() => setForm({ ...s, id: s._id, categories: s.categories?.join(', ') ?? '' })}
                  >
                    editar
                  </button>
                  {s.active && (
                    <button className="text-rose-600 hover:underline" onClick={() => start(() => deactivateSupplierAction(s._id))}>
                      desactivar
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {suppliers.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  Agrega tus proveedores.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
