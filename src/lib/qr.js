import QRCode from 'qrcode-terminal/vendor/QRCode/index.js'
import QRErrorCorrectLevel from 'qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js'

// QR como trazo SVG, con el codificador que ya trae qrcode-terminal (lo usan
// los workers para la consola): no hace falta otra dependencia.

/** Devuelve { size, path }: un cuadro de 1×1 por cada módulo negro, con 4 de margen. */
export function qrPath(text) {
  const qr = new QRCode(-1, QRErrorCorrectLevel.L)
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()
  const margin = 4
  let path = ''
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`
    }
  }
  return { size: count + margin * 2, path }
}
