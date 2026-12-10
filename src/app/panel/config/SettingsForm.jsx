'use client'

import { useState, useTransition } from 'react'
import { saveSettingsAction } from '../actions.js'

const NUMBERS = [
  ['margenPct', 'Margen sobre el costo (%)'],
  ['margenMinimo', 'Margen mínimo por venta ($)'],
  ['umbralIntencion', 'Avisar al encargado desde intención (0–100)'],
  ['precioVigenteHoras', 'Un precio de lista vale por (horas)'],
]

const QUERY_NUMBERS = [
  ['consultaEsperaMin', 'Esperar respuesta del proveedor (minutos)'],
  ['consultaTopeDia', 'Máximo de preguntas por día'],
  ['consultaHoraInicio', 'Preguntar desde las (hora, 0–23)'],
  ['consultaHoraFin', 'Preguntar hasta las (hora, 1–24)'],
]

export default function SettingsForm({ settings }) {
  const [form, setForm] = useState(settings)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const set = (k) => (e) => {
    setSaved(false)
    setForm({ ...form, [k]: e.target.value })
  }

  return (
    <form
      className="grid grid-cols-1 gap-6 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        setError('')
        start(async () => {
          try {
            await saveSettingsAction(form)
            setSaved(true)
          } catch (err) {
            setError(err.message)
          }
        })
      }}
    >
      <section className="card space-y-2">
        <h2 className="font-semibold">Mensaje con los datos de pago</h2>
        <p className="text-xs text-slate-500">
          El Agente A lo envía tal cual. Variables: {'{codigo}'}, {'{valor}'}, {'{producto}'}. Usa *texto* para negrilla en
          WhatsApp.
        </p>
        <textarea className="input h-72 font-mono" value={form.paymentMessage} onChange={set('paymentMessage')} />
      </section>

      <div className="space-y-6">
        <section className="card space-y-2">
          <h2 className="font-semibold">Avisos</h2>
          <label className="block text-sm">
            <span>WhatsApp del encargado (le llegan los avisos de lead caliente, comprobantes y preguntas sin precio)</span>
            <input className="input mt-1" placeholder="300 123 4567" value={form.managerPhone ?? ''} onChange={set('managerPhone')} />
          </label>
        </section>

        <section className="card space-y-2">
          <h2 className="font-semibold">Reglas</h2>
          {NUMBERS.map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-sm">
              <span>{label}</span>
              <input className="input w-32" type="number" min="0" value={form[key]} onChange={set(key)} />
            </label>
          ))}
        </section>

        <section className="card space-y-2">
          <h2 className="font-semibold">Confirmar con proveedores</h2>
          <p className="text-xs text-slate-500">
            Si el precio más barato tiene dudas (no dice si es nuevo o usado, es usado sin dato de batería o es mucho más
            barato que los demás), antes de dárselo al cliente se le pregunta al proveedor por WhatsApp desde el número que
            lee las listas. Mientras tanto el cliente recibe otra opción.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.consultarProveedores !== false}
              onChange={(e) => {
                setSaved(false)
                setForm({ ...form, consultarProveedores: e.target.checked })
              }}
            />
            Preguntarle al proveedor cuando haya dudas
          </label>
          {QUERY_NUMBERS.map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-sm">
              <span>{label}</span>
              <input className="input w-32" type="number" min="0" value={form[key]} onChange={set(key)} />
            </label>
          ))}
        </section>

        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={pending}>
            Guardar
          </button>
          {saved && <span className="text-sm text-emerald-700">Guardado ✓</span>}
          {error && <span className="text-sm text-rose-600">{error}</span>}
        </div>
      </div>
    </form>
  )
}
