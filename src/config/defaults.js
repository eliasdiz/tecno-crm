// Valores por defecto de una tienda nueva. Lo que el dueño puede cambiar
// (mensaje de pago, margen, umbral…) se guarda en `settings` (_id = storeId)
// y se edita en /panel/config; estos valores aplican mientras no lo cambie.

export const DEFAULT_SETTINGS = {
  // Mensaje que el Agente A manda tal cual cuando el cliente quiere pagar en
  // línea. {codigo}, {valor} y {producto} se reemplazan por los del pedido.
  paymentMessage: [
    '💳 *Datos para el pago*',
    '',
    'Pedido: *{codigo}*',
    'Producto: {producto}',
    'Valor: *{valor}*',
    '',
    '🏦 Bancolombia — Cuenta de ahorros N.º 000-000000-00 (pendiente)',
    'A nombre de: (pendiente) · C.C./NIT (pendiente)',
    '🔑 Llave Bre-B: (pendiente)',
    '',
    'Por favor escribe *{codigo}* en la descripción de la transferencia y',
    'envíanos la foto del comprobante por este chat. El encargado lo verifica',
    'y te confirma enseguida. ✅',
  ].join('\n'),

  // Precio al cliente = max(costo × (1 + margenPct/100), costo + margenMinimo),
  // redondeado hacia arriba a miles.
  margenPct: 12,
  margenMinimo: 60000,

  // Puntaje de intención (0–100) desde el cual se avisa al encargado.
  umbralIntencion: 70,

  // Un precio de una lista de proveedor se le da al cliente si tiene menos de
  // estas horas. 48 cubre el domingo (cerrado) sin dejar al bot sin precios.
  precioVigenteHoras: 48,

  // Confirmación con el proveedor: si el precio más barato tiene dudas (sin
  // estado, usado sin batería o promo muy barata), se le pregunta por WhatsApp
  // desde el número del lector antes de dárselo al cliente.
  consultarProveedores: true,
  consultaEsperaMin: 20, // minutos esperando respuesta antes de dar otra opción
  consultaTopeDia: 20, // máximo de preguntas por día (toda la tienda)
  consultaHoraInicio: 8, // solo se envían de 8:00…
  consultaHoraFin: 20, // …a 19:59 (hora de Bogotá)
}

export const DEFAULT_WHATSAPP = {
  // Modo prueba: el bot SOLO responde a allowedNumbers y al encargado.
  testMode: true,
  allowedNumbers: [],
  // A quién avisar (lead caliente, comprobante, sin precio…). Con indicativo.
  managerPhone: '',
  // Minutos que el bot se calla en un chat desde el último mensaje a mano del encargado.
  takeoverMinutes: 30,
}

const ALWAYS_OPEN_DAY = ['09:00', '18:00']

/** Datos mínimos de una tienda nueva; el super admin completa el resto en /admin. */
export function newStoreTemplate({ id, name, city = 'Medellín' }) {
  return {
    _id: id,
    name,
    active: true,
    domains: [],
    business: {
      name,
      shortName: name,
      tagline: `Celulares en ${city}`,
      city,
      address: '',
      addressFull: '',
      addressDetail: '',
      mapsUrl: '',
      reviewsUrl: '',
      whatsapp: '',
      whatsappDisplay: '',
      instagram: '',
      facebook: '',
      nit: '',
      timezone: 'America/Bogota',
      hoursText: 'Lunes a sábado, 9:00 a. m. a 6:00 p. m.',
      deliveryFee: 0,
      hours: { 0: null, 1: ALWAYS_OPEN_DAY, 2: ALWAYS_OPEN_DAY, 3: ALWAYS_OPEN_DAY, 4: ALWAYS_OPEN_DAY, 5: ALWAYS_OPEN_DAY, 6: ALWAYS_OPEN_DAY },
    },
    catalog: [],
    categories: [],
    landing: {
      promo: null,
      eyebrow: city,
      heroTitle: ['Tu próximo ', 'celular', ` en ${city}, al mejor precio`],
      heroLead: 'Celulares nuevos y usados y accesorios. Escríbenos y te confirmamos precio y disponibilidad al instante.',
      heroImage: '',
      heroQuestion: '¿Qué precio tiene el iPhone? 👀',
      heroChips: [],
      trust: ['Garantía', 'Recibimos tu usado', 'Efectivo y transferencia'],
      brands: [],
      why: [
        { icon: 'shield', title: 'Garantía', text: 'Todos los productos con garantía.' },
        { icon: 'recycle', title: 'Recibimos tu usado', text: 'Como parte de pago.' },
      ],
      faq: [],
      chatSuggestions: ['¿A cómo está el iPhone 17?', 'Quiero vender mi celular'],
    },
    agent: { policies: '' },
    whatsapp: { ...DEFAULT_WHATSAPP },
    createdAt: new Date(),
  }
}
