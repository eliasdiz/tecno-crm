'use client'

import { useState } from 'react'
import PasswordInput from '@/components/PasswordInput.jsx'

export default function LoginForm({ title, logo, notice, storeId = null }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, storeId }),
    })
    const data = await res.json().catch(() => ({}))
    setLoading(false)
    if (res.ok) window.location.href = data.next || '/panel'
    else setError(data.error || 'Error')
  }

  return (
    <form onSubmit={submit} className="card w-80 space-y-3">
      <div className="flex items-center gap-2">
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={32} height={32} className="rounded" />
        )}
        <h1 className="text-lg font-semibold">{title}</h1>
      </div>
      {notice && <p className="text-sm text-amber-700">{notice}</p>}
      <input type="email" autoComplete="username" className="input" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      <PasswordInput autoComplete="current-password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button className="btn-primary w-full justify-center" disabled={loading}>
        Entrar
      </button>
    </form>
  )
}
