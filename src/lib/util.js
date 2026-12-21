// Utilidades puras (sin base de datos): se prueban con `npm test`.

export function onlyDigits(value) {
  return String(value ?? '').replace(/\D/g, '')
}

// Teléfonos colombianos: 3001234567 → 573001234567.
export function normalizePhone(value) {
  // Visitantes del chat web: no tienen teléfono, se identifican con "web-<id>".
  if (isWebId(value)) return String(value)
  const digits = onlyDigits(value)
  if (digits.length === 10 && digits.startsWith('3')) return `57${digits}`
  return digits
}

export function isWebId(value) {
  return /^web-[a-z0-9-]{8,64}$/i.test(String(value ?? ''))
}

export function parsePhoneList(value) {
  return String(value ?? '')
    .split(',')
    .map(normalizePhone)
    .filter(Boolean)
}

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// "128 GB", "128gb", "128" → "128gb"; "1 TB" → "1tb".
export function normalizeCapacity(value) {
  const text = normalizeText(value).replace(/\s+/g, '')
  if (!text) return ''
  const match = text.match(/^(\d+)(gb|tb|g|t)?$/)
  if (!match) return text
  const unit = match[2]?.startsWith('t') ? 'tb' : 'gb'
  return `${match[1]}${unit}`
}

export function normalizeCondition(value) {
  const text = normalizeText(value)
  if (!text) return ''
  if (/(usad|segunda|seminuev|reacondicion|refurb|exhibic)/.test(text)) return 'usado'
  if (/(nuev|sellad|caja)/.test(text)) return 'nuevo'
  return text
}

// Clave única de un producto para comparar precios entre proveedores.
// La marca no entra: "iPhone 13" ya la implica y los proveedores la omiten.
export function productKey({ modelo, capacidad, estado }) {
  return [normalizeText(modelo), normalizeCapacity(capacidad), normalizeCondition(estado)]
    .filter(Boolean)
    .join('|')
}

// ¿El ítem de un proveedor sirve para lo que pidió el cliente?
// Palabras que pueden sobrar en el nombre de un modelo sin cambiar de equipo
// ("Apple iPhone 15" = "iPhone 15", "Galaxy A55 5G" = "A55"). Todo lo demás
// cuenta: "iPhone 17 Air" NO es "iPhone 17" y "iPhone 15" NO es "15 Pro Max".
const MODEL_NOISE = new Set([
  'apple', 'samsung', 'galaxy', 'xiaomi', 'motorola', 'moto', 'google', 'huawei', 'honor', 'oppo', 'realme',
  '5g', '4g', 'lte',
])

export function sameModel(wantedModel, offeredModel) {
  const a = normalizeText(wantedModel).split(' ').filter(Boolean)
  const b = normalizeText(offeredModel).split(' ').filter(Boolean)
  if (!a.length || !b.length) return false
  const setA = new Set(a)
  const setB = new Set(b)
  const extra = [...a.filter((t) => !setB.has(t)), ...b.filter((t) => !setA.has(t))]
  // Tamaño de reloj (40mm/44mm): si los dos lo dicen, tiene que ser el mismo.
  const sizeA = a.find((t) => /^\d+mm$/.test(t))
  const sizeB = b.find((t) => /^\d+mm$/.test(t))
  if (sizeA && sizeB && sizeA !== sizeB) return false
  // "14 Pro Max" = "iPhone 14 Pro Max": el cliente (o el agente) omite "iPhone"
  // cuando el modelo empieza por el número. Solo si al otro lado no hay otro
  // nombre (iPad 10 ≠ 10).
  const bareNumber = (tokens) => /^\d+$/.test(tokens[0])
  const iphoneOptional = (t) => t === 'iphone' && (bareNumber(a) || bareNumber(b))
  return extra.every((t) => MODEL_NOISE.has(t) || /^\d+mm$/.test(t) || iphoneOptional(t))
}

export function productMatches(wanted, offered) {
  if (!sameModel(wanted.modelo, offered.modelo)) return false
  const capA = normalizeCapacity(wanted.capacidad)
  const capB = normalizeCapacity(offered.capacidad)
  if (capA && capB && capA !== capB) return false
  const estA = normalizeCondition(wanted.estado)
  const estB = normalizeCondition(offered.estado)
  if (estA && estB && estA !== estB) return false
  return true
}

