'use client'

import { useEffect, useRef, useState } from 'react'
import { MessageCircle, RotateCcw, SendHorizontal, Sparkles, X } from 'lucide-react'
import { FormattedText } from './FormattedText.jsx'
import { useChat } from './useChat.js'
import { OPEN_CHAT_EVENT } from './openChat.js'
import { whatsappLink as storeWhatsappLink, themeVars } from '@/lib/brand.js'
import './chat.css'

const DEFAULT_SUGGESTIONS = ['¿A cómo está el iPhone 17?', 'Quiero vender mi celular']

/** `store`: solo lo público (business, landing). */
export function ChatWidget({ store }) {
  const BUSINESS = store.business
  const SUGGESTIONS = store.landing?.chatSuggestions?.length ? store.landing.chatSuggestions : DEFAULT_SUGGESTIONS
  const whatsappLink = (text) => storeWhatsappLink(store, text)
  const [open, setOpen] = useState(false)
  const [hint, setHint] = useState(false)
  const [input, setInput] = useState('')
  const chat = useChat({ open, storeId: store._id })
  const { messages, status, error, unread, send, retry, reset } = chat
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const busy = status !== 'idle'

  useEffect(() => {
    function onOpen(e) {
      setOpen(true)
      setHint(false)
      if (e.detail?.prompt) send(e.detail.prompt)
    }
    window.addEventListener(OPEN_CHAT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpen)
  }, [send])

  // Burbuja de saludo una sola vez por visita.
  useEffect(() => {
    if (sessionStorage.getItem('tecno-chat-hint')) return
    const show = setTimeout(() => {
      setHint(true)
      sessionStorage.setItem('tecno-chat-hint', '1')
    }, 7000)
    const hide = setTimeout(() => setHint(false), 18000)
    return () => {
      clearTimeout(show)
      clearTimeout(hide)
    }
  }, [])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, status, error, open])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 250)
  }, [open])

  // En celular el chat ocupa toda la pantalla: se bloquea el scroll de fondo.
  useEffect(() => {
    if (!open || window.innerWidth > 560) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  function submit(e) {
    e?.preventDefault()
    if (!input.trim() || busy) return
    send(input)
    setInput('')
  }

  return (
    <div className={`cw${open ? ' open' : ''}`} style={themeVars(store.landing?.theme)}>
      <div className="cw-panel" role="dialog" aria-label="Chat con un asesor" aria-hidden={!open}>
        <header className="cw-head">
          <div className="cw-avatar">
            <Sparkles />
          </div>
          <div className="cw-head-text">
            <div className="cw-title">Asesor · {BUSINESS.shortName}</div>
            <div className="cw-status">
              <span className="cw-dot" />
              <span key={busy ? 'typing' : 'online'}>{busy ? 'Escribiendo…' : 'En línea · responde al instante'}</span>
            </div>
          </div>
          <div className="cw-actions">
            {messages.length > 0 && (
              <button type="button" onClick={reset} title="Nueva conversación" aria-label="Nueva conversación">
                <RotateCcw />
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} title="Cerrar" aria-label="Cerrar chat">
              <X />
            </button>
          </div>
        </header>

        <div className="cw-messages" ref={listRef} aria-live="polite">
          <div className="cw-msg assistant">
            <p>¡Hola! 👋 Soy el asesor de {BUSINESS.name}. Dime qué equipo buscas (modelo, capacidad, nuevo o usado) y te confirmo precio y disponibilidad.</p>
          </div>

          {messages.length === 0 && (
            <div className="cw-suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} disabled={busy}>
                  {s}
                </button>
              ))}
            </div>
          )}

          {messages.map((m, i) => (
            <div key={`${i}:${m.content.length}`} className={`cw-msg ${m.role}`}>
              {m.role === 'assistant' ? <FormattedText text={m.content} /> : <p>{m.content}</p>}
            </div>
          ))}

          {busy && (
            <div className="cw-typing" aria-label="Escribiendo">
              <span />
              <span />
              <span />
            </div>
          )}

          {error && (
            <div className="cw-error">
              <span>{error}</span>
              <button type="button" onClick={retry}>
                <RotateCcw /> Reintentar
              </button>
            </div>
          )}
        </div>

        <form className="cw-form" onSubmit={submit}>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            maxLength={1500}
            placeholder="Escribe tu mensaje…"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) submit(e)
            }}
            aria-label="Escribe tu mensaje"
          />
          <button type="submit" disabled={!input.trim() || busy} aria-label="Enviar">
            <SendHorizontal />
          </button>
        </form>
        <p className="cw-foot">
          ¿Prefieres WhatsApp?{' '}
          <a href={whatsappLink()} target="_blank" rel="noopener noreferrer">
            Escríbenos aquí
          </a>
        </p>
      </div>

      {hint && !open && (
        <button
          type="button"
          className="cw-hint"
          onClick={() => {
            setOpen(true)
            setHint(false)
          }}
        >
          ¿Buscas un celular? Te cotizo en segundos 📱
        </button>
      )}

      <button
        type="button"
        className="cw-launcher"
        onClick={() => {
          setOpen((v) => !v)
          setHint(false)
        }}
        aria-label={open ? 'Cerrar chat' : 'Abrir chat con un asesor'}
        aria-expanded={open}
      >
        {open ? <X /> : <MessageCircle />}
        {!open && unread > 0 && <span className="cw-badge">{unread}</span>}
      </button>
    </div>
  )
}
