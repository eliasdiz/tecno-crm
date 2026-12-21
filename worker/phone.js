import { normalizePhone } from '../src/lib/util.js'

// WhatsApp identifica a muchos contactos con un id interno ("…@lid") en vez de
// su número ("57300…@c.us"), y en esos casos contact.number trae el lid, no el
// teléfono. Aquí se traduce siempre al número real; si no se puede, null.
const cache = new Map()

export async function phoneFromWid(client, wid) {
  const id = typeof wid === 'string' ? wid : wid?._serialized
  if (!id) return null
  if (id.endsWith('@c.us')) return normalizePhone(id.split('@')[0])
  if (!id.endsWith('@lid')) return null
  if (cache.has(id)) return cache.get(id)
  let phone = null
  try {
    const [found] = await client.getContactLidAndPhone([id])
    if (found?.pn) phone = normalizePhone(String(found.pn).split('@')[0])
  } catch (error) {
    console.error('[lid]', error.message)
  }
  if (phone) cache.set(id, phone)
  return phone
}

export const maskPhone = (phone) => (phone ? `…${String(phone).slice(-4)}` : '(desconocido)')
