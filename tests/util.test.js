import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizePhone,
  productKey,
  productMatches,
  salePrice,
  fillTemplate,
  isOpen,
  nextOpening,
  formatCOP,
} from '../src/lib/util.js'
import { normalizeHistory, stripToolEcho } from '../src/lib/llm.js'
import { receiptWarnings } from '../src/lib/crm/orders.js'
import { expandVariants, hasColor, listColors, mergeListItems } from '../src/lib/util.js'

const HOURS = { 0: null, 1: ['09:00', '19:00'], 2: ['09:00', '19:00'], 3: ['09:00', '19:00'], 4: ['09:00', '19:00'], 5: ['09:00', '19:00'], 6: ['09:00', '17:00'] }

test('normalizePhone agrega el 57 a celulares colombianos', () => {
  assert.equal(normalizePhone('300 123 4567'), '573001234567')
  assert.equal(normalizePhone('+57 300-123-4567'), '573001234567')
})

test('productKey y productMatches toleran formatos distintos', () => {
  assert.equal(productKey({ modelo: 'iPhone 13', capacidad: '128 GB', estado: 'Usado' }), 'iphone 13|128gb|usado')
  assert.ok(productMatches({ modelo: 'iPhone 13', capacidad: '128', estado: 'usado' }, { modelo: 'iphone 13', capacidad: '128GB', estado: 'usado' }))
  assert.ok(!productMatches({ modelo: 'iPhone 13', capacidad: '128', estado: 'usado' }, { modelo: 'iPhone 13', capacidad: '256GB', estado: 'usado' }))
  assert.ok(!productMatches({ modelo: 'iPhone 13', estado: 'nuevo' }, { modelo: 'iPhone 13', estado: 'exhibición' }))
})

test('productMatches no confunde variantes del mismo número', () => {
  const m = (w, o) => productMatches({ modelo: w }, { modelo: o })
  assert.ok(!m('iPhone 17 Air', 'iPhone 17'))
  assert.ok(!m('iPhone 17', 'iPhone 17 Air'))
  assert.ok(!m('iPhone 15', 'iPhone 15 Pro Max'))
  assert.ok(!m('iPhone 15 Pro', 'iPhone 15 Pro Max'))
  assert.ok(!m('Galaxy S24', 'Galaxy S24 Ultra'))
  assert.ok(m('Apple iPhone 15 Pro', 'iPhone 15 Pro'))
  assert.ok(m('Galaxy A55', 'Samsung Galaxy A55 5G'))
  // Sin la palabra "iPhone" (pasó en la prueba real: "Apple 14 Pro Max").
  assert.ok(m('14 Pro Max', 'iPhone 14 Pro Max'))
  assert.ok(m('IPHONE 14 PRO MAX', '14 Pro Max'))
  assert.ok(!m('14 Pro', 'iPhone 14 Pro Max'))
  assert.ok(!m('iPad 10', '10'))
  assert.ok(m('Apple Watch SE 3', 'Watch SE 3 (44mm)'))
  assert.ok(!m('Watch SE 3 40mm', 'Watch SE 3 (44mm)'))
})

test('salePrice usa el mayor entre margen % y margen mínimo, redondeado a miles', () => {
  assert.equal(salePrice(2_000_000, { margenPct: 12, margenMinimo: 60_000 }), 2_240_000)
  assert.equal(salePrice(100_000, { margenPct: 12, margenMinimo: 60_000 }), 160_000)
  assert.equal(salePrice(1_234_567, { margenPct: 10, margenMinimo: 0 }), 1_359_000)
})

test('fillTemplate reemplaza solo las llaves conocidas', () => {
  assert.equal(fillTemplate('Pedido {codigo} por {valor} {otro}', { codigo: 'PED-0001', valor: '$1' }), 'Pedido PED-0001 por $1 {otro}')
})

test('horario de Bogotá (UTC−5)', () => {
  // Martes 3 dic 2026, 10:00 Bogotá = 15:00 UTC
  assert.ok(isOpen(HOURS, new Date('2026-12-01T15:00:00Z')))
  // Martes 20:00 Bogotá = miércoles 01:00 UTC → cerrado
  assert.ok(!isOpen(HOURS, new Date('2026-12-02T01:00:00Z')))
  // Próxima apertura: miércoles 09:00 Bogotá = 14:00 UTC
  assert.equal(nextOpening(HOURS, new Date('2026-12-02T01:00:00Z')).toISOString(), '2026-12-02T14:00:00.000Z')
  // Sábado 18:00 Bogotá → lunes 09:00 (domingo cerrado)
  assert.equal(nextOpening(HOURS, new Date('2026-12-05T23:00:00Z')).toISOString(), '2026-12-07T14:00:00.000Z')
})

