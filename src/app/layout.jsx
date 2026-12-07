import './globals.css'
import { headers } from 'next/headers'
import { Manrope, Sora } from 'next/font/google'
import { getStoreByDomain } from '@/lib/stores.js'
import { storeMetadata } from '@/components/landing/StoreLanding.jsx'

const body = Manrope({ subsets: ['latin'], variable: '--font-body', display: 'swap' })
const display = Sora({ subsets: ['latin'], variable: '--font-display', weight: ['500', '600', '700', '800'], display: 'swap' })

// Por defecto, sin marca. Cada página de tienda (/<tienda>, panel) pone la
// suya; si la tienda tiene dominio propio, la raíz de ese dominio también.
export async function generateMetadata() {
  const store = await getStoreByDomain(headers().get('host')).catch(() => null)
  return store ? storeMetadata(store) : { title: 'Entrar', robots: { index: false } }
}

export const viewport = {
  themeColor: '#0b120f',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }) {
  return (
    <html lang="es" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  )
}
