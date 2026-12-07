// Contenido de la página de una tienda (negocio, catálogo, categorías, textos,
// preguntas y reglas del agente) tal como lo edita el dueño en el panel
// (/panel/pagina). Puro: lo usan el formulario, la acción del servidor y los
// tests. cleanStoreContent es la única puerta de entrada: recorta textos,
// valida enlaces e imágenes y descarta lo que no conoce.

export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

// Íconos disponibles (las claves deben existir en Landing.jsx).
export const WHY_ICON_OPTIONS = [
  ['shield', 'Escudo (garantía)'],
  ['store', 'Tienda'],
  ['truck', 'Camión (envíos)'],
  ['recycle', 'Reciclar (usados)'],
  ['card', 'Tarjeta (pagos)'],
  ['star', 'Estrella'],
  ['zap', 'Rayo (rapidez)'],
]
export const CATEGORY_ICON_OPTIONS = [
  ['smartphone', 'Celular'],
  ['wrench', 'Herramienta (reparación)'],
  ['recycle', 'Reciclar (usados)'],
  ['store', 'Tienda'],
  ['truck', 'Camión'],
]
export const CATEGORY_SIZES = [
  ['', 'Normal'],
  ['lg', 'Grande'],
  ['wide', 'Ancha'],
]

const LIMITS = { catalog: 80, categories: 30, why: 8, faq: 30, list: 20, trust: 4 }

class ContentError extends Error {}

const str = (v, max = 300) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
const text = (v, max = 2000) =>
  String(v ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max)
const int = (v) => {
  const n = Math.round(Number(String(v ?? '').replace(/[^\d.-]/g, '')))
  return Number.isFinite(n) && n > 0 ? n : 0
}
const list = (v, max = LIMITS.list, len = 120) =>
  (Array.isArray(v) ? v : [])
    .map((x) => str(x, len))
    .filter(Boolean)
    .slice(0, max)

/** Enlace externo: solo http(s); sin «https://» se le agrega. '' si viene vacío. */
function link(v, label) {
  let s = str(v, 500)
  if (!s) return ''
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s.replace(/^\/+/, '')}`
  if (!/^https?:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(s)) throw new ContentError(`${label}: el enlace no es válido`)
  return s
}

/** Imagen: subida a la tienda (/api/tiendas/…), del sitio (/images/…) o https. */
function image(v, label) {
  const s = str(v, 500)
  if (!s) return ''
  if (/^\/(?!\/)[\w\-./?=&%]+$/.test(s) || /^https:\/\/[^\s]+$/i.test(s)) return s
  throw new ContentError(`${label}: imagen no válida`)
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

function cleanHours(hours) {
  const out = {}
  for (let d = 0; d < 7; d++) {
    const h = hours?.[d] ?? hours?.[String(d)]
    if (!Array.isArray(h) || !TIME.test(h[0]) || !TIME.test(h[1])) {
      out[d] = null
      continue
    }
    if (h[0] >= h[1]) throw new ContentError(`${DAY_NAMES[d]}: la hora de cierre debe ser después de la de apertura`)
    out[d] = [h[0], h[1]]
  }
  return out
}

function fmtTime(t) {
  const [h, m] = t.split(':').map(Number)
  const suffix = h < 12 ? 'a. m.' : 'p. m.'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`
}

/** "Lunes a sábado, 9:00 a. m. a 6:00 p. m. Domingos cerrado." a partir del horario. */
export function formatHoursText(hours) {
  const order = [1, 2, 3, 4, 5, 6, 0]
  const groups = []
  for (const d of order) {
    const h = hours?.[d] ?? null
    const key = h ? `${h[0]}-${h[1]}` : 'closed'
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.days.push(d)
    else groups.push({ key, h, days: [d] })
  }
  const name = (d) => DAY_NAMES[d].toLowerCase()
  const span = (days) =>
    days.length === 1 ? name(days[0]) : days.length === 2 ? `${name(days[0])} y ${name(days[1])}` : `${name(days[0])} a ${name(days[days.length - 1])}`
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
  const plural = (days) => (days.length === 1 ? name(days[0]).replace(/([^s])$/, '$1s') : span(days))
  // Las horas ya terminan en «m.», así que esas frases no llevan otro punto.
  const open = groups.filter((g) => g.h).map((g) => `${cap(span(g.days))}, ${fmtTime(g.h[0])} a ${fmtTime(g.h[1])}`)
  const closed = groups.filter((g) => !g.h).map((g) => `${cap(plural(g.days))} cerrado.`)
  return [...open, ...closed].join(' ') || 'Horario por confirmar.'
}