test('normalizeHistory alterna turnos y empieza por el usuario', () => {
  const out = normalizeHistory([
    { role: 'assistant', content: 'hola' },
    { role: 'user', content: 'a cómo' },
    { role: 'user', content: 'el 13' },
    { role: 'assistant', content: 'ya te digo' },
  ])
  assert.deepEqual(out, [
    { role: 'user', content: 'a cómo\nel 13' },
    { role: 'assistant', content: 'ya te digo' },
  ])
})

test('receiptWarnings marca valor distinto y código ausente', () => {
  const order = { code: 'PED-0007', amount: 2_240_000 }
  const w = receiptWarnings(order, { esComprobante: true, valor: 2_000_000, referencia: 'pago celular', fecha: new Date().toISOString() })
  assert.equal(w.length, 2)
  assert.deepEqual(receiptWarnings(order, { esComprobante: true, valor: 2_240_000, referencia: 'PED-0007', fecha: new Date().toISOString() }), [])
  assert.equal(formatCOP(2240000), '$2.240.000')
})

test('selectNewMessages deja solo listas nuevas del proveedor, en orden', async () => {
  const { selectNewMessages, contentFingerprint } = await import('../src/lib/util.js')
  const msgs = [
    { id: 'c', at: '2026-12-04T15:00:00Z', text: 'iPhone 13 128 usado 1.250', fromMe: false },
    { id: 'a', at: '2026-12-04T10:00:00Z', text: 'lista vieja 13 pro 1.900', fromMe: false },
    { id: 'b', at: '2026-12-04T14:00:00Z', text: 'Buenos días', fromMe: false },
    { id: 'd', at: '2026-12-04T14:30:00Z', text: '', hasImage: true, fromMe: false },
    { id: 'e', at: '2026-12-04T14:40:00Z', text: 'te pido 2 del 15', fromMe: true },
    { id: 'f', at: '2026-12-04T14:50:00Z', text: 'S24 256 3.100', fromMe: false },
  ]
  const out = selectNewMessages(msgs, { after: '2026-12-04T12:00:00Z', seenIds: new Set(['f']) })
  assert.deepEqual(out.map((m) => m.id), ['d', 'c'])
  assert.equal(contentFingerprint('iPhone 13  128 *usado*'), contentFingerprint('iphone 13 128 usado'))
})

test('buildPriceMatrix arma una fila por producto y una columna por proveedor', async () => {
  const { buildPriceMatrix } = await import('../src/lib/util.js')
  const now = new Date('2026-12-04T15:00:00Z')
  const base = { marca: 'Apple', modelo: 'iPhone 13', capacidad: '128gb', estado: 'usado', key: 'iphone 13|128gb|usado' }
  const m = buildPriceMatrix(
    [
      { ...base, _id: 1, supplierId: 'a', supplierName: 'Beta', cost: 1250000, available: true, updatedAt: '2026-12-04T10:00:00Z' },
      { ...base, _id: 2, supplierId: 'b', supplierName: 'Alfa', cost: 1100000, available: true, updatedAt: '2026-12-01T10:00:00Z' },
      { ...base, _id: 3, supplierId: 'c', supplierName: 'Gama', cost: null, available: false, updatedAt: '2026-12-04T10:00:00Z' },
      { ...base, _id: 4, modelo: 'iPhone 12', key: 'iphone 12|128gb|usado', supplierId: 'b', supplierName: 'Alfa', cost: 900000, available: true, updatedAt: '2026-12-04T10:00:00Z' },
    ],
    { maxAgeHours: 48, now },
  )
  assert.deepEqual(m.suppliers.map((s) => s.name), ['Alfa', 'Beta', 'Gama'])
  assert.deepEqual(m.rows.map((r) => r.modelo), ['iPhone 12', 'iPhone 13'])
  const row13 = m.rows[1]
  assert.equal(row13.cells.b.fresh, false) // de hace 3 días: no cuenta como mejor
  assert.deepEqual(row13.best, { supplierId: 'a', cost: 1250000 })
  assert.equal(row13.cells.c.available, false)
})

