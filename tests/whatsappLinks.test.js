import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeLink, HEARTBEAT_STALE_MS, neverLinked } from '../src/lib/crm/whatsappLinks.js'
import { can, permForPath } from '../src/lib/permissions.js'
import { qrPath } from '../src/lib/qr.js'

const NOW = Date.parse('2026-12-14T15:00:00Z')
const ago = (ms) => new Date(NOW - ms)

test('estado de la vinculación para el panel', () => {
  assert.equal(describeLink({ wanted: false }, NOW).state, 'apagado')
  assert.equal(describeLink({ wanted: false, error: 'El QR venció' }, NOW).text, 'El QR venció')
  // Recién pedido, el servidor todavía no lo arranca.
  assert.equal(describeLink({ wanted: true, requestedAt: ago(5000) }, NOW).state, 'esperando')
  // Pedido hace rato y sin latido: el servidor está caído.
  assert.equal(describeLink({ wanted: true, requestedAt: ago(HEARTBEAT_STALE_MS + 1000) }, NOW).state, 'sin_senal')
  assert.equal(describeLink({ wanted: true, status: 'qr', qr: 'x', seenAt: ago(1000) }, NOW).state, 'qr')
  assert.equal(describeLink({ wanted: true, status: 'conectado', seenAt: ago(1000) }, NOW).state, 'conectado')
  assert.equal(
    describeLink({ wanted: true, status: 'conectado', seenAt: ago(HEARTBEAT_STALE_MS + 1000), requestedAt: ago(86400000) }, NOW).state,
    'sin_senal',
  )
  assert.equal(describeLink({ wanted: false, unlink: true, status: 'conectado', seenAt: ago(1000) }, NOW).state, 'desvinculando')
  // QR listo que nadie pidió (o recién cancelado): sin vincular, no "Escanea el QR".
  assert.equal(describeLink({ wanted: false, status: 'qr', qr: 'x', seenAt: ago(1000) }, NOW).state, 'apagado')
  // Cancelar un QR sin escanear no es desvincular.
  assert.ok(neverLinked({ status: 'qr', phone: null }))
  assert.ok(neverLinked(null))
  assert.ok(!neverLinked({ status: 'conectado', phone: '573000000000' }))
  assert.ok(!neverLinked({ status: 'iniciando', phone: null }))
  // Arrancado a mano (sin panel) y conectado: se muestra conectado.
  assert.equal(describeLink({ status: 'conectado', seenAt: ago(1000) }, NOW).state, 'conectado')
})

test('permiso de WhatsApp: dueño y super admin, no vendedor', () => {
  assert.ok(can({ role: 'dueno' }, 'whatsapp'))
  assert.ok(can({ role: 'superadmin' }, 'whatsapp'))
  assert.ok(!can({ role: 'vendedor' }, 'whatsapp'))
  assert.equal(permForPath('/panel/whatsapp'), 'whatsapp')
})

test('QR en SVG', () => {
  const { size, path } = qrPath('2@abc,def,ghi')
  assert.ok(size >= 29)
  assert.match(path, /^M\d+ \d+h1v1h-1z/)
})