// "Morado, Negro y Blanco" → ['Morado', 'Negro', 'Blanco']. Vacío si la lista no lo dice.
export function listColors(value) {
  return String(value || '')
    .split(/\s*(?:,|\/|;|\||\n|\by\b|\be\b)\s*/i)
    .map((c) => c.trim())
    .filter((c) => c && !/^(todos?( los colores)?|varios|surtidos?)$/i.test(c))
}

const COLOR_GROUPS = [
  ['silver', 'plata', 'plateado', 'plateada'],
  ['negro', 'negra', 'black'],
  ['blanco', 'blanca', 'white'],
  ['azul', 'blue'],
  ['naranja', 'orange'],
  ['morado', 'morada', 'violeta', 'purpura', 'purple', 'lila'],
  ['rosa', 'rosado', 'rosada', 'pink'],
  ['rojo', 'roja', 'red'],
  ['verde', 'green'],
  ['dorado', 'dorada', 'oro', 'gold'],
  ['gris', 'gray', 'grey'],
  ['amarillo', 'amarilla', 'yellow'],
]
const colorTokens = (value) =>
  normalizeText(value)
    .split(' ')
    .filter(Boolean)
    .map((t) => COLOR_GROUPS.find((g) => g.includes(t))?.[0] ?? t)

/** ¿La opción (`offered` = texto de colores) viene en el color que pidió el cliente? */
export function hasColor(offered, wanted) {
  const want = colorTokens(wanted)
  return want.length > 0 && listColors(offered).some((c) => {
    const have = colorTokens(c)
    return want.every((t) => have.includes(t))
  })
}

/**
 * Junta los renglones de UNA lista que son el mismo producto (modelo +
 * capacidad + estado) con precios distintos, por ejemplo según el color. Queda
 * un ítem por producto con el precio más barato y, en `variantes`, todas las
 * opciones de la más barata a la más cara. Sin esto, la última pisaba a las demás.
 */
