'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireSuperadmin } from '@/lib/session.js'
import { ACTING_STORE_COOKIE, SESSION_MAX_AGE } from '@/lib/auth.js'
import { cleanWhatsapp, createStore, getStore, updateStore } from '@/lib/stores.js'
import { createUser } from '@/lib/users.js'
import { newStoreTemplate } from '@/config/defaults.js'

// Acciones del super admin: cada una revisa el rol (se pueden invocar directo).

// next: a qué parte del panel entrar (solo rutas del panel).
export async function enterStoreAction(storeId, next = '/panel') {
  await requireSuperadmin()
  if (!(await getStore(storeId))) throw new Error('Tienda no encontrada')
  cookies().set(ACTING_STORE_COOKIE, storeId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  })
  redirect(typeof next === 'string' && /^\/panel(\/[a-z-]+)*$/.test(next) ? next : '/panel')
}

export async function createStoreAction(form) {
  await requireSuperadmin()
  const id = String(form.id ?? '').trim().toLowerCase()
  const name = String(form.name ?? '').trim()
  if (!name) throw new Error('El nombre es obligatorio')
  const doc = newStoreTemplate({ id, name, city: String(form.city || 'Medellín').trim() })
  await createStore({ ...doc, domains: form.domains })
  if (form.ownerEmail) {
    try {
      await createUser({ email: form.ownerEmail, password: form.ownerPassword, name: form.ownerName, role: 'dueno', storeId: id })
    } catch (error) {
      throw new Error(`La tienda se creó, pero el dueño no: ${error.message}`)
    }
  }
  revalidatePath('/admin')
}

export async function updateStoreBasicsAction(storeId, form) {
  await requireSuperadmin()
  await updateStore(storeId, {
    name: form.name,
    active: form.active,
    domains: form.domains,
    whatsapp: cleanWhatsapp(form.whatsapp),
  })
  revalidatePath(`/admin/tiendas/${storeId}`)
  revalidatePath('/admin')
}

// Contenido de marca (negocio, catálogo, categorías, landing, políticas del
// agente) como JSON: lo edita el super admin hasta que haya formularios.
export async function createOwnerAction(storeId, form) {
  await requireSuperadmin()
  if (!(await getStore(storeId))) throw new Error('Tienda no encontrada')
  const role = form.role === 'vendedor' ? 'vendedor' : 'dueno'
  await createUser({ email: form.email, password: form.password, name: form.name, role, storeId })
  revalidatePath(`/admin/tiendas/${storeId}`)
}
