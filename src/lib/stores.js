// Tiendas (multi-tienda). Cada tienda tiene sus datos aparte: todas las
// colecciones llevan `storeId` y ninguna consulta se hace sin él.
//
// Documento en `stores`:
//   _id        slug ('la-manzana'): es el storeId y la ruta pública
//              (midominio.com/la-manzana, midominio.com/la-manzana/login)
//   name, active, domains[]   dominios propios OPCIONALES (si la tienda trae el suyo)
//   business   nombre, dirección, WhatsApp, horario… (landing y Agente A)
//   catalog[]  equipos con precio publicado      categories[]  tarjetas de la landing
//   landing    textos e imágenes de la landing   agent.policies  políticas para el prompt
//   whatsapp   { testMode, allowedNumbers[], managerPhone, takeoverMinutes }

import { getDb } from './db.js'
import { DEFAULT_WHATSAPP } from '../config/defaults.js'
import { normalizePhone } from './util.js'

export const STORE_ID_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/

function withDefaults(store) {
  if (!store) return null
  return { ...store, whatsapp: { ...DEFAULT_WHATSAPP, ...(store.whatsapp ?? {}) } }
}

export async function getStore(storeId) {
  if (!storeId) return null
  const db = await getDb()
  return withDefaults(await db.collection('stores').findOne({ _id: String(storeId) }))
}

export async function requireStore(storeId) {
  const store = await getStore(storeId)
  if (!store) throw new Error(`No existe la tienda "${storeId}"`)
  return store
}

export async function listStores() {
  const db = await getDb()
  return (await db.collection('stores').find().sort({ name: 1 }).toArray()).map(withDefaults)
}

// Rutas de la app que no pueden ser el nombre de una tienda.
export const RESERVED_SLUGS = new Set([
  'admin', 'panel', 'login', 'logout', 'api', 'brand', 'images', 'static', 'public', '_next',
  'favicon.ico', 'robots.txt', 'sitemap.xml', 'www', 'app', 'soporte', 'ayuda',
])

export function isValidStoreSlug(id) {
  return STORE_ID_RE.test(String(id ?? '')) && !RESERVED_SLUGS.has(String(id))
}

/** Tienda pública por su ruta (midominio.com/<slug>): solo si está activa. */
export async function getPublicStore(slug) {
  if (!isValidStoreSlug(slug)) return null
  const store = await getStore(slug)
  return store?.active ? store : null
}

/** Tienda con dominio propio (opcional): su landing queda en la raíz de ese dominio. */
export async function getStoreByDomain(rawHost) {
  const host = String(rawHost ?? '').toLowerCase().split(':')[0]
  if (!host) return null
  const db = await getDb()
  return withDefaults(await db.collection('stores').findOne({ domains: host, active: true }))
}

/** URL pública de la tienda: PUBLIC_BASE_URL/<slug>. */
export function storeUrl(store, path = '') {
  const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')
  return `${base}/${store._id}${path}`
}

export function normalizeDomains(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[\s,]+/)
  return [
    ...new Set(
      list
        .map((d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
        .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)),
    ),
  ]
}

export async function createStore(doc) {
  if (typeof doc._id !== 'string' || !STORE_ID_RE.test(doc._id)) throw new Error('El nombre en la dirección solo puede tener minúsculas, números y guiones (3–40)')
  if (RESERVED_SLUGS.has(doc._id)) throw new Error(`"${doc._id}" está reservado: escoge otro nombre para la dirección`)
  const db = await getDb()
  const domains = normalizeDomains(doc.domains)
  await assertDomainsFree(domains, doc._id)
  try {
    await db.collection('stores').insertOne({ ...doc, domains, createdAt: doc.createdAt ?? new Date() })
  } catch (error) {
    if (error?.code === 11000) throw new Error(`Ya existe una tienda con el identificador "${doc._id}"`)
    throw error
  }
  return getStore(doc._id)
}

async function assertDomainsFree(domains, storeId) {
  if (!domains.length) return
  const db = await getDb()
  const taken = await db.collection('stores').findOne({ _id: { $ne: storeId }, domains: { $in: domains } })
  if (taken) throw new Error(`Uno de los dominios ya es de la tienda "${taken.name}"`)
}

/** Cambios del super admin. Solo los campos conocidos. */
export async function updateStore(storeId, input) {
  const set = { updatedAt: new Date() }
  if (input.name !== undefined) {
    const name = String(input.name).trim()
    if (!name) throw new Error('El nombre es obligatorio')
    set.name = name
  }
  if (input.active !== undefined) set.active = Boolean(input.active)
  if (input.domains !== undefined) {
    set.domains = normalizeDomains(input.domains)
    await assertDomainsFree(set.domains, storeId)
  }
  for (const key of ['business', 'catalog', 'categories', 'landing', 'agent']) {
    if (input[key] !== undefined) set[key] = input[key]
  }
  if (input.whatsapp !== undefined) set.whatsapp = cleanWhatsapp(input.whatsapp)
  const db = await getDb()
  await db.collection('stores').updateOne({ _id: storeId }, { $set: set })
  return getStore(storeId)
}

/**
 * Contenido de la página ya limpio por cleanStoreContent. La landing se
 * guarda campo por campo para no tocar el logo ni el color.
 */
export async function updateStoreContent(storeId, content) {
  const set = { updatedAt: new Date(), name: content.business.name, business: content.business, catalog: content.catalog, categories: content.categories, agent: content.agent }
  for (const [key, value] of Object.entries(content.landing)) set[`landing.${key}`] = value
  const db = await getDb()
  await db.collection('stores').updateOne({ _id: storeId }, { $set: set })
  return getStore(storeId)
}

/**
 * Identidad de marca: color principal y logo (que también es el favicon).
 * primary: "#rrggbb" o '' para el color por defecto. logo: URL, null para
 * quitarlo, undefined para no tocarlo.
 */
export async function updateStoreBrand(storeId, { primary, logo }) {
  const set = { updatedAt: new Date() }
  const unset = {}
  if (primary !== undefined) {
    const color = String(primary).trim().toLowerCase()
    if (color && !/^#[0-9a-f]{6}$/.test(color)) throw new Error('El color debe ser como #1a2b3c')
    if (color) set['landing.theme.primary'] = color
    else unset['landing.theme.primary'] = ''
  }
  if (logo !== undefined) {
    if (logo) Object.assign(set, { 'landing.logo': logo, 'landing.favicon': logo })
    else Object.assign(unset, { 'landing.logo': '', 'landing.favicon': '' })
  }
  const db = await getDb()
  await db.collection('stores').updateOne({ _id: storeId }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) })
  return getStore(storeId)
}

export function cleanWhatsapp(input = {}) {
  const minutes = Number(input.takeoverMinutes)
  return {
    testMode: input.testMode !== false && input.testMode !== 'false',
    allowedNumbers: (Array.isArray(input.allowedNumbers) ? input.allowedNumbers : String(input.allowedNumbers ?? '').split(','))
      .map(normalizePhone)
      .filter(Boolean),
    managerPhone: normalizePhone(input.managerPhone ?? ''),
    takeoverMinutes: Number.isFinite(minutes) && minutes >= 0 ? minutes : DEFAULT_WHATSAPP.takeoverMinutes,
  }
}

export { whatsappLink, catalogForPrompt } from './brand.js'
