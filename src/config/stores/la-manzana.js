// Semilla de la primera tienda: La Tienda de la Manzana (Andrés).
// `npm run seed` la crea en la colección `stores` si no existe; desde ahí se
// edita en /admin. Este archivo NO se lee en tiempo de ejecución.
// Datos tomados de latiendadelamanzana.tech (2026-12-03).

export const LA_MANZANA = {
  _id: 'la-manzana',
  name: 'La Tienda de la Manzana',
  domains: ['latiendadelamanzana.tech', 'www.latiendadelamanzana.tech'],

  business: {
  name: 'La Tienda de la Manzana',
  shortName: 'La Manzana',
  tagline: 'Celulares en Medellín',
  city: 'Medellín',
  address: 'Palace Junín, Local 102A',
  addressFull: 'Pasaje Comercial Palace Junín, Local 102A',
  addressDetail: 'Carrera 50 #52-126, Centro, Medellín, Antioquia',
  mapsUrl: 'https://maps.google.com/?cid=14307487047421295360',
  reviewsUrl: 'https://maps.google.com/?cid=14307487047421295360',
  // WhatsApp con indicativo, sin + (para wa.me) y como se muestra.
  whatsapp: '573135135072',
  whatsappDisplay: '+57 313 5135072',
  instagram: 'https://www.instagram.com/latiendadelamanzana/',
  facebook: 'https://www.facebook.com/profile.php?id=61596429537937',
  nit: '1017263168-1',
  timezone: 'America/Bogota',
  hoursText: 'Lunes a sábado, 9:00 a. m. a 6:00 p. m. Domingos cerrado.',
  deliveryFee: 35000,
  // Horario de la tienda (0 = domingo). null = cerrado.
  hours: {
    0: null,
    1: ['09:00', '18:00'],
    2: ['09:00', '18:00'],
    3: ['09:00', '18:00'],
    4: ['09:00', '18:00'],
    5: ['09:00', '18:00'],
    6: ['09:00', '18:00'],
  },
  },

  // Catálogo publicado en la landing (equipos nuevos con precio fijo). La
  // landing y el Agente A leen esta misma lista: el bot nunca contradice la página.
  //   precio   = en línea / tarjeta / cuotas ("Desde" si desde=true)
  //   efectivo = efectivo o transferencia
  catalog: [
  { name: 'iPhone 18 Pro Max', img: '/images/iphone-18-pro-max.webp', precio: 6175900, efectivo: 5190000, desde: true },
  { name: 'iPhone 18 Pro', img: '/images/iphone-18-pro.webp', precio: 5818900, efectivo: 4890000, desde: true },
  { name: 'iPhone Duo', img: '/images/iphone-duo.webp', precio: 10697900, efectivo: 8990000, desde: true },
  { name: 'iPhone 17 Pro Max', img: '/images/iphone-17-pro-max.webp', precio: 5223900, efectivo: 4390000, desde: true },
  { name: 'iPhone 17 Pro', img: '/images/iphone-17-pro.webp', precio: 5223900, efectivo: 4390000, desde: true },
  { name: 'iPhone Air', img: '/images/iphone-air.webp', precio: 5104900, efectivo: 4290000 },
  { name: 'iPhone 17', img: '/images/iphone-17.webp', precio: 4033900, efectivo: 3390000, desde: true },
  { name: 'iPhone 16', img: '/images/iphone-16.webp', precio: 3557900, efectivo: 2990000, desde: true },
  { name: 'iPhone 15', img: '/images/iphone-15.webp', precio: 3200900, efectivo: 2690000 },
  { name: 'Samsung Galaxy S26 Ultra', img: '/images/galaxy-s26-ultra.webp', precio: 4390900, efectivo: 3690000, desde: true },
  { name: 'Samsung Galaxy S25 Ultra', img: '/images/galaxy-s25-ultra.webp', precio: 4152900, efectivo: 3490000, desde: true },
  ],

  categories: [
  { title: 'Celulares nuevos', text: 'iPhone 18 Pro, iPhone 17 y Galaxy Ultra, sellados o activados', img: '/images/iphone-18-pro-max.webp', prompt: 'Busco un celular nuevo', size: 'lg' },
  { title: 'Usados revisados', text: 'Revisados por técnico, con el estado real', img: '/images/cat-usados.webp', prompt: 'Busco un celular usado en buen estado' },
  { title: 'Ecosistema Apple', text: 'Apple Watch, iPad, MacBook y AirTag', img: '/images/cat-apple.webp', prompt: 'Quiero cotizar un producto Apple (Watch, iPad, MacBook o AirTag)' },
  { title: 'Accesorios', text: 'AirPods, cables, fundas y vidrios', img: '/images/cat-accesorios.webp', prompt: 'Necesito accesorios para mi celular' },
  { title: 'Audio', text: 'Bose, JBL y Alexa', img: '/images/cat-audio.webp', prompt: 'Busco audífonos o parlantes' },
  { title: 'Gafas Meta', text: 'Ray-Ban Meta y Oakley Meta', img: '/images/cat-gafas-meta.webp', prompt: 'Quiero cotizar unas gafas Ray-Ban Meta u Oakley Meta' },
  { title: 'Creadores', text: 'DJI Mic, Osmo y Hollyland', img: '/images/cat-creadores.webp', prompt: 'Busco equipos para crear contenido (DJI Mic, Osmo, Hollyland)' },
  { title: 'Cargadores', text: 'Apple, Belkin y Ugreen', img: '/images/cat-cargadores.webp', prompt: 'Necesito un cargador' },
  { title: 'Samsung Galaxy', text: 'S26 Ultra y S25 Ultra con S Pen', img: '/images/cat-samsung.webp', prompt: 'Quiero un Samsung Galaxy Ultra' },
  { title: 'Para tu mundo Gamer', text: 'Celulares Infinix hechos para jugar', img: '/images/cat-gamer.webp', prompt: 'Busco un celular Infinix para jugar' },
  { title: 'Xiaomi y POCO', text: 'Te cotizamos el modelo que buscas', img: '/images/cat-xiaomi.webp', prompt: 'Busco un Xiaomi o POCO' },
  { title: 'Reparación', text: 'Pantalla, batería, puerto de carga y cámara', icon: 'wrench', prompt: 'Necesito reparar mi celular' },
  // Va de último y ancho para que la cuadrícula cierre sin huecos.
  { title: 'Vende tu celular', text: 'Parte de pago o te lo compramos en casa', icon: 'recycle', prompt: 'Quiero vender mi celular', size: 'wide' },
  ],

  landing: {
    logo: '/brand/logo-96.png',
    favicon: '/brand/favicon-96.png',
    appleIcon: '/brand/apple-touch-icon.png',
    metaDescription:
      'Tienda de celulares en el Centro de Medellín: iPhone 18 Pro, iPhone 17 y Samsung S26 Ultra nuevos y usados. Domicilio el mismo día, garantía y factura.',
    promo: {
      title: 'iPhone 18 Pro o Pro Max a cuotas',
      detail: 'con Banco de Bogotá',
      tail: ': hasta 72 meses sin cuota inicial',
      fine: ', sujeto a aprobación',
      whatsappText: 'Hola La Tienda de la Manzana, quiero cotizar el iPhone 18 Pro / Pro Max a cuotas con Banco de Bogotá, hasta 72 meses sin cuota inicial.',
    },
    eyebrow: 'Palace Junín, Local 102A, Centro de Medellín',
    heroTitle: ['Tu próximo ', 'celular', ' en Medellín, al mejor precio'],
    heroLead:
      'iPhone y Samsung nuevos y usados, accesorios originales. Domicilio el mismo día en el Valle de Aburrá y te recibimos tu usado.',
    heroImage: '/images/iphone-18-pro-max-vinotinto.webp',
    heroQuestion: '¿A cómo el iPhone 18 Pro Max? 👀',
    heroChips: ['Domicilio hoy', 'Abono y saldo al recibir'],
    trust: ['Domicilio hoy', 'Garantía y factura', 'Recibimos tu usado', 'Efectivo, transferencia y cuotas'],
    brands: ['iPhone 18 Pro', 'Galaxy S26 Ultra', 'iPad', 'Ray-Ban Meta', 'AirPods Pro 3', 'Apple Watch', 'DJI Mic', 'JBL', 'iPhone Air', 'Bose', 'MacBook', 'POCO'],
    why: [
      { icon: 'shield', title: 'Garantía', text: 'Todos los productos con garantía y factura.' },
      { icon: 'store', title: 'Local en el Palace Junín', text: 'Ven, pruébalo y llévatelo el mismo día.' },
      { icon: 'truck', title: 'Entrega rápida', text: 'Domicilio el mismo día en el Valle de Aburrá y envíos a todo el país.' },
      { icon: 'recycle', title: 'Recibimos tu usado', text: 'Como parte de pago, o te lo compramos en tu casa.' },
    ],
    faq: [
      [
        '¿Dónde queda La Tienda de la Manzana en Medellín?',
        'Estamos en el Pasaje Comercial Palace Junín, Local 102A (Carrera 50 #52-126, Centro, Medellín, Antioquia). Puedes venir a ver el equipo, probarlo y llevártelo el mismo día.',
      ],
      [
        '¿Hacen domicilios de celulares en Medellín?',
        'Sí. Hacemos domicilio normalmente el mismo día, por $35.000, en Medellín, Envigado, Itagüí, Sabaneta, La Estrella, Bello y el resto del Valle de Aburrá. También enviamos al resto de Colombia.',
      ],
      [
        '¿Puedo pagar contraentrega?',
        'En el Valle de Aburrá puedes pagar contraentrega según el producto: abonas el 50 % y pagas el resto al recibir. Te confirmamos por WhatsApp qué productos aplican. Los equipos desde $5.000.000 se compran en el local o pagando el 100 % antes del envío, para evitar fraudes y robos.',
      ],
      [
        '¿Venden iPhone a cuotas o a crédito?',
        'Sí, a través de una entidad financiera. No otorgamos créditos: la financiación la estudia y la aprueba la entidad que elijas (Banco de Bogotá, Addi, Sistecrédito, Nequi, Bancolombia, entre otras). El iPhone 18 Pro y Pro Max se puede financiar hasta 72 meses sin cuota inicial, sujeto a aprobación.',
      ],
      [
        '¿Cómo pago por transferencia?',
        'Te enviamos los datos de la cuenta con el código de tu pedido. Haces la transferencia (Bancolombia o llave Bre-B desde cualquier banco), nos mandas el comprobante por el chat y el encargado te confirma el pago.',
      ],
      [
        '¿Cuánto me dan por mi usado?',
        'Cualquier valor que te demos por chat es una estimación. El precio final lo define nuestro técnico al revisar el equipo: batería, pantalla, funcionamiento, originalidad de las piezas y procedencia. La revisión no tiene costo y no te obliga a vender.',
      ],
    ],
    chatSuggestions: ['¿A cómo está el iPhone 17?', 'Quiero vender mi celular', '¿Tienen Galaxy S26 Ultra?'],
  },

  // Políticas comerciales que el Agente A debe respetar (van tal cual al prompt).
  agent: {
    policies: [
      '- Domicilio en el Valle de Aburrá normalmente el mismo día por $35.000; envíos al resto de Colombia.',
      '- Contraentrega en el Valle de Aburrá según el producto: abona el 50 % y paga el resto al recibir. Equipos desde $5.000.000 solo en el local o pagando el 100 % antes del envío.',
      '- Cuotas: a través de entidades financieras (Banco de Bogotá, Addi, Sistecrédito, Nequi, Bancolombia…). La tienda no da crédito; la entidad estudia y aprueba. iPhone 18 Pro y Pro Max hasta 72 meses sin cuota inicial, sujeto a aprobación.',
      '- El valor de un usado que te quieran vender es solo una estimación: el precio final lo define el técnico al revisarlo, sin costo y sin compromiso.',
    ].join('\n'),
  },
}
