// Servidor de WhatsApp: arranca y detiene los procesos de WhatsApp de TODAS
// las tiendas según lo que se pida en el panel (Panel → WhatsApp). Es lo que
// corre en la VPS (Docker). Una tienda nueva no requiere tocar el servidor.
//
//   npm run supervisor
//
// Por cada vinculación pedida (colección waLinks):
//   precios → node worker/proveedores.js --store <tienda>   (sesión listas-<tienda>)
//   ventas  → node worker/whatsapp.js   --store <tienda>    (sesión bot-<tienda>)
//
// - Si un proceso se cae, se vuelve a arrancar con espera creciente (10 s … 5 min).
// - "Desvincular": el proceso cierra la sesión en WhatsApp y sale; aquí se
//   borra la sesión guardada para que la próxima vez pida QR.
// - Tienda inactiva: se detienen sus procesos (sin desvincular).
// - Es el único dueño de .wwebjs_auth: al arrancar borra candados viejos.

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { getDb } from '../src/lib/db.js'
import { LINK_KINDS, linkId, pendingLinks, reportLink } from '../src/lib/crm/whatsappLinks.js'

const AUTH_DIR = path.resolve('.wwebjs_auth')
const TICK_MS = 10000
const UNLINK_GRACE_MS = 90000
const STOP_GRACE_MS = 15000
const QR_MAX_RETRIES = process.env.WA_QR_MAX_RETRIES || '8'

const log = (...args) => console.log(new Date().toLocaleTimeString('es-CO'), '[supervisor]', ...args)

// linkId → { proc, storeId, kind, stopping, unlinkSince }
const children = new Map()
// linkId → { failures, notBefore }
const backoff = new Map()

// Candados de Chrome y de session.js que quedan si el contenedor se apagó de golpe.
function clearLocks(session) {
  const dir = path.join(AUTH_DIR, `session-${session}`)
  for (const name of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
    fs.rmSync(path.join(dir, name), { force: true })
  }
  fs.rmSync(path.join(AUTH_DIR, `${session}.lock`), { force: true })
}

function clearAllLocks() {
  if (!fs.existsSync(AUTH_DIR)) return
  for (const entry of fs.readdirSync(AUTH_DIR)) {
    if (entry.endsWith('.lock')) fs.rmSync(path.join(AUTH_DIR, entry), { force: true })
    else if (entry.startsWith('session-')) clearLocks(entry.slice('session-'.length))
  }
}

function prefixLines(stream, prefix, write) {
  let buffer = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) write(`${prefix} ${line}`)
  })
}

