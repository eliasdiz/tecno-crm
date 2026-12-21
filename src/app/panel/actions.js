'use server'

import { revalidatePath } from 'next/cache'
import { ObjectId } from 'mongodb'
import { getDb } from '@/lib/db.js'
import { requirePanel } from '@/lib/session.js'
import { queueMessage } from '@/lib/crm/messaging.js'
import { appendMessage, pauseBot, updateLead, STAGES } from '@/lib/crm/leads.js'
import { confirmPayment, rejectPayment, setOrderStatus } from '@/lib/crm/orders.js'
import { saveSupplier, deleteSupplier, updatePriceManually, listFollowedChannels } from '@/lib/crm/prices.js'
import { saveSettings } from '@/lib/crm/settings.js'
import { cleanWhatsapp, updateStore, updateStoreBrand, updateStoreContent } from '@/lib/stores.js'
import { deleteLogo, deleteUnusedImages, saveImage, saveLogo } from '@/lib/storeAssets.js'
import { cleanStoreContent, referencedImages } from '@/lib/storeContent.js'
import { countActiveOwners, createUser, updateStoreUser } from '@/lib/users.js'
import { STORE_ROLES } from '@/lib/permissions.js'
import { describeLink, getLinks, requestLink, requestUnlink } from '@/lib/crm/whatsappLinks.js'
import { qrPath } from '@/lib/qr.js'

// Acciones del panel. Una server action se puede invocar directamente, así
// que CADA una revisa la sesión y el permiso, y toma la tienda de la sesión
// (nunca de los argumentos).

const panel = (perm) => requirePanel(perm, { action: true })

export async function sendManualMessage(phone, text) {
  const { storeId, store } = await panel('conversaciones')
  if (!text?.trim()) return
  await queueMessage(storeId, phone, text)
  await appendMessage(storeId, phone, 'assistant', text, { by: 'humano' })
  // Escribir desde el panel también es tomar la conversación (ventana corta).
  await pauseBot(storeId, phone, store.whatsapp.takeoverMinutes)
  revalidatePath(`/panel/conversaciones/${phone}`)
}

/** take=true: el encargado toma la conversación; false: reactiva el bot ya. */
export async function setBotPause(phone, take) {
  const { storeId, store } = await panel('conversaciones')
  if (take) await pauseBot(storeId, phone, store.whatsapp.takeoverMinutes || 30)
  else await updateLead(storeId, phone, { botPausedUntil: null })
  revalidatePath(`/panel/conversaciones/${phone}`)
}

export async function setLeadStage(phone, stage) {
  const { storeId } = await panel('conversaciones')
  if (!STAGES.includes(stage)) throw new Error('Etapa inválida')
  await updateLead(storeId, phone, { stage })
  revalidatePath(`/panel/conversaciones/${phone}`)
  revalidatePath('/panel/conversaciones')
}

export async function confirmOrderPayment(id, note) {
  const { storeId, user } = await panel('pagos.confirmar')
  await confirmPayment(storeId, id, { note, by: user.name || user.email })
  revalidatePath('/panel/pagos')
  revalidatePath('/panel')
}

export async function rejectOrderPayment(id, reason) {
  const { storeId, user } = await panel('pagos.confirmar')
  await rejectPayment(storeId, id, { reason, by: user.name || user.email })
  revalidatePath('/panel/pagos')
  revalidatePath('/panel')
}

export async function changeOrderStatus(id, status) {
  const { storeId } = await panel('pagos.confirmar')
  await setOrderStatus(storeId, id, status)
  revalidatePath('/panel/pagos')
}

export async function upsertSupplierAction(form) {
  const { storeId } = await panel('proveedores')
  // El nombre del canal sale de los que sigue el WhatsApp del lector, no del formulario.
  const channelId = String(form.channelId ?? '')
  const channel = channelId ? (await listFollowedChannels(storeId)).find((c) => c.channelId === channelId) : null
  await saveSupplier(storeId, {
    id: form.id || undefined,
    name: form.name,
    contactName: form.contactName,
    phone: form.phone,
    channelId,
    channelName: channel?.name ?? form.channelName,
    categories: String(form.categories ?? '').split(','),
    active: form.active !== false,
    notes: form.notes,
  })
  revalidatePath('/panel/proveedores')
}

export async function deactivateSupplierAction(id) {
  const { storeId } = await panel('proveedores')
  await deleteSupplier(storeId, id)
  revalidatePath('/panel/proveedores')
}

export async function updatePriceAction(id, cost, available) {
  const { storeId } = await panel('precios')
  await updatePriceManually(storeId, id, { cost, available })
  revalidatePath('/panel/precios')
}

