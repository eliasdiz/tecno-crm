import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerHasData, composeQuestion, needsConfirmation, shortPrice, withinQueryHours } from '../src/lib/crm/supplierQueries.js'

const offer = (fields) => ({ _id: Math.random().toString(36), modelo: 'iPhone 15 Pro Max', capacidad: '256gb', ...fields })

test('needsConfirmation: sin estado, usado sin batería y promo muy barata', () => {
  const promo = offer({ estado: '', cost: 1_700_000, descripcion: 'PROMO NAVIDEÑA' })
  const used = offer({ estado: 'usado', cost: 2_400_000, descripcion: 'batería 90%' })
  assert.deepEqual(needsConfirmation(promo, [promo, used], { estado: 'usado' }), ['estado', 'bateria', 'precio'])
  assert.deepEqual(needsConfirmation(used, [promo, used], { estado: 'usado' }), [])
  const usedNoBattery = offer({ estado: 'usado', cost: 2_300_000 })
  assert.deepEqual(needsConfirmation(usedNoBattery, [usedNoBattery, used], { estado: 'usado' }), ['bateria'])
  const brandNew = offer({ estado: 'nuevo', cost: 4_000_000 })
  assert.deepEqual(needsConfirmation(brandNew, [brandNew], { estado: 'nuevo' }), [])
})

test('needsConfirmation: una confirmación reciente evita volver a preguntar', () => {
  const now = new Date('2026-12-08T15:00:00Z')
  const promo = offer({ estado: '', cost: 1_700_000, confirmation: { at: new Date('2026-12-08T12:00:00Z') } })
  assert.deepEqual(needsConfirmation(promo, [promo], {}, now), [])
  const old = offer({ estado: '', cost: 1_700_000, confirmation: { at: new Date('2026-12-07T12:00:00Z') } })
  assert.deepEqual(needsConfirmation(old, [old], {}, now), ['estado'])
})

test('composeQuestion: saluda por nombre, varía y pregunta solo lo que falta', () => {
  const q = { product: { modelo: 'iPhone 15 Pro Max', capacidad: '256gb' }, cost: 1_700_000, reasons: ['estado'] }
  const morning = new Date('2026-12-08T14:00:00Z') // 9:00 en Bogotá
  assert.equal(composeQuestion(q, { contactName: 'Juan', date: morning }), 'Hola Juan, buenos días. ¿Todavía tienes el iPhone 15 Pro Max 256 a 1.700? ¿Es nuevo o usado?')
  const texts = new Set([0, 1, 2, 3].map((variant) => composeQuestion(q, { variant, date: morning })))
  assert.equal(texts.size, 4)
  assert.ok(!composeQuestion({ ...q, reasons: ['precio'] }, { date: morning }).includes('batería'))
  assert.equal(shortPrice(1_650_000), '1.650')
})

test('withinQueryHours usa la hora de Bogotá', () => {
  const settings = { consultaHoraInicio: 8, consultaHoraFin: 20 }
  assert.ok(withinQueryHours(settings, new Date('2026-12-08T13:00:00Z'))) // 8:00
  assert.ok(!withinQueryHours(settings, new Date('2026-12-08T12:59:00Z'))) // 7:59
  assert.ok(!withinQueryHours(settings, new Date('2026-12-09T01:00:00Z'))) // 20:00
})

test('answerHasData descarta respuestas que no dicen nada del equipo', () => {
  assert.ok(!answerHasData({ respondeConsulta: false, disponible: true }))
  assert.ok(!answerHasData({ respondeConsulta: true, disponible: null, estado: '', bateria: '', precio: null }))
  assert.ok(answerHasData({ respondeConsulta: true, disponible: false, estado: '', bateria: '', precio: null }))
})