function start(link) {
  const { storeId, kind } = link
  const id = linkId(storeId, kind)
  const def = LINK_KINDS[kind]
  const session = def.session(storeId)
  clearLocks(session)
  // ¿Hay una sesión guardada? Si la hay, NUNCA se borra por una caída: puede
  // ser un WhatsApp vinculado que solo tardó en cargar.
  const fresh = !fs.existsSync(path.join(AUTH_DIR, `session-${session}`))
  log(`▶ ${id}`)
  const proc = spawn(process.execPath, [def.script, '--store', storeId], {
    env: { ...process.env, WA_QR_MAX_RETRIES: QR_MAX_RETRIES, WA_SUPERVISED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const prefix = `[${id}]`
  prefixLines(proc.stdout, prefix, (l) => process.stdout.write(`${l}\n`))
  prefixLines(proc.stderr, prefix, (l) => process.stderr.write(`${l}\n`))
  const child = { proc, storeId, kind, fresh, startedAt: new Date(), stopping: false, unlinkSince: null, unwantedSince: null }
  children.set(id, child)
  proc.on('exit', (code, signal) => onExit(id, child, code, signal).catch((e) => log('error', e.message)))
}

async function onExit(id, child, code, signal) {
  children.delete(id)
  log(`■ ${id} terminó (${signal ?? `código ${code}`})`)
  const db = await getDb()
  const link = await db.collection('waLinks').findOne({ _id: id })
  if (link?.unlink) return finishUnlink(link)
  // Se cayó antes de quedar vinculado: la sesión a medio crear hace que los
  // siguientes arranques se queden colgados. Solo se borra si la creó este
  // intento o si WhatsApp pidió QR (o sea, no estaba vinculada).
  const askedQr = link?.qrAt && new Date(link.qrAt) >= child.startedAt
  if (!link?.phone && (child.fresh || askedQr)) {
    const session = LINK_KINDS[child.kind].session(child.storeId)
    fs.rmSync(path.join(AUTH_DIR, `session-${session}`), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
  // Detenido a propósito, o cancelaron el QR: no se vuelve a arrancar.
  if (child.stopping || !link?.wanted) return
  // Se cayó solo: reintento con espera creciente.
  const state = backoff.get(id) ?? { failures: 0 }
  state.failures++
  const waitMs = Math.min(5 * 60000, 10000 * 2 ** (state.failures - 1))
  state.notBefore = Date.now() + waitMs
  backoff.set(id, state)
  await reportLink(child.storeId, child.kind, {
    status: 'reconectando',
    error: `El proceso se cerró (${signal ?? `código ${code}`}). Reintento en ${Math.round(waitMs / 1000)} s.`,
  })
}

async function finishUnlink(link) {
  const session = LINK_KINDS[link.kind].session(link.storeId)
  fs.rmSync(path.join(AUTH_DIR, `session-${session}`), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  clearLocks(session)
  backoff.delete(link._id)
  await reportLink(link.storeId, link.kind, { unlink: false, wanted: false, status: 'apagado', qr: null, phone: null, name: null, error: null })
  log(`🔌 ${link._id} desvinculado`)
}

function stop(id, reason) {
  const child = children.get(id)
  if (!child || child.stopping) return
  child.stopping = true
  log(`⏹ ${id}: ${reason}`)
  child.proc.kill('SIGTERM')
  setTimeout(() => child.proc.exitCode === null && child.proc.kill('SIGKILL'), STOP_GRACE_MS).unref()
}

let ticking = false
async function tick() {
  if (ticking) return
  ticking = true
  try {
    const db = await getDb()
    const [links, stores] = await Promise.all([
      pendingLinks(),
      db.collection('stores').find({}, { projection: { active: 1 } }).toArray(),
    ])
    const active = new Set(stores.filter((s) => s.active !== false).map((s) => s._id))
    const seen = new Set()
    // Un arranque por vuelta (cada 10 s): varios Chrome cargando a la vez se
    // ahogan y WhatsApp Web no alcanza a cargar.
    let started = false

    for (const link of links) {
      if (!LINK_KINDS[link.kind]) continue
      const id = link._id
      seen.add(id)
      const child = children.get(id)

      if (link.unlink) {
        // El proceso lo ve en su próximo latido (≤ 30 s), cierra sesión y sale.
        if (!child) await finishUnlink(link)
        else if (!child.unlinkSince) child.unlinkSince = Date.now()
        else if (Date.now() - child.unlinkSince > UNLINK_GRACE_MS) stop(id, 'no respondió a desvincular')
        continue
      }

      if (!active.has(link.storeId)) {
        if (child) {
          stop(id, 'tienda inactiva')
          await reportLink(link.storeId, link.kind, { status: 'apagado', error: 'La tienda está inactiva.' })
        }
        continue
      }

      if (!child && !started && Date.now() >= (backoff.get(id)?.notBefore ?? 0)) {
        start(link)
        started = true
      }
    }

    // Lo que ya no se pide. Si el QR venció, el proceso sale solo tras limpiar
    // su sesión: se le dan unos segundos antes de detenerlo.
    for (const [id, child] of children) {
      if (seen.has(id)) {
        child.unwantedSince = null
        continue
      }
      child.unwantedSince ??= Date.now()
      if (Date.now() - child.unwantedSince > 20000) stop(id, 'ya no se pide')
    }

    // Conectado un buen rato: se olvida el historial de caídas.
    for (const [id, state] of backoff) {
      if (children.has(id) && Date.now() - state.notBefore > 10 * 60000) backoff.delete(id)
    }
  } catch (error) {
    log('error:', error.message)
  } finally {
    ticking = false
  }
}

let shuttingDown = false
async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  log('Cerrando: deteniendo los procesos de WhatsApp…')
  for (const id of children.keys()) stop(id, 'apagando el servidor')
  const deadline = Date.now() + STOP_GRACE_MS + 2000
  while (children.size && Date.now() < deadline) await new Promise((r) => setTimeout(r, 250))
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

async function main() {
  await getDb()
  fs.mkdirSync(AUTH_DIR, { recursive: true })
  clearAllLocks()
  log('Listo. Vincula los WhatsApp desde Panel → WhatsApp.')
  await tick()
  setInterval(tick, TICK_MS)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