/** WhatsApp con indicativo (wa.me) a partir de lo que escriba el dueño. */
export function normalizeWhatsapp(v) {
  const d = String(v ?? '').replace(/\D/g, '')
  if (!d) return ''
  if (d.length === 10 && d.startsWith('3')) return `57${d}` // celular colombiano sin indicativo
  if (d.length < 10 || d.length > 15) throw new ContentError('WhatsApp: número no válido')
  return d
}

export function displayWhatsapp(d) {
  if (!d) return ''
  if (d.startsWith('57') && d.length === 12) return `+57 ${d.slice(2, 5)} ${d.slice(5)}`
  return `+${d}`
}

/** Une los pedazos de la promo guardada en un solo texto para el formulario. */
export function promoText(promo) {
  if (!promo) return ''
  return `${promo.detail ? ` ${promo.detail}` : ''}${promo.tail ?? ''}${promo.fine ?? ''}`.trim()
}

/**
 * Valida y limpia el contenido que manda el formulario. Lanza un Error con un
 * mensaje para el dueño si algo no sirve.
 */
export function cleanStoreContent(input) {
  try {
    return cleanOrThrow(input ?? {})
  } catch (error) {
    if (error instanceof ContentError) throw new Error(error.message)
    throw error
  }
}

function cleanOrThrow(input) {
  const b = input.business ?? {}
  const name = str(b.name, 80)
  if (!name) throw new ContentError('El nombre de la tienda es obligatorio')
  const city = str(b.city, 60)
  if (!city) throw new ContentError('La ciudad es obligatoria')
  const hours = cleanHours(b.hours)
  const whatsapp = normalizeWhatsapp(b.whatsapp)

  const business = {
    name,
    shortName: str(b.shortName, 40) || name,
    tagline: str(b.tagline, 80) || `Celulares en ${city}`,
    city,
    address: str(b.address, 120),
    addressFull: str(b.addressFull, 160),
    addressDetail: str(b.addressDetail, 160),
    mapsUrl: link(b.mapsUrl, 'Google Maps'),
    reviewsUrl: link(b.reviewsUrl, 'Reseñas') || link(b.mapsUrl, 'Google Maps'),
    whatsapp,
    whatsappDisplay: displayWhatsapp(whatsapp),
    instagram: link(b.instagram, 'Instagram'),
    facebook: link(b.facebook, 'Facebook'),
    nit: str(b.nit, 30),
    timezone: 'America/Bogota',
    hours,
    hoursText: formatHoursText(hours),
    deliveryFee: int(b.deliveryFee),
  }

  const catalog = (Array.isArray(input.catalog) ? input.catalog : [])
    .map((p, i) => {
      const item = {
        name: str(p?.name, 80),
        img: image(p?.img, `Catálogo, producto ${i + 1}`),
        precio: int(p?.precio),
        efectivo: int(p?.efectivo),
        desde: Boolean(p?.desde),
      }
      if (!item.name) return null
      if (!item.precio && !item.efectivo) throw new ContentError(`Catálogo: ${item.name} necesita al menos un precio`)
      // Si solo hay un precio, vale para los dos medios de pago.
      item.precio ||= item.efectivo
      item.efectivo ||= item.precio
      return item
    })
    .filter(Boolean)
    .slice(0, LIMITS.catalog)

  const categoryIcons = CATEGORY_ICON_OPTIONS.map(([k]) => k)
  const sizes = CATEGORY_SIZES.map(([k]) => k)
  const categories = (Array.isArray(input.categories) ? input.categories : [])
    .map((c, i) => {
      const title = str(c?.title, 60)
      if (!title) return null
      const cat = { title, text: str(c?.text, 140), prompt: str(c?.prompt, 160) || title }
      const img = image(c?.img, `Categoría ${i + 1}`)
      if (img) cat.img = img
      else cat.icon = categoryIcons.includes(c?.icon) ? c.icon : 'smartphone'
      if (sizes.includes(c?.size) && c.size) cat.size = c.size
      return cat
    })
    .filter(Boolean)
    .slice(0, LIMITS.categories)

  const l = input.landing ?? {}
  const whyIcons = WHY_ICON_OPTIONS.map(([k]) => k)
  const promoTitle = str(l.promo?.title, 100)
  const promoRest = str(l.promo?.text, 200)
  const heroTitle = Array.isArray(l.heroTitle) ? l.heroTitle : []

  const landing = {
    metaDescription: str(l.metaDescription, 200),
    promo: promoTitle
      ? {
          title: promoTitle,
          detail: '',
          tail: promoRest ? (/^[:;,.]/.test(promoRest) ? promoRest : ` ${promoRest}`) : '',
          fine: '',
          whatsappText: str(l.promo?.whatsappText, 300) || `Hola ${name}, quiero información sobre: ${promoTitle}`,
        }
      : null,
    eyebrow: str(l.eyebrow, 80),
    // [antes, resaltado, después]: los espacios de los bordes importan.
    heroTitle: [0, 1, 2].map((i) => String(heroTitle[i] ?? '').replace(/\s+/g, ' ').slice(0, 60)),
    heroLead: str(l.heroLead, 300),
    heroImage: image(l.heroImage, 'Imagen principal'),
    heroQuestion: str(l.heroQuestion, 80),
    heroChips: list(l.heroChips, 3, 40),
    trust: list(l.trust, LIMITS.trust, 40),
    brands: list(l.brands, 30, 40),
    why: (Array.isArray(l.why) ? l.why : [])
      .map((w) => ({ icon: whyIcons.includes(w?.icon) ? w.icon : 'shield', title: str(w?.title, 60), text: str(w?.text, 200) }))
      .filter((w) => w.title)
      .slice(0, LIMITS.why),
    faq: (Array.isArray(l.faq) ? l.faq : [])
      .map((f) => [str(f?.[0], 200), text(f?.[1], 1000)])
      .filter(([q, a]) => q && a)
      .slice(0, LIMITS.faq),
    chatSuggestions: list(l.chatSuggestions, 4, 60),
  }
  if (!landing.heroTitle.join('').trim()) landing.heroTitle = ['Tu próximo ', 'celular', ` en ${city}, al mejor precio`]

  const agent = { policies: text(input.agent?.policies, 4000) }

  return { business, catalog, categories, landing, agent }
}

