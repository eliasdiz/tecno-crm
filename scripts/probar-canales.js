// Prueba de lectura de canales de WhatsApp. SOLO LEE y NO GUARDA NADA.
// Se vincula por QR con una sesión aparte (.wwebjs_auth/session-prueba-canales),
// así no toca las sesiones de ninguna tienda.
//
//   npm run probar:canales                       lista los canales que sigues
//   npm run probar:canales -- --canal "mayorista" lee los últimos mensajes de ese canal
//   npm run probar:canales -- --canal "mayorista" --ia   además le pasa la última lista a la IA
//
// Para borrar la sesión al terminar: Remove-Item -Recurse -Force .wwebjs_auth/session-prueba-canales

import pkg from 'whatsapp-web.js'
import qrcode from 'qrcode-terminal'
import { mediaForList } from '../worker/media.js'

const { Client, LocalAuth } = pkg
const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : null
}
const FILTER = arg('--canal')?.toLowerCase()
const WITH_AI = process.argv.includes('--ia')
const LIMIT = Number(arg('--mensajes') || 10)

const client = new Client({
  authStrategy: new LocalAuth({ clientId: 'prueba-canales' }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  },
})

client.on('qr', (qr) => {
  console.log('\n📱 Escanea con tu WhatsApp: Dispositivos vinculados → Vincular un dispositivo\n')
  qrcode.generate(qr, { small: true })
})
client.on('auth_failure', (m) => console.log('❌ Falló la autenticación:', m))

client.on('ready', async () => {
  try {
    console.log('✅ Conectado. Esperando que cargue el historial…')
    await new Promise((r) => setTimeout(r, 8000))
    const channels = await client.getChannels()
    console.log(`\n📢 Canales que sigues: ${channels.length}`)
    for (const c of channels) console.log(`   - ${c.name}  (${c.id._serialized})`)
    if (!FILTER) {
      console.log('\nPara leer uno: npm run probar:canales -- --canal "parte del nombre"')
      return
    }

    const channel = channels.find((c) => c.name?.toLowerCase().includes(FILTER))
    if (!channel) return console.log(`\n❌ No sigues ningún canal que contenga "${FILTER}".`)

    console.log(`\n📖 Últimos ${LIMIT} mensajes de "${channel.name}":`)
    const messages = await channel.fetchMessages({ limit: LIMIT })
    let lastList = null
    for (const m of messages) {
      const when = new Date(m.timestamp * 1000).toLocaleString('es-CO')
      const text = (m.type === 'chat' ? m.body : m._data?.caption ?? '') || ''
      console.log(`\n— ${when} · tipo: ${m.type}${m.hasMedia ? ' · con adjunto' : ''}`)
      if (text) console.log(`  "${text.slice(0, 200).replace(/\n/g, ' ⏎ ')}${text.length > 200 ? '…' : ''}"`)
      let media = null
      if (m.hasMedia) {
        media = await mediaForList(m)
        if (!media) console.log('  ⚠️  Adjunto: no se pudo descargar o el formato no se lee (audio, video, .xls viejo…)')
        else if (media.text) console.log(`  ✅ Excel/CSV leído: ${media.text.split('\n').length} renglones`)
        else console.log(`  ✅ Adjunto descargado: ${media.mimeType}, ${Math.round((media.data.length * 3) / 4 / 1024)} KB`)
      }
      if (/\d{3}/.test(text) || media) lastList = { text, media }
    }

    if (WITH_AI && lastList) {
      console.log('\n🤖 Pasando la última lista a la IA (no se guarda nada)…')
      const { parseList } = await import('../src/lib/crm/priceLists.js')
      const { text, media } = lastList
      const parsed = media?.text
        ? await parseList({ text: [text, media.text].filter(Boolean).join('\n\n') })
        : await parseList({ text, image: media })
      const items = parsed?.items ?? []
      console.log(`   ${items.length} precio(s) encontrados. Primeros 10:`)
      for (const it of items.slice(0, 10)) {
        const precio = it.precio == null ? 'agotado' : `$${Number(it.precio).toLocaleString('es-CO')}`
        console.log(`   - ${[it.marca, it.modelo, it.capacidad, it.estado].filter(Boolean).join(' ')}: ${precio}`)
      }
    } else if (WITH_AI) {
      console.log('\nℹ️  No encontré una lista con precios en esos mensajes para pasarle a la IA.')
    }
  } catch (error) {
    console.error('❌ Error:', error)
  } finally {
    await client.destroy().catch(() => {})
    process.exit(0)
  }
})

client.initialize()
