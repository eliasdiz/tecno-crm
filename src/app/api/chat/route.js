import { handleCustomerMessage } from '@/lib/agents/salesAgent.js'
import { getLead } from '@/lib/crm/leads.js'
import { isRateLimited } from '@/lib/rateLimit.js'
import { getPublicStore, getStoreByDomain } from '@/lib/stores.js'

// Chat de la landing. Usa el mismo Agente A que WhatsApp. La tienda viene en
// la llamada (midominio.com/<tienda>) o del dominio propio de la tienda; el
// visitante se identifica con "web-<sessionId>" (guardado en su navegador).
//   POST { sessionId, text } → responde y devuelve la conversación
//   GET  ?session=<id>       → conversación actual (el widget la consulta cada
//                              pocos segundos para mostrar lo que el encargado
//                              escriba desde el panel)

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SESSION_RE = /^[a-z0-9-]{16,64}$/i

function clientIp(request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local'
}

function visible(lead) {
  return (lead?.messages ?? [])
    .filter((m) => !m.hidden)
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }))
}

async function resolveStore(request, storeId) {
  if (storeId) return getPublicStore(String(storeId))
  return getStoreByDomain(request.headers.get('host'))
}

export async function GET(request) {
  const session = new URL(request.url).searchParams.get('session') ?? ''
  const store = await resolveStore(request, new URL(request.url).searchParams.get('store'))
  if (!store || !SESSION_RE.test(session)) return Response.json({ messages: [] })
  const lead = await getLead(store._id, `web-${session}`)
  return Response.json({ messages: visible(lead) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request) {
  if (isRateLimited(`chat:${clientIp(request)}`)) {
    return Response.json({ error: 'Vas muy rápido 😅 Espera un momento y vuelve a escribir.' }, { status: 429 })
  }
  const body = await request.json().catch(() => null)
  const store = await resolveStore(request, body?.storeId)
  if (!store) return Response.json({ error: 'No encontrado' }, { status: 404 })
  const sessionId = String(body?.sessionId ?? '')
  const text = String(body?.text ?? '').trim().slice(0, 1500)
  if (!SESSION_RE.test(sessionId) || !text) {
    return Response.json({ error: 'Mensaje inválido' }, { status: 400 })
  }

  const id = `web-${sessionId}`
  try {
    await handleCustomerMessage(store._id, id, { name: '', text })
  } catch (error) {
    console.error('[api/chat]', error)
    return Response.json(
      { error: 'Tuvimos un problema para responder. Intenta de nuevo o escríbenos por WhatsApp.' },
      { status: 500 },
    )
  }
  return Response.json({ messages: visible(await getLead(store._id, id)) })
}
