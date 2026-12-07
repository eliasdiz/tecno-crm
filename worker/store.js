// Tienda que atiende un worker: `--store <id>` o STORE_ID. Cada tienda corre
// sus propios workers, con su propia sesión de WhatsApp.
// La configuración (modo prueba, números permitidos, encargado) se relee de
// la base cada minuto: lo que cambies en /admin aplica sin reiniciar.

import { getStore } from '../src/lib/stores.js'

export function storeIdFromArgs() {
  const i = process.argv.indexOf('--store')
  const id = (i > -1 ? process.argv[i + 1] : null) || process.env.STORE_ID
  if (!id) {
    console.error('Falta la tienda: npm run whatsapp -- --store <id>  (o STORE_ID en .env.local)')
    process.exit(1)
  }
  return id
}

export async function watchStore(storeId, { everyMs = 60000 } = {}) {
  const state = { store: await getStore(storeId) }
  if (!state.store) {
    console.error(`No existe la tienda "${storeId}". Créala en /admin o con npm run seed.`)
    process.exit(1)
  }
  setInterval(async () => {
    try {
      const fresh = await getStore(storeId)
      if (fresh) state.store = fresh
    } catch (error) {
      console.error('[store]', error.message)
    }
  }, everyMs).unref()
  return state
}
