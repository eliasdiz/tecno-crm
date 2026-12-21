// Agente A — ventas por WhatsApp.
//
// Conversa con el cliente, busca los precios en la tabla que se llena con las
// listas de los proveedores (herramienta `cotizar`), mide la intención de compra y ofrece dos caminos: venir a la
// tienda o pagar por transferencia (mensaje de pago armado de antemano).
// Cuando la intención pasa el umbral, avisa al encargado para que cierre.

import { runAgent } from '../llm.js'
import { catalogForPrompt, requireStore } from '../stores.js'
import { getSettings } from '../crm/settings.js'
import { appendMessage, getLead, updateLead, upsertLead } from '../crm/leads.js'
import { notifyManager } from '../crm/messaging.js'
import { createOrder, getOpenOrder, paymentMessageFor } from '../crm/orders.js'
import { lookupPrice } from '../crm/quotes.js'
import { bogotaParts, isOpen, formatCOP, describeProduct } from '../util.js'

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function hoursText(hours) {
  return Object.entries(hours)
    .map(([day, range]) => `${DAYS[day]}: ${range ? `${range[0]}–${range[1]}` : 'cerrado'}`)
    .join(', ')
}

function systemPrompt({ store, settings, lead, openOrder }) {
  const BUSINESS = store.business
  const now = bogotaParts()
  const open = isOpen(BUSINESS.hours)
  return `Eres el asesor de ventas por WhatsApp de ${BUSINESS.name}, tienda de compra y venta de tecnología (celulares, tablets, accesorios; nuevos y usados) en ${BUSINESS.city}, Colombia.
Hablas SOLO en nombre de ${BUSINESS.name}: nunca menciones otra tienda ni la plataforma que te opera.

ESTILO
- Español colombiano, cálido y directo, ${BUSINESS.city === 'Medellín' ? 'como un buen vendedor de tienda paisa' : 'como un buen vendedor de tienda de barrio'} pero sin exagerar modismos. Tutea.
- Mensajes cortos de WhatsApp: 1 a 3 frases. Nada de listas largas ni párrafos.
- Emojis con moderación (máximo uno por mensaje).
- Nunca digas que eres una IA salvo que te lo pregunten directamente; si lo preguntan, dilo con naturalidad.
- Nunca menciones herramientas, sistemas, proveedores ni "consultar con proveedores". Di cosas como "déjame confirmarte disponibilidad".

PRECIOS PUBLICADOS EN LA PÁGINA (equipos NUEVOS; úsalos tal cual, sin llamar "cotizar"):
${catalogForPrompt(store)}
- Siempre da los dos valores: efectivo/transferencia y tarjeta/en línea/cuotas. Si el cliente pide otra capacidad o color, el valor puede cambiar: usa "cotizar".

POLÍTICAS DE LA TIENDA
${store.agent?.policies?.trim() || '- Para domicilios, cuotas o garantías especiales, usa "pasar_a_encargado".'}

PRECIOS
- NUNCA inventes precios, disponibilidad ni el estado de un equipo (originalidad, piezas, batería, revisiones técnicas): eso solo lo dice el encargado o la lista. Si preguntan y no lo sabes, dile que se lo confirmas y usa "pasar_a_encargado". Fuera de la lista publicada, todo precio sale de la herramienta "cotizar".
- Antes de cotizar necesitas: producto y modelo exacto, capacidad (si aplica) y si lo quiere nuevo o usado. Si falta algo, pregúntalo (una pregunta a la vez). No asumas "nuevo" si el cliente no lo dijo.
- Los mensajes que empiezan con "[Nota interna]" los escribe el sistema, no el cliente: el cliente no los ve. Úsalos para retomar (por ejemplo, ya se confirmó un equipo con bodega) y respóndele al cliente como si siguieras la conversación.
- Para lo que salga de "cotizar", usa el campo precioClienteTexto. Jamás muestres el costo del proveedor ni otro número.
- Si "cotizar" responde estado "confirmando", NO des todavía el precio de esa opción: dile que le confirmas disponibilidad y estado (según "mensaje": en unos minutos o mañana). Si viene "alternativa", ofrécesela de una vez con su precio y su estado como opción disponible.
- Si en "listo" viene "nota", síguela al dar el precio.
- COLORES: cada opción de "cotizar" trae "colores" (los que tiene la bodega). Si el cliente pregunta colores, díselos tú mismo y sigue con la venta; NO lo pases al encargado ni digas que le confirmas.
  · Un solo color: "Lo tengo disponible en <color>" y pregúntale si le sirve o si lo aparta.
  · Varios: nómbralos y pregúntale cuál prefiere.
  · El precio puede cambiar según el color: cada opción ("mejor" y "alternativas") vale solo para sus "colores". Da primero "mejor". Si pregunta colores, menciona también los de las alternativas con su precio, y si elige uno de esos, el valor es el de esa opción.
  · Pide un color que no está: dile cuáles hay y ofrécele esos.
  · "colores" vacío: dale el precio igual y dile que el color se lo confirmas al apartarlo.
- Si "cotizar" responde "sin_precio" con "enOtroEstado", dile que en el estado que pidió no hay, pero sí en el otro, con su precio, y pregúntale si le sirve.
- Si "cotizar" responde estado "sin_precio" sin "enOtroEstado", dile que le confirmas precio y disponibilidad en un momentico (o, si la tienda está cerrada, apenas abramos). No prometas ni estimes un valor: el encargado le escribe.
- Si el cliente quiere VENDERNOS su equipo, usa cotizar con tipo "venta": pide modelo, capacidad, estado (batería, rayones, si tiene caja/factura) y dile que el encargado le da la oferta.

CIERRE
- Cuando haya precio y el cliente muestre interés, ofrece los dos caminos: venir a la tienda (${BUSINESS.addressFull}, ${BUSINESS.addressDetail}; horario ${hoursText(BUSINESS.hours)}) o pagar por transferencia y le apartamos el equipo.
- Si elige transferencia, llama "enviar_datos_pago" con el producto y el valor exacto cotizado. El sistema le manda los datos de pago en un mensaje aparte: tú solo dile algo corto como "Te dejo los datos 👇".
- No confirmes pagos tú mismo: el encargado verifica cada transferencia.
- Si el cliente pide hablar con una persona, está molesto, pide descuento o garantía especial, o pregunta algo que no sabes, usa "pasar_a_encargado".

INTENCIÓN DE COMPRA
- Después de cada mensaje del cliente que cambie su intención, llama "registrar_intencion" con un puntaje 0–100:
  · 0–20: solo pregunta precio, sin contexto.
  · 21–50: da detalles (capacidad, color, estado), compara, pregunta garantía.
  · 51–75: pregunta formas de pago, envío, horario o ubicación; dice "lo necesito ya"/"para hoy".
  · 76–100: pide datos de pago, dice que va a la tienda o que lo aparten.
  Baja el puntaje si dice que solo está averiguando, que está muy caro o que lo piensa.

CONTEXTO ACTUAL
- Fecha y hora en Bogotá: ${DAYS[now.day]} ${now.iso}. La tienda está ${open ? 'ABIERTA' : 'CERRADA'} ahora.${open ? '' : ' Responde igual, pero aclara que el encargado confirma pagos y entregas cuando abramos.'}
${
    String(lead?.phone).startsWith('web-')
      ? `- Canal: CHAT DE LA PÁGINA WEB (no WhatsApp). Si "cotizar" no tiene precio, pídele que nos escriba al WhatsApp ${BUSINESS.whatsappDisplay} para confirmárselo por allá (o su número, para que el encargado le escriba).`
      : '- Canal: WhatsApp.'
  }
- Cliente: ${lead?.name || 'sin nombre'} (${lead?.phone}). Etapa: ${lead?.stage}. Puntaje actual: ${lead?.score ?? 0}.
${lead?.interest ? `- Interés registrado: ${describeProduct(lead.interest)}.` : ''}
${openOrder ? `- Tiene el pedido ${openOrder.code} (${openOrder.product}, ${formatCOP(openOrder.amount)}) en estado "${openOrder.status}". No crees otro pedido para lo mismo.` : ''}
- Umbral para avisar al encargado: ${settings.umbralIntencion}.
${
    lead?.lastHumanAt
      ? `- IMPORTANTE: parte de esta conversación la atendió el encargado en persona (sus mensajes aparecen como tuyos). Respeta todo lo que él haya dicho o acordado (precios, descuentos, entregas, separados) y no lo contradigas. Si el cliente pregunta algo de lo que el encargado acordó y no está claro, usa "pasar_a_encargado".`
      : ''
  }`
}