export async function saveSettingsAction(form) {
  const { storeId, store } = await panel('config')
  await saveSettings(storeId, form)
  // El dueño solo cambia a quién le llegan los avisos; el modo prueba y los
  // números permitidos los maneja el super admin.
  if (form.managerPhone !== undefined) {
    await updateStore(storeId, { whatsapp: cleanWhatsapp({ ...store.whatsapp, managerPhone: form.managerPhone }) })
  }
  revalidatePath('/panel/config')
}

/** Marca de la tienda: color y logo. Llega como FormData (el logo es un archivo). */
export async function saveBrandAction(formData) {
  const { storeId } = await panel('pagina')
  const input = { primary: String(formData.get('primary') ?? '') }
  const file = formData.get('logo')
  if (formData.get('removeLogo') === '1') {
    await deleteLogo(storeId)
    input.logo = null
  } else if (file && typeof file === 'object' && file.size > 0) {
    input.logo = await saveLogo(storeId, Buffer.from(await file.arrayBuffer()))
  }
  await updateStoreBrand(storeId, input)
  // El color y el logo salen en todo el panel, la landing y el login.
  revalidatePath('/', 'layout')
}

/** Contenido de la página de la tienda (formulario de /panel/pagina). */
export async function savePageContentAction(input) {
  const { storeId } = await panel('pagina')
  const content = cleanStoreContent(input)
  await updateStoreContent(storeId, content)
  await deleteUnusedImages(storeId, referencedImages(content))
  revalidatePath('/', 'layout')
  return content
}

/** Sube una foto para la página y devuelve su URL (se usa al guardar el formulario). */
export async function uploadImageAction(formData) {
  const { storeId } = await panel('pagina')
  const file = formData.get('file')
  if (!file || typeof file !== 'object' || !file.size) throw new Error('No llegó la imagen')
  return saveImage(storeId, Buffer.from(await file.arrayBuffer()))
}

export async function markAlertsRead() {
  const { storeId } = await panel('inicio')
  const db = await getDb()
  await db.collection('alerts').updateMany({ storeId, read: false }, { $set: { read: true } })
  revalidatePath('/panel')
}

export async function markAlertRead(id) {
  const { storeId } = await panel('inicio')
  if (!ObjectId.isValid(id)) return
  const db = await getDb()
  await db.collection('alerts').updateOne({ _id: new ObjectId(id), storeId }, { $set: { read: true } })
  revalidatePath('/panel')
}

// ── Usuarios de la tienda (dueño) ─────────────────────────────────────

export async function createStoreUserAction(form) {
  const { storeId } = await panel('usuarios')
  if (!STORE_ROLES.includes(form.role)) throw new Error('Rol inválido')
  await createUser({ email: form.email, password: form.password, name: form.name, role: form.role, storeId })
  revalidatePath('/panel/usuarios')
}

export async function updateStoreUserAction(id, changes) {
  const { storeId, user } = await panel('usuarios')
  const demotingOwner = changes.role === 'vendedor' || changes.active === false
  if (id === user._id && demotingOwner) throw new Error('No puedes quitarte tu propio acceso')
  if (demotingOwner && (await countActiveOwners(storeId)) <= 1) {
    const db = await getDb()
    const target = ObjectId.isValid(id) ? await db.collection('users').findOne({ _id: new ObjectId(id), storeId }) : null
    if (target?.role === 'dueno') throw new Error('La tienda debe tener al menos un dueño activo')
  }
  await updateStoreUser(storeId, id, {
    name: changes.name,
    role: changes.role,
    active: changes.active,
    password: changes.password,
  })
  revalidatePath('/panel/usuarios')
}

// ── WhatsApp (vincular los dos números de la tienda) ─────────────────

function publicLink(link) {
  const { state, text } = describeLink(link)
  return {
    kind: link.kind,
    state,
    text,
    phone: link.phone ?? null,
    name: link.name ?? null,
    connectedAt: link.connectedAt ?? null,
    activityAt: link.activityAt ?? null,
    seenAt: link.seenAt ?? null,
    qr: state === 'qr' ? qrPath(link.qr) : null,
  }
}

export async function getWhatsappLinksAction() {
  const { storeId } = await panel('whatsapp')
  const links = await getLinks(storeId)
  return Object.fromEntries(Object.entries(links).map(([kind, link]) => [kind, publicLink(link)]))
}

export async function linkWhatsappAction(kind) {
  const { storeId } = await panel('whatsapp')
  await requestLink(storeId, kind)
  return getWhatsappLinksAction()
}

export async function unlinkWhatsappAction(kind) {
  const { storeId } = await panel('whatsapp')
  await requestUnlink(storeId, kind)
  return getWhatsappLinksAction()
}
