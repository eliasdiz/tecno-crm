'use client'

import { useState, useTransition } from 'react'
import { createStoreUserAction, updateStoreUserAction } from '../actions.js'
import { fmtDate } from '@/components/ui.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'

const EMPTY = { name: '', email: '', password: '', role: 'vendedor' }
const ROLE_LABEL = { dueno: 'Dueño', vendedor: 'Vendedor' }

export default function UsersManager({ users, meId }) {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const run = (fn) =>
    start(async () => {
      setError('')
      try {
        await fn()
      } catch (err) {
        setError(err.message)
      }
    })

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      <form
        className="card space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await createStoreUserAction(form)
            setForm(EMPTY)
          })
        }}
      >
        <h2 className="font-semibold">Nuevo usuario</h2>
        <input className="input" placeholder="Nombre" value={form.name} onChange={set('name')} />
        <input className="input" type="email" placeholder="Correo" value={form.email} onChange={set('email')} />
        <PasswordInput autoComplete="new-password" placeholder="Contraseña (8+ caracteres)" value={form.password} onChange={set('password')} />
        <select className="input" value={form.role} onChange={set('role')}>
          <option value="vendedor">Vendedor</option>
          <option value="dueno">Dueño</option>
        </select>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button className="btn-primary" disabled={pending}>
          Crear
        </button>
      </form>

      <div className="card overflow-x-auto md:col-span-2">
        <table className="table table-stack">
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Rol</th>
              <th>Último ingreso</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id} className={u.active ? '' : 'opacity-50'}>
                <td className="font-medium md:font-normal">
                  {u.name || '—'}
                  <div className="text-xs font-normal text-slate-500">{u.email}</div>
                </td>
                <td data-label="Rol">
                  <select
                    className="input w-32"
                    value={u.role}
                    disabled={pending || u._id === meId}
                    onChange={(e) => run(() => updateStoreUserAction(u._id, { role: e.target.value }))}
                  >
                    {Object.entries(ROLE_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Último ingreso" className="text-xs text-slate-500">{fmtDate(u.lastLoginAt)}</td>
                <td className="space-x-3 whitespace-nowrap pt-2 text-sm md:text-xs">
                  <button
                    className="text-brand-text hover:underline"
                    disabled={pending}
                    onClick={() => {
                      const password = prompt(`Nueva contraseña para ${u.email} (8+ caracteres):`)
                      if (password) run(() => updateStoreUserAction(u._id, { password }))
                    }}
                  >
                    cambiar contraseña
                  </button>
                  {u._id !== meId && (
                    <button
                      className={u.active ? 'text-rose-600 hover:underline' : 'text-brand-text hover:underline'}
                      disabled={pending}
                      onClick={() => run(() => updateStoreUserAction(u._id, { active: !u.active }))}
                    >
                      {u.active ? 'desactivar' : 'activar'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
