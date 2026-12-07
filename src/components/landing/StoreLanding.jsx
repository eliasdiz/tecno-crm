import { Landing } from './Landing.jsx'
import { ChatWidget } from '@/components/chat/ChatWidget.jsx'

// Solo lo público de la tienda viaja al navegador.
export function publicStore(store) {
  return JSON.parse(
    JSON.stringify({ _id: store._id, business: store.business, catalog: store.catalog, categories: store.categories, landing: store.landing }),
  )
}

export function storeMetadata(store) {
  const { business: b, landing: l } = store
  return {
    title: `${b.tagline || b.city} | ${b.name}`,
    description: l?.metaDescription || `${b.name}: celulares nuevos y usados en ${b.city}.`,
    icons: l?.favicon ? { icon: l.favicon, apple: l.appleIcon || l.favicon } : undefined,
  }
}

export function StoreLanding({ store }) {
  const pub = publicStore(store)
  return (
    <>
      <Landing store={pub} />
      <ChatWidget store={pub} />
    </>
  )
}
