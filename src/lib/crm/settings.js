import { getDb } from '../db.js'
import { DEFAULT_SETTINGS } from '../../config/defaults.js'

// Configuración que el dueño edita en /panel/config (_id = storeId).

export async function getSettings(storeId) {
  if (!storeId) throw new Error('getSettings: falta storeId')
  const db = await getDb()
  const doc = await db.collection('settings').findOne({ _id: storeId })
  return { ...DEFAULT_SETTINGS, ...(doc ?? {}) }
}

const NUMERIC = [
  'margenPct',
  'margenMinimo',
  'umbralIntencion',
  'precioVigenteHoras',
  'consultaEsperaMin',
  'consultaTopeDia',
  'consultaHoraInicio',
  'consultaHoraFin',
]
const BOOLEAN = ['consultarProveedores']
const TEXT = ['paymentMessage']

export async function saveSettings(storeId, input) {
  if (!storeId) throw new Error('saveSettings: falta storeId')
  const update = {}
  for (const key of NUMERIC) {
    if (input[key] === undefined || input[key] === '') continue
    const n = Number(input[key])
    if (Number.isNaN(n) || n < 0) throw new Error(`Valor inválido para ${key}`)
    update[key] = n
  }
  for (const key of BOOLEAN) {
    if (typeof input[key] === 'boolean') update[key] = input[key]
  }
  for (const key of ['consultaHoraInicio', 'consultaHoraFin']) {
    if (update[key] !== undefined && (update[key] > 24 || !Number.isInteger(update[key]))) throw new Error('Las horas van de 0 a 24')
  }
  const hours = { ...(await getSettings(storeId)), ...update }
  if (hours.consultaHoraInicio >= hours.consultaHoraFin) throw new Error('La hora de inicio de las consultas debe ser antes de la hora de fin')
  for (const key of TEXT) {
    if (typeof input[key] === 'string' && input[key].trim()) update[key] = input[key]
  }
  const db = await getDb()
  await db.collection('settings').updateOne({ _id: storeId }, { $set: { ...update, updatedAt: new Date() } }, { upsert: true })
  return getSettings(storeId)
}
