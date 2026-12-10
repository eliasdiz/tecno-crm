// Cuidado de la sesión de WhatsApp de cada worker (carpeta .wwebjs_auth).

import fs from 'node:fs'
import path from 'node:path'

const AUTH_DIR = path.resolve('.wwebjs_auth')

/**
 * Impide que corran dos copias con la misma sesión. Si pasa, WhatsApp ve el
 * mismo dispositivo conectado dos veces y lo desvincula (LOGOUT).
 */
export function lockSession(clientId) {
  fs.mkdirSync(AUTH_DIR, { recursive: true })
  const file = path.join(AUTH_DIR, `${clientId}.lock`)
  let pid = 0
  try {
    pid = Number(fs.readFileSync(file, 'utf8'))
  } catch {}
  if (pid && pid !== process.pid) {
    let alive = true
    try {
      process.kill(pid, 0)
    } catch {
      alive = false
    }
    if (alive) {
      console.error(
        `❌ Ya hay otro proceso (PID ${pid}) usando la sesión "${clientId}". Ciérralo primero:` +
          ` dos copias con la misma sesión hacen que WhatsApp la desvincule.`,
      )
      process.exit(1)
    }
  }
  fs.writeFileSync(file, String(process.pid))
  process.on('exit', () => {
    try {
      if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.unlinkSync(file)
    } catch {}
  })
}

/**
 * Cuando WhatsApp desvincula el dispositivo (LOGOUT), la librería borra la
 * sesión con Chrome todavía abierto: en Windows falla con EBUSY y tumba el
 * proceso con un error confuso. Aquí se cierra Chrome, se borra la sesión y
 * se sale con un mensaje claro (al volver a arrancar pide QR).
 */
export function handleLogout(client, clientId, log = console.log) {
  process.on('unhandledRejection', (error) => {
    if (/EBUSY|EPERM/.test(String(error?.message ?? error))) return
    throw error
  })
  client.on('disconnected', async (reason) => {
    if (reason !== 'LOGOUT') return
    log('🔒 WhatsApp desvinculó este dispositivo. Vuelve a arrancar el proceso y escanea el QR otra vez.')
    await client.destroy().catch(() => {})
    await fs.promises
      .rm(path.join(AUTH_DIR, `session-${clientId}`), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
      .catch(() => {})
    process.exit(1)
  })
}
