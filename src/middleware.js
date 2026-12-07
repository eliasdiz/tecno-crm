import { NextResponse } from 'next/server'
import { LAST_STORE_COOKIE, SESSION_COOKIE, loginPathFor, verifySession } from './lib/auth.js'

// Público: la raíz, las tiendas (/<tienda> y /<tienda>/login), sus imágenes, el
// chat web y el login. Todo lo demás exige sesión.
// Aquí solo se revisa que el token sea válido (y el rol para /admin); los
// permisos finos y que el usuario siga activo se revisan en el servidor
// (src/lib/session.js) en cada página y acción.
const PUBLIC = new Set(['/', '/login', '/api/login', '/api/chat', '/robots.txt'])
// Primer segmento de las rutas privadas de la app (todo lo demás puede ser una tienda).
const PRIVATE_ROOTS = new Set(['admin', 'panel', 'api'])

// Imágenes públicas de cada tienda: /api/tiendas/<tienda>/logo y /img/<id>
const STORE_LOGO = /^\/api\/tiendas\/[^/]+\/(logo|img\/[a-f0-9]+)$/

function isStorePublicPath(pathname) {
  const [, first, second, ...rest] = pathname.split('/')
  if (!first || PRIVATE_ROOTS.has(first) || rest.length) return false
  return second === undefined || second === '' || second === 'login'
}

export async function middleware(request) {
  const { pathname } = request.nextUrl
  if (PUBLIC.has(pathname) || isStorePublicPath(pathname) || STORE_LOGO.test(pathname) || pathname.startsWith('/brand/') || pathname.startsWith('/images/')) {
    return NextResponse.next()
  }

  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value)
  if (!session) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    return NextResponse.redirect(new URL(loginPathFor(request.cookies.get(LAST_STORE_COOKIE)?.value), request.url))
  }
  if (pathname.startsWith('/admin') && session.role !== 'superadmin') {
    return NextResponse.redirect(new URL('/panel', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
