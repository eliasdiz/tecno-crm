'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { themeVars } from '@/lib/brand.js'
import { saveBrandAction } from '../actions.js'

const DEFAULT_COLOR = '#3ccf91'
const PRESETS = ['#3ccf91', '#2563eb', '#7c3aed', '#e11d48', '#ea580c', '#0f172a', '#525252']

export default function BrandForm({ name, primary, logo }) {
  const router = useRouter()
  const [color, setColor] = useState(primary || '')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(logo || '')
  const [removeLogo, setRemoveLogo] = useState(false)
  const [msg, setMsg] = useState({})
  const [pending, start] = useTransition()

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const shown = color || DEFAULT_COLOR

  function pickFile(e) {
    const f = e.target.files?.[0]
    setMsg({})
    if (!f) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return setMsg({ error: 'Usa un PNG, JPG o WebP' })
    if (f.size > 1024 * 1024) return setMsg({ error: 'El logo debe pesar menos de 1 MB' })
    setFile(f)
    setRemoveLogo(false)
  }

  function submit(e) {
    e.preventDefault()
    const fd = new FormData()
    fd.set('primary', color)
    if (file) fd.set('logo', file)
    if (removeLogo) fd.set('removeLogo', '1')
    setMsg({})
    start(async () => {
      try {
        await saveBrandAction(fd)
        setFile(null)
        setMsg({ ok: 'Guardado ✓' })
        router.refresh()
      } catch (err) {
        setMsg({ error: err.message })
      }
    })
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <div>
        <h2 className="font-semibold">Marca de la tienda</h2>
        <p className="text-xs text-slate-500">
          El logo y el color salen en la página de la tienda, el chat, el login y este panel. El logo también es el ícono de la pestaña.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <span className="text-sm font-medium">Logo</span>
          <div className="flex items-center gap-4">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
              {preview && !removeLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Logo" className="h-full w-full object-contain" />
              ) : (
                <span className="text-xs text-slate-400">Sin logo</span>
              )}
            </div>
            <div className="space-y-2 text-sm">
              <label className="btn-ghost cursor-pointer">
                {preview && !removeLogo ? 'Cambiar logo' : 'Subir logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pickFile} />
              </label>
              {preview && !removeLogo && (
                <button
                  type="button"
                  className="block text-xs text-rose-600 hover:underline"
                  onClick={() => {
                    setFile(null)
                    setRemoveLogo(true)
                  }}
                >
                  Quitar logo
                </button>
              )}
              <p className="text-xs text-slate-500">PNG, JPG o WebP, hasta 1 MB. Mejor cuadrado y con fondo.</p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium">Color principal</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={shown}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border border-slate-300"
              aria-label="Color principal"
            />
            <input className="input w-28 font-mono" value={color} placeholder={DEFAULT_COLOR} onChange={(e) => setColor(e.target.value)} />
            {color && (
              <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setColor('')}>
                Por defecto
              </button>
            )}
          </div>
          <div className="flex gap-1.5">
            {PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full border ${shown === c ? 'ring-2 ring-slate-400 ring-offset-1' : 'border-slate-200'}`}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
            <div style={themeVars({ primary: shown }, 'light')} className="rounded-lg border border-slate-200 p-3">
              <p className="mb-2 text-xs text-slate-500">Panel y login</p>
              <div className="flex items-center gap-3">
                <span className="btn-primary">Botón</span>
                <span className="text-sm font-medium text-brand-text">Enlace</span>
              </div>
            </div>
            <div style={themeVars({ primary: shown }, 'dark')} className="rounded-lg bg-[#0b120f] p-3">
              <p className="mb-2 text-xs text-slate-400">Página de la tienda</p>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-brand px-3 py-1.5 text-sm font-bold text-brand-ink">Cotizar</span>
                <span className="text-sm font-medium text-brand-light">Destacado</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar marca'}
        </button>
        {msg.ok && <span className="text-sm text-emerald-700">{msg.ok}</span>}
        {msg.error && <span className="text-sm text-rose-600">{msg.error}</span>}
      </div>
    </form>
  )
}
