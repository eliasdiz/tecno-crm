'use client'

// Al salir se vuelve al login con la marca de la tienda (midominio.com/<tienda>/login).
export default function LogoutButton({ loginPath = '/login' }) {
  return (
    <button
      className="text-sm text-slate-500 hover:text-rose-600"
      onClick={async () => {
        await fetch('/api/login', { method: 'DELETE' })
        window.location.href = loginPath
      }}
    >
      Salir
    </button>
  )
}
