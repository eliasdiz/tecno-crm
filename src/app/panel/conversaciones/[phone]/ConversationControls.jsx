'use client'

import { useState, useTransition } from 'react'
import { sendManualMessage, setBotPause, setLeadStage } from '../../actions.js'

export default function ConversationControls({ phone, paused, stage }) {
  const [text, setText] = useState('')
  const [pending, start] = useTransition()

  return (
    <div className="mt-3 space-y-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const value = text
          setText('')
          start(() => sendManualMessage(phone, value))
        }}
      >
        <input
          className="input"
          placeholder="Escribir como encargado (sale por WhatsApp)…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-primary" disabled={pending || !text.trim()}>
          Enviar
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {paused ? (
          <button className="btn-ghost" disabled={pending} onClick={() => start(() => setBotPause(phone, false))}>
            ▶ Devolverle la conversación al bot
          </button>
        ) : (
          <button className="btn-ghost" disabled={pending} onClick={() => start(() => setBotPause(phone, true))}>
            🙋 Tomar la conversación
          </button>
        )}
        <span className="text-xs text-slate-500">
          Mientras escribas, el bot no responde; si dejas de escribir un rato, retoma solo.
        </span>
        <span className="text-slate-500">Etapa:</span>
        <select
          className="input w-auto"
          defaultValue={stage}
          onChange={(e) => start(() => setLeadStage(phone, e.target.value))}
        >
          {['nuevo', 'cotizando', 'interesado', 'pago_pendiente', 'pagado', 'perdido'].map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
