// Prueba rápida de la IA y de Mongo sin WhatsApp:
//   npm run llm:check
// 1) Lee una lista de precios de proveedor de ejemplo (lector de listas).
// 2) Conecta a Mongo.
import { extractJson, PROVIDER } from '../src/lib/llm.js'
import { getDb } from '../src/lib/db.js'

const SAMPLE = `Buenos días 🙌 LISTA HOY
iPhone 13 128 usado 85% bat — 1.650
iPhone 13 Pro 256 usado — 2.380
iPhone 15 128 nuevo sellado 3'450.000
Samsung A55 256 nuevo 1.290k
Airpods pro 2 originales 780 mil
iPhone 12 64 agotado`

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          modelo: { type: 'string' },
          capacidad: { type: 'string' },
          estado: { type: 'string' },
          precio: { type: ['number', 'null'] },
          disponible: { type: 'boolean' },
        },
        required: ['modelo', 'precio', 'disponible'],
      },
    },
  },
  required: ['items'],
}

console.log(`Proveedor de IA: ${PROVIDER}`)
const t = Date.now()
const parsed = await extractJson({
  instruction:
    'Extrae la lista de precios de un proveedor mayorista de Medellín. Precios en pesos colombianos como número entero completo ("1.650" en celulares = 1650000). Agotado → disponible=false, precio=null.',
  text: SAMPLE,
  schema: SCHEMA,
})
console.table(parsed?.items ?? [])
console.log(`IA OK en ${Date.now() - t} ms`)

const db = await getDb()
console.log(`Mongo OK: base "${db.databaseName}", colecciones: ${(await db.listCollections().toArray()).length}`)
process.exit(0)
