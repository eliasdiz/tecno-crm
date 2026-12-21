// Reporta al panel (colección waLinks) el estado del WhatsApp de este proceso:
// QR por escanear, conectado, número vinculado, última actividad y un latido
// cada 30 s. También atiende "Desvincular" desde el panel: cierra la sesión
// en WhatsApp (el dispositivo desaparece del celular) y termina el proceso.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getLink, reportLink } from '../src/lib/crm/whatsappLinks.js'

const HEARTBEAT_MS = 30000
const ACTIVITY_EVERY_MS = 60000

// Opciones del Client según quién lo arranca. Con el supervisor, el QR vence
// tras unos intentos (~3 min) para no dejar Chrome prendido esperando, y se le
// da más tiempo a WhatsApp Web para cargar (una VPS pequeña es lenta).
export function qrOptions() {
  const retries = Number(process.env.WA_QR_MAX_RETRIES || 0)
  return retries > 0 ? { qrMaxRetries: retries, authTimeoutMs: 90000 } : {}
}

export function trackLink(client, { storeId, kind, session, log = console.log }) {
  let unlinking = false
  const report = (patch) =>
    reportLink(storeId, kind, { ...patch, seenAt: new Date() }).catch((error) => console.error('[waLinks]', error.message))

  report({ status: 'iniciando', qr: null, startedAt: new Date(), host: os.hostname(), pid: process.pid })

  client.on('qr', (qr) => report({ status: 'qr', qr, qrAt: new Date(), error: null }))
  client.on('authenticated', () => report({ status: 'iniciando', qr: null }))
  client.on('ready', () =>
    report({
      status: 'conectado',
      qr: null,
      error: null,
      phone: client.info?.wid?.user ?? null,
      name: client.info?.pushname ?? null,
      connectedAt: new Date(),
    }),
  )
  client.on('auth_failure', (message) => report({ status: 'error', error: `Falló la autenticación: ${message}` }))
  client.on('disconnected', async (reason) => {
    if (unlinking) return
    if (reason === 'LOGOUT') {
      // Lo desvincularon desde el celular: no se vuelve a arrancar solo.
      await report({
        wanted: false,
        status: 'apagado',
        qr: null,
        phone: null,
        name: null,
        error: 'Se desvinculó desde el celular. Dale "Vincular" para conectarlo otra vez.',
      })
    } else if (/qrcode/i.test(String(reason))) {
      await report({ wanted: false, status: 'apagado', qr: null, error: 'El QR venció sin escanearse. Dale "Vincular" otra vez.' })
      // Nunca se vinculó: la sesión a medio crear haría colgar el próximo intento.
      await client.destroy().catch(() => {})
      if (session) {
        await fs.promises
          .rm(path.resolve('.wwebjs_auth', `session-${session}`), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
          .catch(() => {})
      }
      process.exit(3)
    } else {
      await report({ status: 'reconectando', error: `Se desconectó (${reason}). Reintentando…` })
    }
  })

  let lastActivity = 0
  client.on('message_create', () => {
    const now = Date.now()
    if (now - lastActivity < ACTIVITY_EVERY_MS) return
    lastActivity = now
    report({ activityAt: new Date(now) })
  })

  const beat = async () => {
    try {
      const link = await getLink(storeId, kind)
      if (link?.unlink && !unlinking) return unlink()
      await reportLink(storeId, kind, { seenAt: new Date() })
    } catch (error) {
      console.error('[waLinks]', error.message)
    }
  }
  setInterval(beat, HEARTBEAT_MS).unref()

  async function unlink() {
    unlinking = true
    log('🔌 Desvinculado desde el panel: cerrando la sesión en WhatsApp…')
    // Con el supervisor, él borra la sesión y da la orden por cumplida. Sin él
    // (Docker reinicia este proceso) se hace aquí: si la orden queda marcada,
    // el proceso la vuelve a ver al arrancar y se cierra una y otra vez.
    const alone = !process.env.WA_SUPERVISED
    await report({
      status: 'apagado',
      qr: null,
      ...(alone ? { unlink: false, wanted: false, phone: null, name: null, error: null } : {}),
    })
    try {
      // Sin sesión abierta (esperando QR) no hay nada que cerrar en WhatsApp.
      if (client.info?.wid) await client.logout()
      else await client.destroy()
    } catch (error) {
      console.error('[unlink]', error.message)
      await client.destroy().catch(() => {})
    }
    if (alone && session) {
      await fs.promises
        .rm(path.resolve('.wwebjs_auth', `session-${session}`), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
        .catch((error) => console.error('[unlink]', error.message))
    }
    process.exit(0)
  }
}
