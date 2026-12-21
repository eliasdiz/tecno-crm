// Roles y permisos (puro: lo usan el middleware, el panel y los tests).
//
//   superadmin  tú: todas las tiendas, crear tiendas y dueños (/admin)
//   dueno       su tienda completa: costos, proveedores, su página, configuración, usuarios,
//               vincular los WhatsApp
//
// Cada sección tiene su permiso: si mañana hay más roles, se reparten aquí.
//   vendedor    atiende: conversaciones y pagos (ver), sin costos ni configuración

export const ROLES = {
  superadmin: 'Super admin',
  dueno: 'Dueño',
  vendedor: 'Vendedor',
}

// Roles que un dueño puede asignar dentro de su tienda.
export const STORE_ROLES = ['dueno', 'vendedor']

const PERMS = {
  dueno: ['inicio', 'conversaciones', 'pagos', 'pagos.confirmar', 'precios', 'proveedores', 'pagina', 'whatsapp', 'config', 'usuarios'],
  vendedor: ['inicio', 'conversaciones', 'pagos'],
}

export function can(user, perm) {
  if (!user?.role) return false
  if (user.role === 'superadmin') return true
  return (PERMS[user.role] ?? []).includes(perm)
}

// Menú del panel: [ruta, etiqueta, permiso]
export const PANEL_NAV = [
  ['/panel', 'Inicio', 'inicio'],
  ['/panel/conversaciones', 'Conversaciones', 'conversaciones'],
  ['/panel/pagos', 'Pagos', 'pagos'],
  ['/panel/precios', 'Precios', 'precios'],
  ['/panel/proveedores', 'Proveedores', 'proveedores'],
  ['/panel/pagina', 'Mi página', 'pagina'],
  ['/panel/whatsapp', 'WhatsApp', 'whatsapp'],
  ['/panel/usuarios', 'Usuarios', 'usuarios'],
  ['/panel/config', 'Configuración', 'config'],
]

/** Permiso que exige una ruta del panel (el más específico que coincida). */
export function permForPath(pathname) {
  const match = PANEL_NAV.filter(([href]) => href !== '/panel' && pathname.startsWith(href)).sort((a, b) => b[0].length - a[0].length)[0]
  return match ? match[2] : 'inicio'
}
