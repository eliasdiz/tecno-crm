'use client'

// Piezas de formulario para "Mi página": pensadas para alguien que no sabe
// nada de programación (todo con etiquetas, ejemplos y botones).

import { useState } from 'react'
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { uploadImageAction } from '../actions.js'

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="font-medium text-slate-700">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  )
}

export function TextInput({ value, onChange, ...props }) {
  return <input className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...props} />
}

export function TextArea({ value, onChange, rows = 3, ...props }) {
  return <textarea className="input" rows={rows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...props} />
}

/** Pesos con puntos de miles mientras se escribe ("4.390.000"). */
export function MoneyInput({ value, onChange, ...props }) {
  const shown = value ? Number(value).toLocaleString('es-CO') : ''
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">$</span>
      <input
        className="input"
        style={{ paddingLeft: '1.75rem' }}
        inputMode="numeric"
        value={shown}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)}
        {...props}
      />
    </div>
  )
}

export function Select({ value, onChange, options }) {
  return (
    <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  )
}

/** Lista de frases cortas (una por renglón, con botón para agregar). */
export function StringList({ items, onChange, placeholder, max = 20, addLabel = 'Agregar' }) {
  const list = items ?? []
  return (
    <div className="space-y-2">
      {list.map((item, i) => (
        <div key={i} className="flex gap-2">
          <input
            className="input"
            value={item}
            placeholder={placeholder}
            onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <IconButton title="Quitar" onClick={() => onChange(list.filter((_, j) => j !== i))}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      ))}
      {list.length < max && (
        <button type="button" className="btn-ghost gap-1" onClick={() => onChange([...list, ''])}>
          <Plus size={14} /> {addLabel}
        </button>
      )}
    </div>
  )
}

export function IconButton({ children, title, onClick, disabled }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
    >
      {children}
    </button>
  )
}

/**
 * Lista de tarjetas (productos, categorías, preguntas…) con mover arriba/abajo
 * y quitar. render(item, set) dibuja los campos de cada tarjeta.
 */
export function Rows({ items, onChange, render, newItem, addLabel, max = 50, title }) {
  const list = items ?? []
  const move = (i, d) => {
    const next = [...list]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onChange(next)
  }
  return (
    <div className="space-y-3">
      {list.map((item, i) => (
        <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{title ? title(item, i) : `#${i + 1}`}</span>
            <div className="ml-auto flex gap-1">
              <IconButton title="Subir" onClick={() => move(i, -1)} disabled={i === 0}>
                <ArrowUp size={14} />
              </IconButton>
              <IconButton title="Bajar" onClick={() => move(i, 1)} disabled={i === list.length - 1}>
                <ArrowDown size={14} />
              </IconButton>
              <IconButton title="Quitar" onClick={() => onChange(list.filter((_, j) => j !== i))}>
                <Trash2 size={14} />
              </IconButton>
            </div>
          </div>
          {render(item, (patch) => onChange(list.map((x, j) => (j === i ? { ...x, ...patch } : x))), i)}
        </div>
      ))}
      {list.length < max && (
        <button type="button" className="btn-ghost gap-1" onClick={() => onChange([...list, newItem()])}>
          <Plus size={14} /> {addLabel}
        </button>
      )}
    </div>
  )
}

/** Foto: muestra la actual y deja subir otra (PNG, JPG o WebP de hasta 2 MB). */
export function ImagePicker({ value, onChange, size = 'h-24 w-24' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setError('Usa una foto PNG, JPG o WebP')
    if (file.size > 2 * 1024 * 1024) return setError('La foto debe pesar menos de 2 MB')
    const fd = new FormData()
    fd.set('file', file)
    setBusy(true)
    try {
      onChange(await uploadImageAction(fd))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      <div className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white`}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-full w-full object-contain" />
        ) : (
          <ImagePlus size={22} className="text-slate-300" />
        )}
      </div>
      <div className="space-y-1 text-sm">
        <label className={`btn-ghost cursor-pointer ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {busy ? 'Subiendo…' : value ? 'Cambiar foto' : 'Subir foto'}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} />
        </label>
        {value && !busy && (
          <button type="button" className="block text-xs text-rose-600 hover:underline" onClick={() => onChange('')}>
            Quitar foto
          </button>
        )}
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </div>
    </div>
  )
}