export function mergeListItems(items) {
  const groups = new Map()
  for (const item of items ?? []) {
    if (!item?.modelo || String(item.modelo).trim().length < 2) continue
    const key = productKey(item)
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return [...groups.values()].map((group) => {
    const priced = group.filter((i) => i.disponible !== false && i.precio != null && Number(i.precio) > 0)
    if (!priced.length) return group[group.length - 1]
    // Mismo precio y mismos detalles: es una sola opción con más colores.
    const options = new Map()
    for (const item of priced) {
      const cost = Math.round(Number(item.precio))
      const id = `${cost}|${normalizeText(item.descripcion)}|${normalizeText(item.tiempoEntrega)}`
      const colors = listColors(item.color)
      const same = options.get(id)
      if (!same) options.set(id, { item: { ...item, precio: cost }, colors })
      // Un renglón sin color vale para cualquiera: no se limita a los del otro.
      else same.colors = same.colors.length && colors.length ? [...new Set([...same.colors, ...colors])] : []
    }
    const variants = [...options.values()]
      .map(({ item, colors }) => ({ ...item, color: colors.join(', ') }))
      .sort((a, b) => a.precio - b.precio)
    return { ...variants[0], variantes: variants.length > 1 ? variants : [] }
  })
}

/** Una fila de `prices` → una opción por variante (o ella misma si no tiene). */
export function expandVariants(price) {
  if (!price.variants?.length) return [price]
  return price.variants.map((v) => ({
    ...price,
    ...v,
    // Lo que confirmó el proveedor vale solo para la opción por la que se le preguntó.
    confirmation: price.confirmation?.cost === v.cost ? price.confirmation : undefined,
  }))
}

export function describeProduct(p) {
  return [p.marca, p.modelo, p.capacidad, p.color, p.estado].filter(Boolean).join(' ')
}

export function salePrice(cost, { margenPct, margenMinimo }) {
  const withPct = cost * (1 + Number(margenPct || 0) / 100)
  const withMin = cost + Number(margenMinimo || 0)
  return Math.ceil(Math.max(withPct, withMin) / 1000) * 1000
}

export function formatCOP(value) {
  if (value == null || Number.isNaN(Number(value))) return '—'
  return `$${Math.round(Number(value)).toLocaleString('es-CO')}`
}

export function fillTemplate(template, values) {
  return String(template).replace(/\{(\w+)\}/g, (all, key) => (key in values ? String(values[key]) : all))
}

// Hora local de Bogotá (Colombia no tiene horario de verano: UTC−5 fijo).
export function bogotaParts(date = new Date()) {
  const local = new Date(date.getTime() - 5 * 3600 * 1000)
  return {
    day: local.getUTCDay(),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
    iso: local.toISOString().slice(0, 16).replace('T', ' '),
  }
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function isOpen(hours, date = new Date()) {
  const { day, minutes } = bogotaParts(date)
  const range = hours[day]
  if (!range) return false
  return minutes >= toMinutes(range[0]) && minutes < toMinutes(range[1])
}

// Próxima apertura (Date) a partir de `date`; si está abierto, devuelve `date`.
export function nextOpening(hours, date = new Date()) {
  if (isOpen(hours, date)) return date
  for (let offset = 0; offset < 8; offset++) {
    const probe = new Date(date.getTime() + offset * 86400000)
    const { day, minutes } = bogotaParts(probe)
    const range = hours[day]
    if (!range) continue
    const open = toMinutes(range[0])
    if (offset === 0 && minutes >= open) continue
    const diffMin = open - minutes
    return new Date(probe.getTime() + diffMin * 60000)
  }
  return date
}

// ── Listas de precios de proveedores ────────────────────────────────

// ¿Vale la pena pasarle este mensaje a la IA? Un saludo o un "ok" no;
// una foto o un texto con cifras sí.
export function looksLikePriceList({ text = '', hasImage = false }) {
  if (hasImage) return true
  const digits = String(text).match(/\d/g)?.length ?? 0
  return digits >= 3
}

// Huella de un mensaje para reconocer la misma lista reenviada.
export function contentFingerprint(text) {
  const normalized = normalizeText(text)
  let hash = 0x811c9dc5
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${normalized.length}-${hash.toString(16)}`
}

/**
 * De los mensajes de un chat de proveedor, los que hay que leer: del
 * proveedor (no tuyos), posteriores a `after`, sin repetir ids ya leídos,
 * del más viejo al más nuevo (así el precio más reciente queda de último).
 */
export function selectNewMessages(messages, { after, seenIds = new Set() }) {
  const since = after ? new Date(after).getTime() : 0
  return messages
    .filter((m) => !m.fromMe && m.id && !seenIds.has(m.id))
    .filter((m) => new Date(m.at).getTime() > since)
    .filter((m) => looksLikePriceList({ text: m.text, hasImage: m.hasImage }))
    .sort((a, b) => new Date(a.at) - new Date(b.at))
}

/**
 * Tabla de precios: una fila por producto (modelo + capacidad + estado) y una
 * columna por proveedor. `fresh` = el precio está dentro de la vigencia.
 * Filas ordenadas por modelo; `best` = el costo vigente más barato.
 */
export function buildPriceMatrix(prices, { maxAgeHours, now = new Date() } = {}) {
  const limit = maxAgeHours ? now.getTime() - maxAgeHours * 3600000 : 0
  const suppliers = new Map()
  const rows = new Map()
  for (const p of prices) {
    const supplierId = String(p.supplierId)
    if (!suppliers.has(supplierId)) suppliers.set(supplierId, { id: supplierId, name: p.supplierName })
    let row = rows.get(p.key)
    if (!row) {
      row = { key: p.key, marca: p.marca, modelo: p.modelo, capacidad: p.capacidad, estado: p.estado, cells: {}, best: null }
      rows.set(p.key, row)
    }
    const fresh = new Date(p.updatedAt).getTime() >= limit
    const cell = {
      id: String(p._id),
      cost: p.cost,
      available: Boolean(p.available && p.cost != null),
      fresh,
      updatedAt: p.updatedAt,
      descripcion: p.descripcion,
      variants: (p.variants ?? []).map((v) => ({ cost: v.cost, color: v.color, descripcion: v.descripcion })),
    }
    row.cells[supplierId] = cell
    if (cell.available && fresh && (row.best == null || cell.cost < row.best.cost)) row.best = { supplierId, cost: cell.cost }
  }
  return {
    suppliers: [...suppliers.values()].sort((a, b) => a.name.localeCompare(b.name)),
    rows: [...rows.values()].sort(
      (a, b) =>
        a.modelo.localeCompare(b.modelo, 'es', { numeric: true }) ||
        a.capacidad.localeCompare(b.capacidad, 'es', { numeric: true }) ||
        a.estado.localeCompare(b.estado),
    ),
  }
}