test('themeVars deriva las variables CSS del color de marca', async () => {
  const { themeVars } = await import('../src/lib/brand.js')
  assert.deepEqual(themeVars({}), {})
  const v = themeVars({ primary: '#3ccf91' })
  assert.equal(v['--brand'], '#3ccf91')
  assert.equal(v['--brand-glow'], 'rgba(60, 207, 145, 0.18)')
  // Sobre fondo claro (panel) un azul oscuro queda igual, con texto blanco.
  const light = themeVars({ primary: '#1a237e' }, 'light')
  assert.equal(light['--brand'], '#1a237e')
  assert.equal(light['--brand-ink'], '#ffffff')
  // Sobre fondo oscuro (landing) se aclara para que se vea, con texto oscuro.
  const dark = themeVars({ primary: '#1a237e' })
  assert.notEqual(dark['--brand'], '#1a237e')
  assert.notEqual(dark['--brand-ink'], '#ffffff')
  // Un amarillo claro se oscurece para usarse como texto sobre blanco.
  assert.notEqual(themeVars({ primary: '#ffd600' }, 'light')['--brand-text'], '#ffd600')
})

test('detectImageType acepta PNG/JPG/WebP y rechaza lo demás', async () => {
  const { detectImageType } = await import('../src/lib/storeAssets.js')
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])
  assert.equal(detectImageType(png), 'image/png')
  assert.equal(detectImageType(jpg), 'image/jpeg')
  assert.equal(detectImageType(webp), 'image/webp')
  assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')), null)
  assert.equal(detectImageType(Buffer.from('hi')), null)
})

test('permisos por rol', async () => {
  const { can, permForPath } = await import('../src/lib/permissions.js')
  assert.ok(can({ role: 'superadmin' }, 'usuarios'))
  assert.ok(can({ role: 'dueno' }, 'pagos.confirmar'))
  assert.ok(can({ role: 'vendedor' }, 'conversaciones'))
  assert.ok(!can({ role: 'vendedor' }, 'precios'))
  assert.ok(!can({ role: 'vendedor' }, 'pagos.confirmar'))
  assert.ok(!can(null, 'inicio'))
  assert.equal(permForPath('/panel/precios'), 'precios')
  assert.equal(permForPath('/panel'), 'inicio')
})

test('contraseñas con scrypt', async () => {
  const { hashPassword, verifyPassword } = await import('../src/lib/users.js')
  const hash = await hashPassword('clave-segura-123')
  assert.ok(await verifyPassword('clave-segura-123', hash))
  assert.ok(!(await verifyPassword('otra-clave', hash)))
  assert.ok(!(await verifyPassword('x', 'basura')))
})

test('normalizeDomains limpia y descarta lo inválido', async () => {
  const { normalizeDomains } = await import('../src/lib/stores.js')
  assert.deepEqual(normalizeDomains('https://Tienda.com/, www.tienda.com  basura, tienda.com'), ['tienda.com', 'www.tienda.com'])
})

test('stripToolEcho quita los argumentos de herramientas que se cuelan en el texto', async () => {
  const { stripToolEcho } = await import('../src/lib/llm.js')
  const echoed = '¡Hola! Abrimos de 9 a 6.\n\n{ "puntaje": 55, "resumen": "pregunta horario" }'
  assert.equal(stripToolEcho(echoed), '¡Hola! Abrimos de 9 a 6.')
  assert.equal(stripToolEcho('Te dejo los datos 👇'), 'Te dejo los datos 👇')
  assert.equal(stripToolEcho('```json\n{"motivo": "x"}\n```'), '')
})

test('cleanStoreContent limpia el formulario de Mi página', async () => {
  const { cleanStoreContent, contentToForm, formatHoursText } = await import('../src/lib/storeContent.js')
  const form = contentToForm({ name: 'Prueba', business: { name: 'Prueba', city: 'Cali' } })
  form.business.whatsapp = '313 513 5072'
  form.business.hours[1] = ['09:00', '18:00']
  form.catalog = [{ name: 'iPhone 17', img: '', precio: 0, efectivo: 3390000, desde: true }, { name: '', precio: 5 }]
  form.landing.promo = { title: 'Promo', text: ': hasta 72 meses', whatsappText: '' }
  const out = cleanStoreContent(form)
  assert.equal(out.business.whatsapp, '573135135072')
  assert.equal(out.business.whatsappDisplay, '+57 313 5135072')
  assert.equal(out.business.hoursText, formatHoursText(out.business.hours))
  assert.equal(out.catalog.length, 1)
  assert.equal(out.catalog[0].precio, 3390000) // un solo precio vale para los dos
  assert.equal(out.landing.promo.tail, ': hasta 72 meses')
  assert.equal(out.landing.heroTitle.length, 3)

  // Enlaces e imágenes peligrosos no pasan.
  const bad = (patch) => assert.throws(() => cleanStoreContent({ ...form, ...patch }))
  bad({ business: { ...form.business, instagram: 'javascript:alert(1)' } })
  bad({ business: { ...form.business, instagram: 'no es un enlace' } })
  assert.equal(cleanStoreContent({ ...form, business: { ...form.business, instagram: 'instagram.com/x' } }).business.instagram, 'https://instagram.com/x')
  bad({ landing: { ...form.landing, heroImage: 'javascript:alert(1)' } })
  bad({ landing: { ...form.landing, heroImage: '//evil.com/x.png' } })
  bad({ business: { ...form.business, name: '' } })
  bad({ business: { ...form.business, hours: { 1: ['18:00', '09:00'] } } })
  assert.equal(formatHoursText({ 0: null, 1: ['09:00', '18:00'] }), 'Lunes, 9:00 a. m. a 6:00 p. m. Martes a domingo cerrado.')
})