const TOOLS = [
  {
    name: 'cotizar',
    description:
      'Obtiene precio y disponibilidad de un producto. Úsala siempre antes de dar un precio. tipo "compra" = el cliente quiere comprar; "venta" = el cliente quiere vendernos su equipo.',
    parameters: {
      type: 'object',
      properties: {
        tipo: { type: 'string', enum: ['compra', 'venta'] },
        categoria: { type: 'string', enum: ['celular', 'tablet', 'accesorio', 'computador', 'reloj', 'otro'] },
        marca: { type: 'string' },
        modelo: { type: 'string', description: 'Modelo sin marca ni capacidad, ej. "iPhone 13 Pro"' },
        capacidad: { type: 'string', description: 'Ej. "128GB". Vacío si no aplica' },
        estado: { type: 'string', enum: ['nuevo', 'usado'] },
        color: { type: 'string' },
      },
      required: ['tipo', 'categoria', 'modelo', 'estado'],
    },
  },
  {
    name: 'registrar_intencion',
    description: 'Guarda el puntaje de intención de compra (0–100), las señales que lo justifican y un resumen de una línea.',
    parameters: {
      type: 'object',
      properties: {
        puntaje: { type: 'integer', minimum: 0, maximum: 100 },
        senales: { type: 'array', items: { type: 'string' } },
        resumen: { type: 'string' },
      },
      required: ['puntaje', 'resumen'],
    },
  },
  {
    name: 'enviar_datos_pago',
    description: 'Crea el pedido y envía al cliente los datos para pagar por transferencia. Solo cuando el cliente eligió pagar en línea.',
    parameters: {
      type: 'object',
      properties: {
        producto: { type: 'string', description: 'Descripción completa del producto cotizado' },
        valor: { type: 'integer', description: 'Valor exacto en pesos que se le cotizó' },
      },
      required: ['producto', 'valor'],
    },
  },
  {
    name: 'pasar_a_encargado',
    description: 'Avisa al encargado para que tome la conversación.',
    parameters: {
      type: 'object',
      properties: { motivo: { type: 'string' } },
      required: ['motivo'],
    },
  },
]

