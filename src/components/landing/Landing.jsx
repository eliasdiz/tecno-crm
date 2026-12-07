'use client'

import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  BatteryCharging,
  Clock,
  CreditCard,
  Instagram,
  MapPin,
  Menu,
  MessageCircle,
  PackageCheck,
  Phone,
  Recycle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Truck,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { whatsappLink as storeWhatsappLink, themeVars } from '@/lib/brand.js'
import { openChat } from '@/components/chat/openChat.js'
import './landing.css'

const NAV = [
  ['#categorias', 'Categorías'],
  ['#destacados', 'Destacados'],
  ['#por-que', 'Por qué nosotros'],
  ['#vende', 'Vende tu usado'],
  ['#preguntas', 'Preguntas'],
  ['#contacto', 'Contacto'],
]

const CATEGORY_ICONS = { wrench: Wrench, recycle: Recycle, smartphone: Smartphone, store: Store, truck: Truck }
const WHY_ICONS = { shield: ShieldCheck, store: Store, truck: Truck, recycle: Recycle, card: CreditCard, star: Star, zap: Zap }
const TRUST_ICONS = [Truck, ShieldCheck, Recycle, CreditCard]

const STEPS = [
  { icon: MessageCircle, title: 'Dinos qué buscas', text: 'Modelo, capacidad y si lo quieres nuevo o usado. Por este chat o por WhatsApp.' },
  { icon: Zap, title: 'Te confirmamos al instante', text: 'Precio y disponibilidad del día. Si hay que confirmar con bodega, te escribimos en minutos.' },
  { icon: PackageCheck, title: 'Llévatelo hoy', text: 'Ven al local o paga por transferencia y te lo enviamos el mismo día.' },
]

const cop = (n) => `$ ${n.toLocaleString('es-CO')}`

function Reveal({ as: Tag = 'div', className = '', delay = 0, children, ...rest }) {
  return (
    <Tag className={`reveal ${className}`} style={{ '--d': `${delay}ms` }} {...rest}>
      {children}
    </Tag>
  )
}

function useRevealOnScroll() {
  useEffect(() => {
    // El HTML del servidor se ve completo (sin JS, buscadores). Solo después
    // de hidratar se esconde lo que está debajo del pliegue para animarlo;
    // lo que ya está en pantalla se marca visible antes, sin parpadeo.
    const root = document.querySelector('.lp')
    const items = [...document.querySelectorAll('.lp .reveal')]
    if (!root || !('IntersectionObserver' in window)) return
    items.forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('in')
    })
    root.classList.add('reveal-ready')
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in')
            io.unobserve(e.target)
          }
        }),
      { rootMargin: '0px 0px -8% 0px' },
    )
    items.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
}

function Logo({ store, onClick }) {
  return (
    <a href="#inicio" className="logo" onClick={onClick}>
      {store.landing?.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={store.landing.logo} alt="" width={36} height={36} />
      )}
      <span>{store.business.name}</span>
    </a>
  )
}

function Navbar({ store }) {
  const whatsappLink = (text) => storeWhatsappLink(store, text)
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <header className={`nav${scrolled ? ' scrolled' : ''}${open ? ' menu-open' : ''}`}>
      <div className="container nav-inner">
        <Logo store={store} onClick={() => setOpen(false)} />
        <nav className="nav-links" aria-label="Principal">
          {NAV.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        <div className="nav-cta">
          <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm hide-xs">
            <MessageCircle /> Pedir por WhatsApp
          </a>
          <button
            type="button"
            className="nav-toggle"
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      <div className="mobile-menu" aria-hidden={!open}>
        {NAV.map(([href, label]) => (
          <a key={href} href={href} onClick={() => setOpen(false)}>
            {label}
            <ArrowRight />
          </a>
        ))}
        <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
          <MessageCircle /> Pedir por WhatsApp
        </a>
      </div>
    </header>
  )
}

function HeroVisual({ store }) {
  const { landing } = store
  const featured = store.catalog?.[0]
  return (
    <div className="hv" aria-hidden="true">
      <div className="hv-glow" />
      <div className="hv-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={landing.heroImage || featured?.img} alt="" className="hv-img" />
        <span className="hv-tag">
          <span className="dot" /> Disponible hoy
        </span>
      </div>
      <div className="hv-bubble b1">
        <small>Cliente</small>
        {landing.heroQuestion || (featured ? `¿A cómo el ${featured.name}? 👀` : '¿Qué celulares tienen hoy? 👀')}
      </div>
      <div className="hv-bubble b2">
        <small>Asesor</small>
        {featured ? (
          <>
            En efectivo <b>{cop(featured.efectivo)}</b>. ¿Lo recoges o te lo llevamos hoy?
          </>
        ) : (
          'Te confirmo precio y disponibilidad al instante. ¿Qué modelo buscas?'
        )}
      </div>
      {landing.heroChips?.[0] && (
        <div className="hv-chip c1">
          <Truck /> {landing.heroChips[0]}
        </div>
      )}
      {landing.heroChips?.[1] && (
        <div className="hv-chip c2">
          <Recycle /> {landing.heroChips[1]}
        </div>
      )}
    </div>
  )
}

