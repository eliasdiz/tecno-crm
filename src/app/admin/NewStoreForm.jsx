'use client'

import { useState, useTransition } from 'react'
import { createStoreAction } from './actions.js'
import PasswordInput from '@/components/PasswordInput.jsx'

const EMPTY = { name: '', id: '', city: 'Medellín', ownerName: '', ownerEmail: '', ownerPassword: '' }

const slugify = (v) =>
  v
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

export default function NewStoreForm({ baseUrl = '' }) {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [pending, start] = useTransition()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  return (
    <form
      className="card space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        setError('')
        setDone('')
        start(async () => {
          try {
            await createStoreAction(form)
            setDone(`Tienda "${form.name}" creada.`)
            setForm(EMPTY)
          } catch (err) {
            setError(err.message)
          }
        })
      }}
    >
      <h2 className="font-semibold">Nueva tienda</h2>
      <input
        className="input"
        placeholder="Nombre"
        value={form.name}
        onChange={(e) => setForm({ ...form, name: e.target.value, id: form.id && form.id !== slugify(form.name) ? form.id : slugify(e.target.value) })}
      />
      <label className="block text-xs text-slate-500">
        Dirección de la tienda
        <span className="mt-1 flex items-center gap-1 font-mono">
          <span className="whitespace-nowrap">{baseUrl || 'midominio.com'}/</span>
          <input className="input font-mono text-xs" placeholder="nombre-tienda" value={form.id} onChange={set('id')} />
        </span>
      </label>
      <input className="input" placeholder="Ciudad" value={form.city} onChange={set('city')} />
      <h3 className="pt-2 text-sm font-semibold">Dueño (opcional)</h3>
      <input className="input" placeholder="Nombre" value={form.ownerName} onChange={set('ownerName')} />
      <input className="input" type="email" placeholder="Correo" value={form.ownerEmail} onChange={set('ownerEmail')} />
      <PasswordInput autoComplete="new-password" placeholder="Contraseña (8+)" value={form.ownerPassword} onChange={set('ownerPassword')} />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {done && <p className="text-sm text-emerald-700">{done}</p>}
      <button className="btn-primary" disabled={pending}>
        Crear tienda
      </button>
    </form>
  )
}