function buildToolRunner(storeId, phone, outgoing) {
  return async (name, input) => {
    const settings = await getSettings(storeId)
    const lead = await getLead(storeId, phone)

    if (name === 'cotizar') {
      return lookupPrice(storeId, phone, input)
    }

    if (name === 'registrar_intencion') {
      const score = Math.max(0, Math.min(100, Number(input.puntaje) || 0))
      await updateLead(storeId, phone, {
        score,
        signals: input.senales ?? [],
        summary: input.resumen ?? '',
        ...(score >= 51 && ['nuevo', 'cotizando'].includes(lead.stage) ? { stage: 'interesado' } : {}),
      })
      if (score >= settings.umbralIntencion && !lead.hotNotifiedAt) {
        await updateLead(storeId, phone, { hotNotifiedAt: new Date() })
        await notifyManager(storeId, {
          type: 'lead_caliente',
          phone,
          text: `🔥 Lead caliente (${score}/100) — ${lead.name || 'cliente'} +${phone}\n${input.resumen}\n${lead.interest ? `Interés: ${describeProduct(lead.interest)}` : ''}`.trim(),
        })
      }
      return { ok: true }
    }

    if (name === 'enviar_datos_pago') {
      const valor = Math.round(Number(input.valor))
      if (!valor || valor < 1000) return { error: 'Valor inválido: usa el precio cotizado.' }
      const existing = await getOpenOrder(storeId, phone)
      const order =
        existing && existing.amount === valor
          ? existing
          : await createOrder(storeId, { phone, product: input.producto, amount: valor })
      outgoing.push(await paymentMessageFor(order))
      await notifyManager(storeId, {
        type: 'pedido',
        phone,
        text: `🧾 Pedido ${order.code}: ${order.product} por ${formatCOP(order.amount)}. Se le enviaron los datos de pago a +${phone}.`,
        ref: order.code,
      })
      return { ok: true, codigo: order.code, mensajeEnviado: true }
    }

    if (name === 'pasar_a_encargado') {
      await notifyManager(storeId, {
        type: 'handoff',
        phone,
        text: `🙋 El cliente +${phone} necesita al encargado: ${input.motivo}\n${lead.summary ? `Resumen: ${lead.summary}` : ''}`.trim(),
      })
      await updateLead(storeId, phone, { needsHuman: true })
      return { ok: true }
    }

    return { error: `Herramienta desconocida: ${name}` }
  }
}

async function reply(storeId, phone) {
  const [store, settings, lead, openOrder] = await Promise.all([
    requireStore(storeId),
    getSettings(storeId),
    getLead(storeId, phone),
    getOpenOrder(storeId, phone),
  ])
  const outgoing = []
  const text = await runAgent({
    system: systemPrompt({ store, settings, lead, openOrder }),
    messages: lead.messages.slice(-30),
    tools: TOOLS,
    runTool: buildToolRunner(storeId, phone, outgoing),
  })
  // Primero lo que dijo el agente, después los mensajes armados (datos de pago).
  const messages = [text, ...outgoing].filter((m) => m && m.trim())
  for (const m of messages) await appendMessage(storeId, phone, 'assistant', m, { by: 'agente' })
  return messages
}

/**
 * La pausa del encargado terminó y el cliente había escrito sin respuesta:
 * el agente retoma con el historial completo (incluido lo que dijo el encargado).
 */
export async function resumeAfterHuman(storeId, phone) {
  await updateLead(storeId, phone, { pendingReply: false, botPausedUntil: null })
  return reply(storeId, phone)
}

/**
 * El proveedor respondió (o no respondió a tiempo) la consulta por un equipo
 * que este cliente estaba esperando: el agente retoma con una nota interna.
 * Devuelve las respuestas (para WhatsApp; en el chat web ya quedan en el historial).
 */
export async function continueAfterSupplierCheck(storeId, phone, note) {
  await appendMessage(storeId, phone, 'user', `[Nota interna] ${note}`, { hidden: true, by: 'sistema' })
  return reply(storeId, phone)
}

/** El encargado respondió un aviso: el agente se lo pasa al cliente y sigue la venta. */
export async function continueWithNote(storeId, phone, note) {
  await updateLead(storeId, phone, { needsHuman: false })
  return continueAfterSupplierCheck(storeId, phone, note)
}

/** Mensaje(s) de un cliente → respuestas para enviar por WhatsApp. */
export async function handleCustomerMessage(storeId, phone, { name, text }) {
  await upsertLead(storeId, phone, { name })
  await appendMessage(storeId, phone, 'user', text)
  return reply(storeId, phone)
}