/** Landing de una tienda (white-label): todo sale de `store`. */
export function Landing({ store }) {
  useRevealOnScroll()
  const year = new Date().getFullYear()
  const BUSINESS = store.business
  const { landing } = store
  const CATALOG = store.catalog ?? []
  const CATEGORIES = store.categories ?? []
  const BRANDS = landing.brands ?? []
  const WHY = (landing.why ?? []).map((w) => ({ ...w, icon: WHY_ICONS[w.icon] ?? ShieldCheck }))
  const FAQ = landing.faq ?? []
  const promo = landing.promo
  const whatsappLink = (text) => storeWhatsappLink(store, text)
  const [titleA, titleHl, titleB] = landing.heroTitle ?? ['', BUSINESS.name, '']

  return (
    <div className="lp" id="inicio" style={themeVars(landing.theme)}>
      {promo?.title && (
        <a className="promo" href={whatsappLink(promo.whatsappText)} target="_blank" rel="noopener noreferrer">
          <span className="container promo-inner">
            <CreditCard />
            <span>
              <b>{promo.title}</b>
              {promo.detail && <span className="hide-sm">{` ${promo.detail}`}</span>}
              {promo.tail}
              {promo.fine && <span className="hide-sm">{promo.fine}</span>}
            </span>
            <span className="promo-cta">
              Cotizar <ArrowRight />
            </span>
          </span>
        </a>
      )}

      <Navbar store={store} />

      <main>
        {/* ── Hero ───────────────────────────────────────────── */}
        <section className="hero">
          <div className="hero-bg" aria-hidden="true" />
          <div className="container hero-grid">
            <div className="hero-copy">
              <Reveal className="eyebrow">
                <MapPin /> {landing.eyebrow || BUSINESS.city}
              </Reveal>
              <Reveal as="h1" delay={60}>
                {titleA}
                <span className="hl">{titleHl}</span>
                {titleB}
              </Reveal>
              <Reveal as="p" className="lead" delay={120}>
                {landing.heroLead}
              </Reveal>
              <Reveal className="hero-ctas" delay={180}>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => openChat()}>
                  <Sparkles /> Cotizar ahora
                </button>
                <a href="#destacados" className="btn btn-ghost btn-lg">
                  Ver celulares <ArrowRight />
                </a>
              </Reveal>
              <Reveal className="hero-trust" delay={240}>
                {(landing.trust ?? []).map((t, i) => {
                  const Icon = TRUST_ICONS[i % TRUST_ICONS.length]
                  return (
                    <span key={t}>
                      <Icon /> {t}
                    </span>
                  )
                })}
              </Reveal>
            </div>
            <Reveal className="hero-visual" delay={150}>
              <HeroVisual store={store} />
            </Reveal>
          </div>
        </section>

        {/* ── Marcas ─────────────────────────────────────────── */}
        {BRANDS.length > 0 && (
        <div className="marquee" aria-label="Productos">
          <div className="marquee-track">
            {[...BRANDS, ...BRANDS].map((b, i) => (
              <span key={i}>
                {b}
                <i aria-hidden="true">✦</i>
              </span>
            ))}
          </div>
        </div>
        )}

        {/* ── Categorías ─────────────────────────────────────── */}
        {CATEGORIES.length > 0 && (
        <section className="section" id="categorias">
          <div className="container">
            <Reveal className="section-head">
              <span className="kicker">Categorías</span>
              <h2>Encuentra tu próximo equipo</h2>
              <p>Toca una categoría y nuestro asesor te muestra lo disponible hoy.</p>
            </Reveal>
            <div className="cat-grid">
              {CATEGORIES.map(({ title, text, img, icon, prompt, size }, i) => {
                const Icon = CATEGORY_ICONS[icon] ?? Smartphone
                return (
                  <Reveal
                    as="button"
                    type="button"
                    key={title}
                    delay={(i % 4) * 50}
                    className={`cat-card${size ? ` cat-${size}` : ''}${img ? ' has-img' : ''}`}
                    onClick={() => openChat(prompt)}
                  >
                    {img ? (
                      <span className="cat-photo" aria-hidden="true">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img} alt="" loading="lazy" />
                      </span>
                    ) : (
                      <span className="cat-icon">
                        <Icon />
                      </span>
                    )}
                    <span className="cat-text">
                      <strong>{title}</strong>
                      <span>{text}</span>
                    </span>
                    <span className="cat-go">
                      Ver <ArrowRight />
                    </span>
                  </Reveal>
                )
              })}
            </div>
          </div>
        </section>
        )}

        {/* ── Destacados ─────────────────────────────────────── */}
        {CATALOG.length > 0 && (
        <section className="section section-alt" id="destacados">
          <div className="container">
            <Reveal className="section-head">
              <span className="kicker">Los más pedidos</span>
              <h2>Disponibles hoy en el local</h2>
              <p>Precios en pesos colombianos con IVA. Pagando en efectivo o transferencia aplica el precio de efectivo.</p>
            </Reveal>
            <div className="pop-grid">
              {CATALOG.map((p, i) => (
                <Reveal key={p.name} delay={(i % 4) * 60} className="pop-card">
                  <div className="pop-photo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.img} alt={p.name} loading="lazy" />
                  </div>
                  <div className="pop-body">
                    <span className="pop-tag">
                      <span className="dot" /> Disponible hoy
                    </span>
                    <h3>{p.name}</h3>
                    <div className="pop-price">
                      {p.precio !== p.efectivo ? (
                        <>
                          <span className="pop-from">
                            {p.desde ? 'Desde ' : ''}
                            {cop(p.precio)}
                          </span>
                          <span className="pop-cash">
                            Efectivo: <b>{cop(p.efectivo)}</b>
                          </span>
                        </>
                      ) : (
                        // Mismo precio para todo medio de pago: se muestra una vez.
                        <span className="pop-cash">
                          {p.desde ? 'Desde ' : ''}
                          <b>{cop(p.precio)}</b>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => openChat(`Quiero el ${p.name}, ¿qué colores y capacidades tienen hoy?`)}
                    >
                      Ver opciones <ArrowRight />
                    </button>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
        )}

        {/* ── Por qué nosotros ───────────────────────────────── */}
        <section className="section" id="por-que">
          <div className="container">
            <Reveal className="section-head">
              <span className="kicker">Por qué nosotros</span>
              <h2>¿Por qué comprar en {BUSINESS.name}?</h2>
            </Reveal>
            <div className="why-grid">
              {WHY.map(({ icon: Icon, title, text }, i) => (
                <Reveal key={title} delay={i * 60} className="why-card">
                  <span className="why-icon">
                    <Icon />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </Reveal>
              ))}
            </div>
            <ol className="steps">
              {STEPS.map(({ icon: Icon, title, text }, i) => (
                <Reveal as="li" key={title} delay={i * 80} className="step">
                  <span className="step-num">{i + 1}</span>
                  <span className="step-icon">
                    <Icon />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Vende tu usado ─────────────────────────────────── */}
        <section className="section section-alt" id="vende">
          <div className="container">
            <Reveal className="sell">
              <div className="sell-copy">
                <span className="kicker">Recibimos tu usado</span>
                <h2>Cámbialo por un equipo nuevo o te lo compramos en tu casa</h2>
                <p>
                  Nos mandas el modelo, la batería, el estado y unas fotos y te cotizamos por chat. El técnico lo revisa sin
                  costo y sin compromiso.
                </p>
                <div className="hero-ctas">
                  <button type="button" className="btn btn-primary" onClick={() => openChat('Quiero dejar mi teléfono como parte de pago')}>
                    Dejar mi teléfono como parte de pago
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => openChat('Quiero vender mi teléfono en casa')}>
                    Vender mi teléfono en casa
                  </button>
                </div>
              </div>
              <ul className="sell-list">
                <li>
                  <BatteryCharging /> Salud de la batería
                </li>
                <li>
                  <Smartphone /> Pantalla y carcasa
                </li>
                <li>
                  <BadgeCheck /> Piezas originales
                </li>
                <li>
                  <PackageCheck /> Caja y factura
                </li>
              </ul>
            </Reveal>
          </div>
        </section>

        {/* ── Reseñas ────────────────────────────────────────── */}
        {BUSINESS.reviewsUrl && (
        <section className="section" id="resenas">
          <div className="container">
            <Reveal className="reviews">
              <div className="reviews-stars" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star key={i} />
                ))}
              </div>
              <div>
                <h2>Reseñas reales, en Google</h2>
                <p>
                  Nuestras reseñas están en Google, escritas por clientes reales, no testimonios escritos por nosotros.
                  Míralas antes de comprar y, si ya nos compraste, cuéntanos cómo te fue.
                </p>
              </div>
              <div className="hero-ctas">
                <a href={BUSINESS.reviewsUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                  Ver reseñas en Google <ArrowRight />
                </a>
                <a href={BUSINESS.reviewsUrl} target="_blank" rel="noopener noreferrer" className="btn btn-soft">
                  Escribe tu reseña <Star />
                </a>
              </div>
            </Reveal>
          </div>
        </section>
        )}

        {/* ── Preguntas ──────────────────────────────────────── */}
        {FAQ.length > 0 && (
        <section className="section section-alt" id="preguntas">
          <div className="container narrow">
            <Reveal className="section-head">
              <span className="kicker">Preguntas frecuentes</span>
              <h2>Lo que más nos preguntan</h2>
            </Reveal>
            <div className="faq">
              {FAQ.map(([q, a], i) => (
                <Reveal as="details" key={q} delay={i * 40} className="faq-item">
                  <summary>
                    {q}
                    <span className="faq-plus" aria-hidden="true" />
                  </summary>
                  <p>{a}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
        )}

        {/* ── CTA + contacto ─────────────────────────────────── */}
        <section className="section" id="contacto">
          <div className="container">
            <Reveal className="cta">
              <div className="cta-copy">
                <h2>¿Listo para estrenar?</h2>
                <p>Escríbenos, te confirmamos disponibilidad y te lo llevamos hoy.</p>
                <div className="hero-ctas">
                  <button type="button" className="btn btn-primary btn-lg" onClick={() => openChat()}>
                    <Sparkles /> Cotizar con un asesor
                  </button>
                  <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-lg">
                    <MessageCircle /> Pedir por WhatsApp
                  </a>
                </div>
              </div>
              <ul className="contact">
                <li>
                  <MapPin />
                  <span>
                    {BUSINESS.addressFull}
                    <small>{BUSINESS.addressDetail}</small>
                    {BUSINESS.mapsUrl && (
                      <a href={BUSINESS.mapsUrl} target="_blank" rel="noopener noreferrer">
                        Ver en Google Maps
                      </a>
                    )}
                  </span>
                </li>
                <li>
                  <Clock />
                  <span>{BUSINESS.hoursText}</span>
                </li>
                <li>
                  <Phone />
                  <a href={`tel:+${BUSINESS.whatsapp}`}>{BUSINESS.whatsappDisplay}</a>
                </li>
              </ul>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <Logo store={store} />
            <p className="footer-note">
              © {year} {BUSINESS.name}. Celulares y accesorios.{BUSINESS.nit ? ` NIT ${BUSINESS.nit}.` : ''}
              <br />
              Tecnología · Accesorios · Servicio técnico
            </p>
          </div>
          <div className="footer-links">
            {BUSINESS.instagram && (
              <a href={BUSINESS.instagram} target="_blank" rel="noopener noreferrer">
                <Instagram /> Instagram
              </a>
            )}
            {BUSINESS.facebook && (
              <a href={BUSINESS.facebook} target="_blank" rel="noopener noreferrer">
                Facebook
              </a>
            )}
            <a href={whatsappLink()} target="_blank" rel="noopener noreferrer">
              <MessageCircle /> WhatsApp
            </a>
          </div>
        </div>
        <div className="container footer-legal">
          <p>
            <b>Sobre el valor de tu equipo usado.</b> Cualquier valor que te demos por chat o WhatsApp es una estimación. El
            precio final lo define nuestro técnico después de revisar el equipo físicamente: estado de la batería, pantalla,
            funcionamiento, originalidad de las piezas y procedencia del equipo. La revisión no tiene costo y no te obliga a
            vender.
          </p>
          <p>
            <b>Precios y disponibilidad.</b> Los precios están en pesos colombianos e incluyen IVA. Ese es el precio en
            línea, con tarjeta o a cuotas; pagando en efectivo aplica la oferta en efectivo que ves en cada producto nuevo.
          </p>
          <p>
            <b>Marcas.</b> {BUSINESS.name} es una tienda independiente y no está afiliada a Apple Inc., Samsung ni a las
            demás marcas que vende. Las marcas pertenecen a sus dueños.
          </p>
        </div>
      </footer>
    </div>
  )
}
