'use client'

import { useState, useTransition } from 'react'
import { upsertSupplierAction, deactivateSupplierAction } from '../actions.js'
import { fmtDate } from '@/components/ui.jsx'

const EMPTY = { id: '', name: '', contactName: '', phone: '', channelId: '', channelName: '', categories: '', notes: '', active: true }

export default function SuppliersManager({ suppliers, channels = [] }) {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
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
          placeholder="Cómo saludarlo (ej. Juan), opcional"
          value={form.contactName}
          onChange={set('contactName')}
        />
        <select className="input" value={form.channelId} onChange={set('channelId')} aria-label="Canal de WhatsApp">
          <option value="">Sin canal</option>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              Canal: {c.name}
            </option>
          ))}
          {/* Un canal asignado que el WhatsApp ya no sigue: se muestra para no perderlo al editar. */}
          {form.channelId && !channels.some((c) => c.id === form.channelId) && (
            <option value={form.channelId}>Canal: {form.channelName || 'ya no lo sigues'}</option>
          )}
        </select>
        <p className="text-xs text-slate-500">
          {channels.length
            ? 'Pon su WhatsApp, su canal o los dos. Sin WhatsApp no se le pueden confirmar precios dudosos.'
            : 'Aquí aparecen los canales que sigue el WhatsApp donde llegan las listas, después de la próxima lectura.'}
        </p>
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
        <table className="table table-stack">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>WhatsApp / canal</th>
              <th>Categorías</th>
              <th>Última lista</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s._id} className={s.active ? '' : 'opacity-50'}>
                <td className="font-medium md:font-normal">
                  {s.name}
                  {s.notes && <div className="text-xs font-normal text-slate-500">{s.notes}</div>}
                </td>
                <td data-label="WhatsApp / canal">
                  {s.phone && <div>+{s.phone}</div>}
                  {s.channelId && <div className="text-xs text-slate-500">Canal: {s.channelName || 'sin nombre'}</div>}
                </td>
                <td data-label="Categorías">{s.categories?.join(', ') || 'todas'}</td>
                <td data-label="Última lista" className="text-xs">
                  {s.sync?.lastListAt ? (
                    <>
                      {fmtDate(s.sync.lastListAt)}
                      <div className="text-slate-500">{s.sync.lastItems ?? 0} precios</div>
                    </>
                  ) : (
                    <span className="text-slate-500">ninguna todavía</span>
                  )}
                </td>
                <td data-label="Estado" className="text-xs">{s.active ? 'activo' : 'inactivo'}</td>
                <td className="space-x-3 whitespace-nowrap pt-2 text-sm md:pt-2 md:text-xs">
                  <button
                    className="text-brand-text hover:underline"
                    onClick={() =>
                      setForm({
                        ...EMPTY,
                        ...s,
                        id: s._id,
                        phone: s.phone ?? '',
                        contactName: s.contactName ?? '',
                        channelId: s.channelId ?? '',
                        channelName: s.channelName ?? '',
                        categories: s.categories?.join(', ') ?? '',
                      })
                    }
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
