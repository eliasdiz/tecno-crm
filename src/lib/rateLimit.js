// Limitador en memoria por llave (ventana deslizante). Suficiente para un
// solo proceso; con varias instancias conviene moverlo a Redis o Mongo.
const WINDOW_MS = 60_000
const MAX_REQUESTS = 12

const cache = globalThis
cache.chatHits ||= new Map()

export function isRateLimited(key) {
  const now = Date.now()
  const hits = (cache.chatHits.get(key) ?? []).filter((t) => now - t < WINDOW_MS)
  if (hits.length >= MAX_REQUESTS) {
    cache.chatHits.set(key, hits)
    return true
  }
  hits.push(now)
  cache.chatHits.set(key, hits)
  return false
}