/** URLs de imágenes subidas a la tienda que usa el contenido (para limpiar las que sobran). */
export function referencedImages(content) {
  const urls = [
    content.landing?.heroImage,
    ...(content.catalog ?? []).map((p) => p.img),
    ...(content.categories ?? []).map((c) => c.img),
  ]
  return urls.filter((u) => typeof u === 'string' && u.includes('/img/'))
}

/** El documento de la tienda → el estado del formulario (siempre con todos los campos). */
export function contentToForm(store) {
  const b = store.business ?? {}
  const l = store.landing ?? {}
  const hours = {}
  for (let d = 0; d < 7; d++) {
    const h = b.hours?.[d] ?? b.hours?.[String(d)]
    hours[d] = Array.isArray(h) ? [h[0], h[1]] : null
  }
  const s = (v) => (v == null ? '' : String(v))
  return {
    business: {
      name: s(b.name || store.name),
      shortName: s(b.shortName),
      tagline: s(b.tagline),
      city: s(b.city),
      address: s(b.address),
      addressFull: s(b.addressFull),
      addressDetail: s(b.addressDetail),
      mapsUrl: s(b.mapsUrl),
      reviewsUrl: b.reviewsUrl && b.reviewsUrl !== b.mapsUrl ? b.reviewsUrl : '',
      whatsapp: s(b.whatsappDisplay || b.whatsapp),
      instagram: s(b.instagram),
      facebook: s(b.facebook),
      nit: s(b.nit),
      deliveryFee: Number(b.deliveryFee) || 0,
      hours,
    },
    catalog: (store.catalog ?? []).map((p) => ({
      name: s(p.name),
      img: s(p.img),
      precio: Number(p.precio) || 0,
      efectivo: Number(p.efectivo) || 0,
      desde: Boolean(p.desde),
    })),
    categories: (store.categories ?? []).map((c) => ({
      title: s(c.title),
      text: s(c.text),
      img: s(c.img),
      icon: c.icon || 'smartphone',
      prompt: s(c.prompt),
      size: c.size || '',
    })),
    landing: {
      metaDescription: s(l.metaDescription),
      promo: { title: s(l.promo?.title), text: promoText(l.promo), whatsappText: s(l.promo?.whatsappText) },
      eyebrow: s(l.eyebrow),
      heroTitle: [0, 1, 2].map((i) => s(l.heroTitle?.[i])),
      heroLead: s(l.heroLead),
      heroImage: s(l.heroImage),
      heroQuestion: s(l.heroQuestion),
      heroChips: l.heroChips ?? [],
      trust: l.trust ?? [],
      brands: l.brands ?? [],
      why: (l.why ?? []).map((w) => ({ icon: w.icon || 'shield', title: s(w.title), text: s(w.text) })),
      faq: (l.faq ?? []).map((f) => [s(f[0]), s(f[1])]),
      chatSuggestions: l.chatSuggestions ?? [],
    },
    agent: { policies: s(store.agent?.policies) },
  }
}
