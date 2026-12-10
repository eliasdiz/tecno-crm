'use client'

import { useState, useTransition } from 'react'
import { createOwnerAction, enterStoreAction, updateStoreBasicsAction } from '../../actions.js'
import PasswordInput from '@/components/PasswordInput.jsx'

function useAction() {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState({ ok: '', error: '' })
  const run = (fn, ok) =>
    start(async () => {
      setMsg({ ok: '', error: '' })
      try {
        await fn()
        setMsg({ ok, error: '' })
      } catch (err) {
        setMsg({ ok: '', error: err.message })
      }
    })
  const Feedback = () => (
    <>
      {msg.error && <p className="text-sm text-rose-600">{msg.error}</p>}
      {msg.ok && <p className="text-sm text-emerald-700">{msg.ok}</p>}
    </>
  )
  return { pending, run, Feedback }
}

export default function StoreEditor({ storeId, basics }) {
  const [form, setForm] = useState({
    ...basics,
    whatsapp: { ...basics.whatsapp, allowedNumbers: basics.whatsapp.allowedNumbers.join(', ') },
  })
  const [owner, setOwner] = useState({ name: '', email: '', password: '', role: 'dueno' })
  const a = useAction()
  const c = useAction()
  const setWa = (k, v) => setForm({ ...form, whatsapp: { ...form.whatsapp, [k]: v } })

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <div className="space-y-6">
        <form
          className="card space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            a.run(() => updateStoreBasicsAction(storeId, form), 'Guardado ✓')
          }}
        >
          <h2 className="font-semibold">Tienda</h2>
          <label className="block text-sm">
            Nombre
            <input className="input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="block text-sm">
            Dominio propio (opcional: solo si la tienda trae el suyo; separados por coma)
            <input className="input mt-1" value={form.domains} onChange={(e) => setForm({ ...form, domains: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Activa
            (desactivada: sin landing, sin chat y sus usuarios no entran)
          </label>

          <h3 className="pt-2 text-sm font-semibold">WhatsApp</h3>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.whatsapp.testMode} onChange={(e) => setWa('testMode', e.target.checked)} /> Modo
            prueba (el bot solo responde a los números permitidos y al encargado)
          </label>
          <label className="block text-sm">
            Números permitidos en modo prueba
            <input className="input mt-1" value={form.whatsapp.allowedNumbers} onChange={(e) => setWa('allowedNumbers', e.target.value)} />
          </label>
          <label className="block text-sm">
            WhatsApp del encargado (avisos)
            <input className="input mt-1" value={form.whatsapp.managerPhone} onChange={(e) => setWa('managerPhone', e.target.value)} />
          </label>
          <label className="block text-sm">
            Minutos que el bot se calla cuando el encargado escribe
            <input
              className="input mt-1 w-32"
              type="number"
              min="0"
              value={form.whatsapp.takeoverMinutes}
              onChange={(e) => setWa('takeoverMinutes', e.target.value)}
            />
          </label>
          <a.Feedback />
          <button className="btn-primary" disabled={a.pending}>
            Guardar
          </button>
        </form>

        <form
          className="card space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            c.run(async () => {
              await createOwnerAction(storeId, owner)
              setOwner({ name: '', email: '', password: '', role: 'dueno' })
            }, 'Usuario creado ✓')
          }}
        >
          <h2 className="font-semibold">Crear usuario</h2>
          <input className="input" placeholder="Nombre" value={owner.name} onChange={(e) => setOwner({ ...owner, name: e.target.value })} />
          <input
            className="input"
            type="email"
            placeholder="Correo"
            value={owner.email}
            onChange={(e) => setOwner({ ...owner, email: e.target.value })}
          />
          <PasswordInput
            autoComplete="new-password"
            placeholder="Contraseña (8+)"
            value={owner.password}
            onChange={(e) => setOwner({ ...owner, password: e.target.value })}
          />
          <select className="input" value={owner.role} onChange={(e) => setOwner({ ...owner, role: e.target.value })}>
            <option value="dueno">Dueño</option>
            <option value="vendedor">Vendedor</option>
          </select>
          <c.Feedback />
          <button className="btn-primary" disabled={c.pending}>
            Crear
          </button>
        </form>
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">Página de la tienda</h2>
        <p className="text-sm text-slate-600">
          El logo, el color, los textos, el catálogo, las categorías, las preguntas y las reglas del asesor se editan con formularios
          en el panel de la tienda, en <b>Mi página</b>. El dueño lo puede hacer solo.
        </p>
        <form action={enterStoreAction.bind(null, storeId, '/panel/pagina')}>
          <button className="btn-primary">Editar su página</button>
        </form>
      </div>
    </div>
  )
}
