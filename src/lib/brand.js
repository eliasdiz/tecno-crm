// Funciones de marca de una tienda sin base de datos: se usan también en el
// navegador (landing y chat).

export function whatsappLink(store, text) {
  const b = store.business
  const message = text ?? `Hola ${b.name}, quiero información sobre sus productos.`
  return b.whatsapp ? `https://wa.me/${b.whatsapp}?text=${encodeURIComponent(message)}` : '#contacto'
}

/** Catálogo publicado, como texto para el prompt del Agente A. */
export function catalogForPrompt(store) {
  const fmt = (n) => `$${Number(n).toLocaleString('es-CO')}`
  if (!store.catalog?.length) return '(esta tienda no tiene precios publicados: todo precio sale de "cotizar")'
  return store.catalog
    .map(
      (p) =>
        `· ${p.name} (nuevo): efectivo/transferencia ${fmt(p.efectivo)} · tarjeta/en línea/cuotas ${p.desde ? 'desde ' : ''}${fmt(p.precio)}`,
    )
    .join('\n')
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// amount > 0 aclara hacia blanco, < 0 oscurece hacia negro.
function shade([r, g, b], amount) {
  const f = (c) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)))
  return `#${[f(r), f(g), f(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

const luminanceOf = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255

/**
 * Color de marca de la tienda (landing.theme.primary, ej. "#3ccf91") → las
 * variables CSS que usan la landing, el chat y el panel. Sin color, el tema
 * por defecto.
 *
 * surface: fondo sobre el que va el color. La landing y el chat son oscuros
 * ('dark'): un color muy oscuro (ej. negro o azul noche) no se vería, así que
 * se aclara hasta un gris/tono claro. El panel y el login son claros ('light').
 */
export function themeVars(theme, surface = 'dark') {
  let rgb = hexToRgb(theme?.primary)
  if (!rgb) return {}
  if (surface === 'dark' && luminanceOf(rgb) < 0.3) rgb = hexToRgb(shade(rgb, 0.82))
  const [r, g, b] = rgb
  const luminance = luminanceOf(rgb)
  return {
    '--brand': shade(rgb, 0),
    '--brand-strong': shade(rgb, -0.12),
    '--brand-light': shade(rgb, 0.45),
    '--brand-ink': luminance > 0.6 ? shade(rgb, -0.85) : '#ffffff',
    '--brand-glow': `rgba(${r}, ${g}, ${b}, 0.18)`,
    '--brand-tint': `rgba(${r}, ${g}, ${b}, 0.09)`,
    // Para texto sobre blanco: los colores claros se oscurecen hasta leerse.
    '--brand-text': luminance > 0.45 ? shade(rgb, -0.5) : shade(rgb, 0),
  }
}
