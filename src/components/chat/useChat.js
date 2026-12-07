'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// Todas las tiendas comparten dominio (midominio.com/<tienda>): la sesión del
// chat se guarda por tienda para no mezclar conversaciones.
const sessionKey = (storeId) => `chat-session:${storeId}`

function getSessionId(storeId) {
  try {
    let id = localStorage.getItem(sessionKey(storeId))
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(sessionKey(storeId), id)
    }
    return id
  } catch {
    return crypto.randomUUID()
  }
}

// Conversación con el asesor (Agente A). La conversación vive en el servidor:
// el navegador solo guarda el id de sesión. Mientras el chat está abierto se
// consulta cada pocos segundos para mostrar lo que el encargado escriba desde el panel.
export function useChat({ open, storeId }) {
  const [messages, setMessages] = useState([])
  const [status, setStatus] = useState('idle') // idle | waiting
  const [error, setError] = useState(null)
  const [unread, setUnread] = useState(0)
  const sessionRef = useRef(null)
  const lastFailedRef = useRef(null)
  const countRef = useRef(0)
  const openRef = useRef(open)
  openRef.current = open

  const applyServer = useCallback((list) => {
    const assistantNew = list.slice(countRef.current).filter((m) => m.role === 'assistant').length
    if (!openRef.current && countRef.current > 0 && assistantNew > 0) setUnread((n) => n + assistantNew)
    countRef.current = list.length
    setMessages(list)
  }, [])

  const refresh = useCallback(async () => {
    if (!sessionRef.current) return
    try {
      const res = await fetch(`/api/chat?store=${encodeURIComponent(storeId)}&session=${sessionRef.current}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      if (data.messages.length !== countRef.current) applyServer(data.messages)
    } catch {
      // Sin conexión: se reintenta en la próxima vuelta.
    }
  }, [applyServer, storeId])

  useEffect(() => {
    sessionRef.current = getSessionId(storeId)
    refresh()
  }, [refresh, storeId])

  useEffect(() => {
    if (open) setUnread(0)
  }, [open])

  useEffect(() => {
    if (status !== 'idle') return
    // Solo hace falta consultar si ya hay conversación.
    if (countRef.current === 0) return
    const timer = setInterval(refresh, open ? 6000 : 20000)
    return () => clearInterval(timer)
  }, [open, status, refresh, messages.length])

  const send = useCallback(
    async (text) => {
      const content = String(text ?? '').trim()
      if (!content || status !== 'idle') return
      setError(null)
      setStatus('waiting')
      setMessages((prev) => [...prev, { role: 'user', content }])
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeId, sessionId: sessionRef.current, text: content }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'No pudimos responder. Intenta de nuevo.')
        lastFailedRef.current = null
        applyServer(data.messages)
      } catch (err) {
        lastFailedRef.current = content
        setMessages((prev) => prev.slice(0, -1))
        setError(err.message)
      } finally {
        setStatus('idle')
      }
    },
    [status, applyServer, storeId],
  )

  const retry = useCallback(() => {
    if (lastFailedRef.current) send(lastFailedRef.current)
  }, [send])

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(sessionKey(storeId))
    } catch {}
    sessionRef.current = getSessionId(storeId)
    countRef.current = 0
    setMessages([])
    setError(null)
  }, [storeId])

  return { messages, status, error, unread, send, retry, reset, lastFailed: lastFailedRef.current }
}
