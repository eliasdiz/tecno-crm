import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { ObjectId } from 'mongodb'
import { getDb } from './db.js'
import { ROLES } from './permissions.js'

// Usuarios del panel. superadmin no tiene tienda; dueno y vendedor sí.

const scrypt = promisify(scryptCb)
const KEY_LEN = 64

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scrypt(String(password), salt, KEY_LEN)
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(password, stored) {
  const [scheme, saltB64, keyB64] = String(stored ?? '').split('$')
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false
  const expected = Buffer.from(keyB64, 'base64')
  const key = await scrypt(String(password), Buffer.from(saltB64, 'base64'), expected.length)
  return timingSafeEqual(key, expected)
}

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase()
}

function validate({ email, password, role, storeId }, { requirePassword = true } = {}) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Correo inválido')
  if (requirePassword && String(password ?? '').length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres')
  if (!ROLES[role]) throw new Error('Rol inválido')
  if (role !== 'superadmin' && !storeId) throw new Error('El usuario necesita una tienda')
}

export async function createUser({ email, password, name = '', role, storeId = null }) {
  const doc = { email: normalizeEmail(email), name: String(name).trim(), role, storeId: role === 'superadmin' ? null : storeId }
  validate({ ...doc, password })
  const db = await getDb()
  try {
    const { insertedId } = await db.collection('users').insertOne({
      ...doc,
      passwordHash: await hashPassword(password),
      active: true,
      sessionVersion: 0,
      createdAt: new Date(),
    })
    return insertedId
  } catch (error) {
    if (error?.code === 11000) throw new Error('Ya existe un usuario con ese correo')
    throw error
  }
}

export async function findUserByEmail(email) {
  const db = await getDb()
  return db.collection('users').findOne({ email: normalizeEmail(email) })
}

export async function getUser(id) {
  if (!ObjectId.isValid(id)) return null
  const db = await getDb()
  return db.collection('users').findOne({ _id: new ObjectId(id) }, { projection: { passwordHash: 0 } })
}

export async function listUsers(storeId) {
  const db = await getDb()
  return db
    .collection('users')
    .find(storeId ? { storeId } : { role: 'superadmin' }, { projection: { passwordHash: 0 } })
    .sort({ role: 1, name: 1 })
    .toArray()
}

/** Login: devuelve el usuario si la contraseña es correcta y está activo. */
export async function authenticate(email, password) {
  const user = await findUserByEmail(email)
  // Se verifica igual con un hash falso para no revelar si el correo existe.
  const ok = await verifyPassword(password, user?.passwordHash ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '==')
  if (!user || !ok || !user.active) return null
  const db = await getDb()
  await db.collection('users').updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } })
  return user
}

// Los cambios que deben cerrar las sesiones abiertas (desactivar, cambiar
// contraseña o rol) suben sessionVersion: los tokens viejos dejan de valer.

/** Solo dentro de `storeId` (lo exige el panel del dueño). */
export async function updateStoreUser(storeId, id, { name, role, active, password }) {
  if (!ObjectId.isValid(id)) throw new Error('Usuario inválido')
  const set = { updatedAt: new Date() }
  let bump = false
  if (name !== undefined) set.name = String(name).trim()
  if (role !== undefined) {
    if (!['dueno', 'vendedor'].includes(role)) throw new Error('Rol inválido')
    set.role = role
    bump = true
  }
  if (active !== undefined) {
    set.active = Boolean(active)
    bump = true
  }
  if (password) {
    if (String(password).length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres')
    set.passwordHash = await hashPassword(password)
    bump = true
  }
  const db = await getDb()
  const res = await db
    .collection('users')
    .updateOne({ _id: new ObjectId(id), storeId }, { $set: set, ...(bump ? { $inc: { sessionVersion: 1 } } : {}) })
  if (!res.matchedCount) throw new Error('Usuario no encontrado en esta tienda')
}

export async function countActiveOwners(storeId) {
  const db = await getDb()
  return db.collection('users').countDocuments({ storeId, role: 'dueno', active: true })
}
