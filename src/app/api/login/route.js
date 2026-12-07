import { NextResponse } from 'next/server'
import { createSession, ACTING_STORE_COOKIE, LAST_STORE_COOKIE, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth.js'
import { authenticate } from '@/lib/users.js'
import { getPublicStore, getStoreByDomain } from '@/lib/stores.js'
import { isRateLimited } from '@/lib/rateLimit.js'

export const runtime = 'nodejs'

export async function POST(request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local'
  if (isRateLimited(`login:${ip}`)) {
    return NextResponse.json({ error: 'Demasiados intentos. Espera un minuto.' }, { status: 429 })
  }
  const { email, password, storeId } = await request.json().catch(() => ({}))
  const user = await authenticate(email, password)
  if (!user) return NextResponse.json({ error: 'Correo o contraseña incorrectos' }, { status: 401 })

  // White-label: en midominio.com/<tienda>/login (o en su dominio propio) solo
  // entran los usuarios de esa tienda y el super admin.
  const hostStore = storeId ? await getPublicStore(String(storeId)) : await getStoreByDomain(request.headers.get('host'))
  if (storeId && !hostStore) return NextResponse.json({ error: 'Tienda no encontrada' }, { status: 404 })
  if (hostStore && user.role !== 'superadmin' && user.storeId !== hostStore._id) {
    return NextResponse.json({ error: 'Correo o contraseña incorrectos' }, { status: 401 })
  }

  const response = NextResponse.json({ ok: true, next: user.role === 'superadmin' && !hostStore ? '/admin' : '/panel' })
  const cookie = {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  }
  response.cookies.set(SESSION_COOKIE, await createSession(user), cookie)
  if (user.role === 'superadmin' && hostStore) response.cookies.set(ACTING_STORE_COOKIE, hostStore._id, cookie)
  const lastStore = user.role === 'superadmin' ? hostStore?._id : user.storeId
  if (lastStore) response.cookies.set(LAST_STORE_COOKIE, lastStore, { ...cookie, maxAge: 60 * 60 * 24 * 365 })
  else response.cookies.delete(LAST_STORE_COOKIE)
  return response
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true })
  response.cookies.delete(SESSION_COOKIE)
  response.cookies.delete(ACTING_STORE_COOKIE)
  return response
}
