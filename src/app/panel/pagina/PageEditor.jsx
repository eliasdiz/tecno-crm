'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import {
  CATEGORY_ICON_OPTIONS,
  CATEGORY_SIZES,
  DAY_NAMES,
  WHY_ICON_OPTIONS,
  contentToForm,
  formatHoursText,
} from '@/lib/storeContent.js'
import { savePageContentAction } from '../actions.js'
import { Field, ImagePicker, MoneyInput, Rows, Select, StringList, TextArea, TextInput } from './fields.jsx'

const TABS = [
  ['negocio', 'Negocio'],
  ['portada', 'Portada'],
  ['catalogo', 'Catálogo'],
  ['categorias', 'Categorías'],
  ['porque', 'Por qué nosotros'],
  ['preguntas', 'Preguntas'],
  ['asesor', 'Chat y asesor'],
]

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

export default function PageEditor({ initial, storeUrl, publicUrl, brandSection }) {
  const router = useRouter()
  const [tab, setTab] = useState('marca')
  const [form, setForm] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [msg, setMsg] = useState({})
  const [pending, start] = useTransition()
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved])

  // Avisar antes de salir con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const setB = (patch) => setForm((f) => ({ ...f, business: { ...f.business, ...patch } }))
  const setL = (patch) => setForm((f) => ({ ...f, landing: { ...f.landing, ...patch } }))
  const b = form.business
  const l = form.landing

  function save() {
    setMsg({})
    start(async () => {
      try {
        // El servidor completa y corrige datos (https://, precios): mostrar lo que quedó.
        const content = await savePageContentAction(form)
        const next = contentToForm({ name: content.business.name, ...content })
        setForm(next)
        setSaved(next)
        setMsg({ ok: 'Guardado ✓ Ya se ve en tu página.' })
        router.refresh()
      } catch (err) {
        setMsg({ error: err.message })
      }
    })
  }

  function setHour(day, value) {
    setB({ hours: { ...b.hours, [day]: value } })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[['marca', 'Logo y color'], ...TABS].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full px-3 py-1.5 text-sm transition ${
              tab === key ? 'bg-brand font-medium text-brand-ink' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
        <a href={storeUrl} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-sm text-brand-text hover:underline">
          Ver mi página ({publicUrl.replace(/^https?:\/\//, '')}) <ExternalLink size={14} />
        </a>
      </div>

      {tab === 'marca' && brandSection}

      {tab !== 'marca' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
          className="space-y-4"
        >
          {tab === 'negocio' && (
            <section className="card grid gap-4 md:grid-cols-2">
              <Field label="Nombre de la tienda">
                <TextInput value={b.name} onChange={(v) => setB({ name: v })} placeholder="La Tienda de la Manzana" />
              </Field>
              <Field label="Nombre corto" hint="Sale en el chat: «Asesor · …»">
                <TextInput value={b.shortName} onChange={(v) => setB({ shortName: v })} placeholder="La Manzana" />
              </Field>
              <Field label="Ciudad">
                <TextInput value={b.city} onChange={(v) => setB({ city: v })} placeholder="Medellín" />
              </Field>
              <Field label="Frase para Google" hint="Sale en la pestaña del navegador y en Google">
                <TextInput value={b.tagline} onChange={(v) => setB({ tagline: v })} placeholder="Celulares en Medellín" />
              </Field>
              <Field label="WhatsApp de la tienda" hint="El número al que escriben los clientes desde la página">
                <TextInput value={b.whatsapp} onChange={(v) => setB({ whatsapp: v })} placeholder="313 513 5072" inputMode="tel" />
              </Field>
              <Field label="Costo del domicilio" hint="Déjalo en blanco si no haces domicilios">
                <MoneyInput value={b.deliveryFee} onChange={(v) => setB({ deliveryFee: v })} placeholder="35.000" />
              </Field>

              <h3 className="pt-2 font-semibold md:col-span-2">Dirección</h3>
              <Field label="Dirección corta" hint="Ej.: Palace Junín, Local 102A">
                <TextInput value={b.address} onChange={(v) => setB({ address: v })} />
              </Field>
              <Field label="Nombre del lugar completo" hint="Ej.: Pasaje Comercial Palace Junín, Local 102A">
                <TextInput value={b.addressFull} onChange={(v) => setB({ addressFull: v })} />
              </Field>
              <Field label="Dirección con barrio y ciudad" hint="Ej.: Carrera 50 #52-126, Centro, Medellín">
                <TextInput value={b.addressDetail} onChange={(v) => setB({ addressDetail: v })} />
              </Field>
              <Field label="Enlace de Google Maps" hint="En Google Maps: Compartir → Copiar vínculo">
                <TextInput value={b.mapsUrl} onChange={(v) => setB({ mapsUrl: v })} placeholder="https://maps.google.com/…" />
              </Field>

              <h3 className="pt-2 font-semibold md:col-span-2">Redes y datos legales</h3>
              <Field label="Instagram" hint="Enlace a tu perfil">
                <TextInput value={b.instagram} onChange={(v) => setB({ instagram: v })} placeholder="https://www.instagram.com/tutienda/" />
              </Field>
              <Field label="Facebook" hint="Enlace a tu página">
                <TextInput value={b.facebook} onChange={(v) => setB({ facebook: v })} placeholder="https://www.facebook.com/…" />
              </Field>
              <Field label="Enlace de reseñas" hint="Opcional. Si lo dejas vacío se usa el de Google Maps">
                <TextInput value={b.reviewsUrl} onChange={(v) => setB({ reviewsUrl: v })} />
              </Field>
              <Field label="NIT" hint="Sale al final de la página">
                <TextInput value={b.nit} onChange={(v) => setB({ nit: v })} />
              </Field>

              <div className="space-y-2 pt-2 md:col-span-2">
                <h3 className="font-semibold">Horario</h3>
                <p className="text-xs text-slate-500">El asesor lo usa para decir si están abiertos. En la página sale así: «{formatHoursText(b.hours)}»</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DAY_ORDER.map((d) => {
                    const h = b.hours[d]
                    return (
                      <div key={d} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-200 px-3 py-2">
                        <span className="w-20 shrink-0 text-sm">{DAY_NAMES[d]}</span>
                        <label className="flex items-center gap-1 text-xs text-slate-500">
                          <input type="checkbox" checked={Boolean(h)} onChange={(e) => setHour(d, e.target.checked ? ['09:00', '18:00'] : null)} />
                          Abre
                        </label>
                        {h ? (
                          <>
                            <span className="flex items-center gap-1.5">
                              <input type="time" className="input w-[6.5rem] px-2" value={h[0]} onChange={(e) => setHour(d, [e.target.value, h[1]])} />
                              <span className="text-xs text-slate-400">a</span>
                              <input type="time" className="input w-[6.5rem] px-2" value={h[1]} onChange={(e) => setHour(d, [h[0], e.target.value])} />
                            </span>
                          </>
                        ) : (
                          <span className="text-sm text-slate-400">Cerrado</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </section>
          )}

          {tab === 'portada' && (
            <section className="card space-y-4">
              <div>
                <h3 className="font-semibold">Título grande</h3>
                <p className="text-xs text-slate-500">La parte del medio sale resaltada con tu color.</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {['Antes', 'Resaltado', 'Después'].map((label, i) => (
                    <TextInput
                      key={label}
                      value={l.heroTitle[i]}
                      placeholder={label}
                      onChange={(v) => setL({ heroTitle: l.heroTitle.map((x, j) => (j === i ? v : x)) })}
                    />
                  ))}
                </div>
                <p className="mt-2 rounded-lg bg-slate-900 px-3 py-2 text-lg font-bold text-white">
                  {l.heroTitle[0]}
                  <span className="text-slate-400">{l.heroTitle[1]}</span>
                  {l.heroTitle[2]}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Texto pequeño encima del título" hint="Ej.: tu dirección o «Centro de Medellín»">
                  <TextInput value={l.eyebrow} onChange={(v) => setL({ eyebrow: v })} />
                </Field>
                <Field label="Pregunta de ejemplo de un cliente" hint="Sale en la burbuja junto a la foto">
                  <TextInput value={l.heroQuestion} onChange={(v) => setL({ heroQuestion: v })} placeholder="¿A cómo el iPhone 17? 👀" />
                </Field>
                <Field label="Texto debajo del título" className="md:col-span-2">
                  <TextArea value={l.heroLead} onChange={(v) => setL({ heroLead: v })} rows={2} />
                </Field>
                <Field label="Foto principal" hint="Un celular sin fondo se ve mejor (PNG)">
                  <ImagePicker value={l.heroImage} onChange={(v) => setL({ heroImage: v })} size="h-32 w-32" />
                </Field>
                <Field label="Etiquetas junto a la foto" hint="Máximo 3. Ej.: «Domicilio hoy»">
                  <StringList items={l.heroChips} onChange={(v) => setL({ heroChips: v })} max={3} />
                </Field>
                <Field label="Ventajas debajo de los botones" hint="Máximo 4. Ej.: «Garantía y factura»">
                  <StringList items={l.trust} onChange={(v) => setL({ trust: v })} max={4} />
                </Field>
                <Field label="Marcas y productos que se mueven en la cinta" hint="Ej.: iPhone 17, AirPods, JBL">
                  <StringList items={l.brands} onChange={(v) => setL({ brands: v })} max={30} />
                </Field>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                <h3 className="font-semibold">Promoción (franja de arriba)</h3>
                <p className="text-xs text-slate-500">Déjala vacía si no tienes promoción. Al tocarla, el cliente abre WhatsApp con el mensaje de abajo.</p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Field label="Título en negrilla">
                    <TextInput value={l.promo.title} onChange={(v) => setL({ promo: { ...l.promo, title: v } })} placeholder="iPhone 18 Pro a cuotas" />
                  </Field>
                  <Field label="Resto del texto">
                    <TextInput value={l.promo.text} onChange={(v) => setL({ promo: { ...l.promo, text: v } })} placeholder="con Banco de Bogotá: hasta 72 meses" />
                  </Field>
                  <Field label="Mensaje de WhatsApp" className="md:col-span-2">
                    <TextInput value={l.promo.whatsappText} onChange={(v) => setL({ promo: { ...l.promo, whatsappText: v } })} />
                  </Field>
                </div>
              </div>
              <Field label="Descripción para Google" hint="1 o 2 frases. Es lo que sale debajo del nombre en los resultados de búsqueda">
                <TextArea value={l.metaDescription} onChange={(v) => setL({ metaDescription: v })} rows={2} />
              </Field>
            </section>
          )}

          {tab === 'catalogo' && (
            <section className="card space-y-3">
              <p className="text-sm text-slate-600">
                Los productos con precio fijo que salen en la página. El asesor del chat también los usa, así que nunca da un precio distinto al de la página.
              </p>
              <Rows
                items={form.catalog}
                onChange={(catalog) => setForm((f) => ({ ...f, catalog }))}
                newItem={() => ({ name: '', img: '', precio: 0, efectivo: 0, desde: false })}
                addLabel="Agregar producto"
                title={(p, i) => p.name || `Producto ${i + 1}`}
                max={80}
                render={(p, set) => (
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <ImagePicker value={p.img} onChange={(img) => set({ img })} />
                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="Nombre" className="sm:col-span-2">
                        <TextInput value={p.name} onChange={(name) => set({ name })} placeholder="iPhone 17 Pro Max" />
                      </Field>
                      <Field label="Precio en efectivo o transferencia">
                        <MoneyInput value={p.efectivo} onChange={(efectivo) => set({ efectivo })} />
                      </Field>
                      <Field label="Precio con tarjeta o a cuotas">
                        <MoneyInput value={p.precio} onChange={(precio) => set({ precio })} />
                      </Field>
                      <label className="flex items-center gap-2 text-sm sm:col-span-2">
                        <input type="checkbox" checked={p.desde} onChange={(e) => set({ desde: e.target.checked })} />
                        Mostrar «Desde» (el precio cambia según capacidad o color)
                      </label>
                    </div>
                  </div>
                )}
              />
            </section>
          )}

          {tab === 'categorias' && (
            <section className="card space-y-3">
              <p className="text-sm text-slate-600">Los cuadros de «Categorías». Al tocar uno se abre el chat con el mensaje que escribas.</p>
              <Rows
                items={form.categories}
                onChange={(categories) => setForm((f) => ({ ...f, categories }))}
                newItem={() => ({ title: '', text: '', img: '', icon: 'smartphone', prompt: '', size: '' })}
                addLabel="Agregar categoría"
                title={(c, i) => c.title || `Categoría ${i + 1}`}
                max={30}
                render={(c, set) => (
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="space-y-2">
                      <ImagePicker value={c.img} onChange={(img) => set({ img })} />
                      {!c.img && (
                        <Field label="Sin foto, usar ícono">
                          <Select value={c.icon} onChange={(icon) => set({ icon })} options={CATEGORY_ICON_OPTIONS} />
                        </Field>
                      )}
                    </div>
                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="Título">
                        <TextInput value={c.title} onChange={(title) => set({ title })} placeholder="Accesorios" />
                      </Field>
                      <Field label="Tamaño del cuadro">
                        <Select value={c.size} onChange={(size) => set({ size })} options={CATEGORY_SIZES} />
                      </Field>
                      <Field label="Descripción" className="sm:col-span-2">
                        <TextInput value={c.text} onChange={(text) => set({ text })} placeholder="AirPods, cables, fundas y vidrios" />
                      </Field>
                      <Field label="Mensaje que escribe el cliente al tocarla" className="sm:col-span-2">
                        <TextInput value={c.prompt} onChange={(prompt) => set({ prompt })} placeholder="Necesito accesorios para mi celular" />
                      </Field>
                    </div>
                  </div>
                )}
              />
            </section>
          )}

          {tab === 'porque' && (
            <section className="card space-y-3">
              <p className="text-sm text-slate-600">Las razones para comprarte a ti (sección «Por qué nosotros»). Máximo 8.</p>
              <Rows
                items={l.why}
                onChange={(why) => setL({ why })}
                newItem={() => ({ icon: 'shield', title: '', text: '' })}
                addLabel="Agregar razón"
                title={(w, i) => w.title || `Razón ${i + 1}`}
                max={8}
                render={(w, set) => (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Ícono">
                      <Select value={w.icon} onChange={(icon) => set({ icon })} options={WHY_ICON_OPTIONS} />
                    </Field>
                    <Field label="Título" className="sm:col-span-2">
                      <TextInput value={w.title} onChange={(title) => set({ title })} placeholder="Garantía" />
                    </Field>
                    <Field label="Texto" className="sm:col-span-3">
                      <TextInput value={w.text} onChange={(text) => set({ text })} placeholder="Todos los productos con garantía y factura." />
                    </Field>
                  </div>
                )}
              />
            </section>
          )}

          {tab === 'preguntas' && (
            <section className="card space-y-3">
              <p className="text-sm text-slate-600">Preguntas frecuentes de la página. Ayudan a salir en Google.</p>
              <Rows
                items={l.faq}
                onChange={(faq) => setL({ faq })}
                newItem={() => ['', '']}
                addLabel="Agregar pregunta"
                title={(f, i) => `Pregunta ${i + 1}`}
                max={30}
                render={(f, _set, i) => (
                  <div className="space-y-2">
                    <Field label="Pregunta">
                      <TextInput value={f[0]} onChange={(q) => setL({ faq: l.faq.map((x, j) => (j === i ? [q, x[1]] : x)) })} />
                    </Field>
                    <Field label="Respuesta">
                      <TextArea value={f[1]} onChange={(a) => setL({ faq: l.faq.map((x, j) => (j === i ? [x[0], a] : x)) })} rows={3} />
                    </Field>
                  </div>
                )}
              />
            </section>
          )}

          {tab === 'asesor' && (
            <section className="card space-y-4">
              <Field label="Botones de sugerencia en el chat" hint="Máximo 4. El cliente los toca para no tener que escribir">
                <StringList items={l.chatSuggestions} onChange={(v) => setL({ chatSuggestions: v })} max={4} placeholder="¿A cómo está el iPhone 17?" />
              </Field>
              <Field
                label="Reglas de la tienda para el asesor virtual"
                hint="Escribe en palabras normales cómo trabaja tu tienda: domicilios, contraentrega, cuotas, usados, garantías… El asesor las respeta al pie de la letra."
              >
                <TextArea
                  value={form.agent.policies}
                  onChange={(policies) => setForm((f) => ({ ...f, agent: { policies } }))}
                  rows={10}
                  placeholder={'- Domicilio el mismo día por $35.000 en el área metropolitana.\n- Contraentrega: abona el 50 % y paga el resto al recibir.'}
                />
              </Field>
            </section>
          )}

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
            <button className="btn-primary" disabled={pending || !dirty}>
              {pending ? 'Guardando…' : 'Guardar cambios'}
            </button>
            {dirty && !pending && (
              <>
                <span className="text-sm text-amber-700">Tienes cambios sin guardar</span>
                <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setForm(saved)}>
                  Descartar
                </button>
              </>
            )}
            {msg.ok && !dirty && <span className="text-sm text-emerald-700">{msg.ok}</span>}
            {msg.error && <span className="text-sm text-rose-600">{msg.error}</span>}
          </div>
        </form>
      )}
    </div>
  )
}