test('stripToolEcho quita la narración de herramientas y restos de código', () => {
  const raw = '¡Hola, Andres! ¿Lo buscas nuevo o usado? 🍎\n\n*Por ahora, registraré tu interés inicial.*\n\ntext'
  assert.equal(stripToolEcho(raw), '¡Hola, Andres! ¿Lo buscas nuevo o usado? 🍎')
  assert.equal(stripToolEcho('Te cuento: está en $2.128.000.\n\nVoy a registrar tu interés.'), 'Te cuento: está en $2.128.000.')
  assert.equal(stripToolEcho('Registré con gusto tu pedido y te paso los datos.'), 'Registré con gusto tu pedido y te paso los datos.')
})

test('listColors separa los colores de la lista del proveedor', () => {
  assert.deepEqual(listColors('Violeta'), ['Violeta'])
  assert.deepEqual(listColors('Morado, Negro y Blanco'), ['Morado', 'Negro', 'Blanco'])
  assert.deepEqual(listColors('Azul/Negro'), ['Azul', 'Negro'])
  assert.deepEqual(listColors('Azul | Borgoña'), ['Azul', 'Borgoña'])
  assert.deepEqual(listColors('todos los colores'), [])
  assert.deepEqual(listColors(''), [])
})

test('costForSalePrice: el precio del encargado sale tal cual al cliente', async () => {
  const { costForSalePrice } = await import('../src/lib/crm/managerReplies.js')
  const settings = { margenPct: 12, margenMinimo: 60000 }
  for (const price of [1890000, 2128000, 450000, 120000, 6990000]) {
    assert.equal(salePrice(costForSalePrice(price, settings), settings), price)
  }
})

test('mergeListItems conserva todos los precios de un mismo producto y pone primero el más barato', () => {
  const base = { modelo: 'iPhone 17 Pro Max', capacidad: '256GB', estado: 'nuevo', disponible: true }
  const merged = mergeListItems([
    { ...base, color: 'Azul | Naranja', precio: 4550000 },
    { ...base, color: 'Silver', precio: 4600000 },
    { ...base, color: 'Verde', precio: null, disponible: false },
    { ...base, capacidad: '512GB', color: 'Azul', precio: 5900000 },
  ])
  assert.equal(merged.length, 2)
  assert.equal(merged[0].precio, 4550000)
  assert.equal(merged[0].color, 'Azul, Naranja')
  assert.deepEqual(merged[0].variantes.map((v) => [v.color, v.precio]), [['Azul, Naranja', 4550000], ['Silver', 4600000]])
  assert.deepEqual(merged[1].variantes, [])
  // El orden de la lista no importa: gana el más barato.
  assert.equal(mergeListItems([{ ...base, precio: 5 }, { ...base, precio: 3 }, { ...base, precio: 9 }])[0].precio, 3)
  // Mismo precio en renglones aparte: una opción con los dos colores.
  const same = mergeListItems([{ ...base, color: 'Azul', precio: 7 }, { ...base, color: 'Negro', precio: 7 }])
  assert.equal(same[0].color, 'Azul, Negro')
  assert.deepEqual(same[0].variantes, [])
  // Todo agotado: queda agotado.
  assert.equal(mergeListItems([{ ...base, precio: null, disponible: false }])[0].disponible, false)
})

test('expandVariants y hasColor: una opción por precio, y busca el color pedido', () => {
  const row = {
    _id: 1, cost: 10, color: 'Azul', confirmation: { cost: 10, at: new Date() },
    variants: [{ cost: 10, color: 'Azul' }, { cost: 12, color: 'Silver' }],
  }
  const [a, b] = expandVariants(row)
  assert.deepEqual([a.cost, b.cost, b.color], [10, 12, 'Silver'])
  assert.ok(a.confirmation)
  assert.equal(b.confirmation, undefined)
  assert.deepEqual(expandVariants({ cost: 5 }), [{ cost: 5 }])
  assert.ok(hasColor('Azul, Silver', 'plateado'))
  assert.ok(hasColor('Violeta', 'morado'))
  assert.ok(!hasColor('Azul', 'Silver'))
  assert.ok(!hasColor('Azul', ''))
})
