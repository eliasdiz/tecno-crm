// Convierte un Excel (.xlsx) o un CSV en texto plano para que la IA lo lea
// como una lista más. Sin dependencias: un .xlsx es un ZIP con XML adentro.
// No soporta el formato viejo .xls (binario); ese queda como "no soportado".

import { inflateRawSync } from 'node:zlib'

const MAX_CHARS = 60000
const MAX_ROWS_PER_SHEET = 2000

export const SPREADSHEET_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'text/tab-separated-values',
])

/** ¿El archivo es una hoja de cálculo que sabemos leer? (por tipo o nombre). */
export function isSpreadsheet(mimeType = '', filename = '') {
  return SPREADSHEET_TYPES.has(mimeType) || /\.(xlsx|csv|tsv|txt)$/i.test(filename)
}

// ── ZIP ──────────────────────────────────────────────────────────────

function unzip(buffer) {
  // Fin del directorio central: firma 0x06054b50 en los últimos 64 KB.
  let eocd = -1
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('El archivo no es un Excel válido')
  const count = buffer.readUInt16LE(eocd + 10)
  let p = buffer.readUInt32LE(eocd + 16)
  const files = new Map()
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) break
    const method = buffer.readUInt16LE(p + 10)
    const size = buffer.readUInt32LE(p + 20)
    const nameLen = buffer.readUInt16LE(p + 28)
    const extraLen = buffer.readUInt16LE(p + 30)
    const commentLen = buffer.readUInt16LE(p + 32)
    const local = buffer.readUInt32LE(p + 42)
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen)
    files.set(name, { method, size, local })
    p += 46 + nameLen + extraLen + commentLen
  }
  return (name) => {
    const f = files.get(name)
    if (!f) return null
    const start = f.local + 30 + buffer.readUInt16LE(f.local + 26) + buffer.readUInt16LE(f.local + 28)
    const raw = buffer.subarray(start, start + f.size)
    if (f.method === 0) return raw.toString('utf8')
    if (f.method === 8) return inflateRawSync(raw).toString('utf8')
    throw new Error('Compresión de Excel no soportada')
  }
}

// ── XML mínimo ───────────────────────────────────────────────────────

const decode = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')

// Texto de un <si> o <is>: puede venir partido en varios <t> (formato enriquecido).
const textOf = (xml) => decode([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''))

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]

function colIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

function sheetRows(xml, shared) {
  const rows = []
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = []
    for (const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const head = cell[1]
      const body = cell[2] ?? ''
      const type = attr(head, 't')
      const ref = attr(head, 'r')
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      let value = ''
      if (type === 's') value = shared[Number(v)] ?? ''
      else if (type === 'inlineStr') value = textOf(body)
      else if (v != null) value = decode(v)
      const i = ref ? colIndex(ref) : cells.length
      cells[i] = String(value).replace(/\s+/g, ' ').trim()
    }
    const line = Array.from(cells, (c) => c ?? '').join(' | ').replace(/(\s\|\s)+$/, '')
    if (line.replace(/[|\s]/g, '')) rows.push(line)
    if (rows.length >= MAX_ROWS_PER_SHEET) break
  }
  return rows
}

function xlsxToText(buffer) {
  const read = unzip(buffer)
  const shared = [...(read('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
  const workbook = read('xl/workbook.xml') ?? ''
  const rels = read('xl/_rels/workbook.xml.rels') ?? ''
  const targets = new Map(
    [...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]),
  )
  const sheets = [...workbook.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m) => {
    const target = targets.get(attr(m[1], 'r:id')) ?? ''
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    return { name: decode(attr(m[1], 'name') ?? ''), path }
  })
  const parts = []
  for (const sheet of sheets) {
    const xml = read(sheet.path)
    if (!xml) continue
    const rows = sheetRows(xml, shared)
    if (rows.length) parts.push(`## Hoja: ${sheet.name}\n${rows.join('\n')}`)
  }
  return parts.join('\n\n')
}

/**
 * Texto de una hoja de cálculo. `data` en base64 (como lo da WhatsApp).
 * Devuelve '' si no tiene contenido; lanza error si el archivo está dañado.
 */
export function spreadsheetToText({ data, mimeType = '', filename = '' }) {
  const buffer = Buffer.from(data, 'base64')
  const isZip = buffer.length > 4 && buffer.readUInt32LE(0) === 0x04034b50
  const text = isZip ? xlsxToText(buffer) : buffer.toString('utf8').replace(/^﻿/, '')
  if (!isZip && !/^text\//.test(mimeType) && !/\.(csv|tsv|txt)$/i.test(filename)) return ''
  return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n(…lista recortada)` : text
}
