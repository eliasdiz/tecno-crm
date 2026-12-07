import { SignJWT, jwtVerify } from 'jose'

// Token de sesión (cookie httpOnly). Solo jose: también corre en el middleware.
// Lleva el usuario, su rol y su tienda; los permisos se revisan en el servidor
// (src/lib/session.js) en cada página y en cada acción.

export const SESSION_COOKIE = 'tecno_session'
// Tienda que está viendo el super admin (él no pertenece a ninguna).
export const ACTING_STORE_COOKIE = 'tecno_store'
// Última tienda por la que se entró: al salir o vencer la sesión se vuelve a
// midominio.com/<tienda>/login con su marca, no al login general.
export const LAST_STORE_COOKIE = 'tecno_last_store'

export function loginPathFor(storeId) {
  return storeId && /^[a-z0-9-]{3,40}$/.test(storeId) ? `/${storeId}/login` : '/login'
}
const MAX_AGE = 60 * 60 * 12

function secret() {
  const value = process.env.JWT_SECRET
  if (!value || value.length < 32) throw new Error('Define JWT_SECRET (32+ caracteres) en .env.local')
  return new TextEncoder().encode(value)
}

export async function createSession(user) {
  return new SignJWT({ uid: String(user._id), role: user.role, storeId: user.storeId ?? null, v: user.sessionVersion ?? 0 })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret())
}

export async function verifySession(token) {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret())
    return payload?.uid ? payload : null
  } catch {
    return null
  }
}

export const SESSION_MAX_AGE = MAX_AGE
