import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { isSpreadsheet, spreadsheetToText } from '../src/lib/spreadsheet.js'

// ZIP mínimo (sin CRC: el lector no lo revisa) para armar un .xlsx de prueba.
function zip(files) {
  const locals = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name)
    const data = deflateRawSync(Buffer.from(content))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt16LE(nameBuf.length, 26)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(8, 10)
    dir.writeUInt32LE(data.length, 20)
    dir.writeUInt16LE(nameBuf.length, 28)
    dir.writeUInt32LE(offset, 42)
    locals.push(local, nameBuf, data)
    central.push(dir, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const dirBuf = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(dirBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, dirBuf, end])
}

test('spreadsheetToText lee un .xlsx con textos compartidos, números y varias hojas', () => {
  const xlsx = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Nuevos" sheetId="1" r:id="rId1"/><sheet name="Usados &amp; más" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>iPhone 15</t></si><si><r><t>256</t></r><r><t xml:space="preserve">GB</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1"><v>4850000</v></c></row><row r="2"/></sheetData>',
    'xl/worksheets/sheet2.xml': '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>iPhone 12 &lt;64&gt;</t></is></c></row></sheetData>',
  })
  const text = spreadsheetToText({ data: xlsx.toString('base64'), mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  assert.equal(text, '## Hoja: Nuevos\niPhone 15 | 256GB |  | 4850000\n\n## Hoja: Usados & más\niPhone 12 <64>')
})

test('spreadsheetToText deja pasar CSV y rechaza binarios que no son Excel', () => {
  const csv = Buffer.from('﻿modelo,precio\niPhone 14,3100000').toString('base64')
  assert.equal(spreadsheetToText({ data: csv, mimeType: 'text/csv' }), 'modelo,precio\niPhone 14,3100000')
  assert.equal(spreadsheetToText({ data: csv, mimeType: 'application/octet-stream', filename: 'lista.CSV' }), 'modelo,precio\niPhone 14,3100000')
  assert.equal(spreadsheetToText({ data: csv, mimeType: 'application/msword' }), '')
  assert.throws(() => spreadsheetToText({ data: Buffer.from('PK\x03\x04basura').toString('base64') }))
})

test('isSpreadsheet reconoce por tipo o por nombre', () => {
  assert.ok(isSpreadsheet('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
  assert.ok(isSpreadsheet('application/octet-stream', 'Lista Precios.XLSX'))
  assert.ok(!isSpreadsheet('application/vnd.ms-excel', 'viejo.xls'))
  assert.ok(!isSpreadsheet('image/png', 'foto.png'))
})
