import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ACTING_STORE_COOKIE, LAST_STORE_COOKIE, SESSION_COOKIE, loginPathFor, verifySession } from './auth.js'
import { getUser } from './users.js'
import { getStore } from './stores.js'
import { can } from './permissions.js'

// Sesión en páginas y acciones del servidor. El middleware solo revisa que el
// token sea válido; aquí se carga el usuario de la base (sigue activo, no se
// le cambió la contraseña) y se decide la tienda. La tienda SIEMPRE sale de
// la sesión, nunca de lo que manda el navegador.

export const currentUser = cache(async () => {
  const payload = await verifySession(cookies().get(SESSION_COOKIE)?.value)
  if (!payload) return null
  const user = await getUser(payload.uid)
  if (!user?.active || (user.sessionVersion ?? 0) !== (payload.v ?? 0)) return null
  return { ...user, _id: String(user._id) }
})

/** Tienda en la que trabaja el usuario (el super admin escoge una en /admin). */
export const currentStoreId = cache(async () => {
  const user = await currentUser()
  if (!user) return null
  if (user.role === 'superadmin') return cookies().get(ACTING_STORE_COOKIE)?.value || null
  return user.storeId
})

/**
 * Para páginas y acciones del panel. Sin sesión → /login. Super admin sin
 * tienda escogida → /admin. Sin permiso → error (acciones) o inicio (páginas).
 */
const loginPath = () => loginPathFor(cookies().get(LAST_STORE_COOKIE)?.value)

export async function requirePanel(perm = 'inicio', { action = false } = {}) {
  const user = await currentUser()
  if (!user) redirect(loginPath())
  const storeId = await currentStoreId()
  if (!storeId) redirect(user.role === 'superadmin' ? '/admin' : loginPath())
  const store = await getStore(storeId)
  if (!store || (!store.active && user.role !== 'superadmin')) {
    if (action) throw new Error('La tienda no está activa')
    redirect(user.role === 'superadmin' ? '/admin' : '/login?inactiva=1')
  }
  if (!can(user, perm)) {
    if (action) throw new Error('No tienes permiso para esto')
    redirect('/panel')
  }
  return { user, storeId, store }
}

export async function requireSuperadmin() {
  const user = await currentUser()
  if (!user) redirect(loginPath())
  if (user.role !== 'superadmin') redirect('/panel')
  return user
}
