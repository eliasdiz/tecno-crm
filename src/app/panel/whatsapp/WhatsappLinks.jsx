'use client'

import { useCallback, useEffect, useState, useTransition } from 'react'
import { fmtDate } from '@/components/ui.jsx'
import { getWhatsappLinksAction, linkWhatsappAction, unlinkWhatsappAction } from '../actions.js'

const BADGE = {
  conectado: 'bg-emerald-100 text-emerald-800',
  qr: 'bg-sky-100 text-sky-800',
  esperando: 'bg-slate-100 text-slate-700',
  desvinculando: 'bg-slate-100 text-slate-700',
  reconectando: 'bg-amber-100 text-amber-800',
  sin_senal: 'bg-rose-100 text-rose-800',
  error: 'bg-rose-100 text-rose-800',
  apagado: 'bg-slate-100 text-slate-500',
}

// Mientras algo está cambiando se consulta seguido; si no, cada 15 s.
const BUSY_STATES = new Set(['qr', 'esperando', 'desvinculando', 'reconectando'])

function QrImage({ qr }) {
  return (
    <svg
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      className="mx-auto h-60 w-60 rounded-lg border border-slate-200 bg-white"
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR para vincular WhatsApp"
    >
      <path d={qr.path} fill="#0f172a" />
    </svg>
  )
}

function LinkCard({ info, link, onLink, onUnlink, pending }) {
  const { state, text } = link
  // Vinculado = ya tuvo número. Si nunca se escaneó el QR, se ofrece Cancelar, no Desvincular.
  const linked = state === 'conectado' || (Boolean(link.phone) && ['reconectando', 'sin_senal', 'error'].includes(state))
  const waiting = !linked && !['apagado', 'desvinculando'].includes(state)
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{info.label}</h2>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{info.who}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[state] ?? BADGE.apagado}`}>
          {state === 'conectado' ? 'Conectado' : state === 'qr' ? 'Esperando QR' : state === 'apagado' ? 'Sin vincular' : text}
        </span>
      </div>
      <p className="text-sm text-slate-600">{info.does}</p>

      {state === 'qr' && link.qr && (
        <div className="space-y-2 text-center">
          <QrImage qr={link.qr} />
          <p className="text-xs text-slate-500">
            Escanéalo con el {info.who.toLowerCase()}. El código se renueva solo; si no lo escaneas en unos minutos se
            cancela.
          </p>
        </div>
      )}
      {state === 'esperando' && <p className="text-sm text-slate-500">Preparando el código QR… (puede tardar unos 30 s)</p>}

      {state === 'conectado' && (
        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-slate-500">Número</dt>
          <dd className="font-medium">{link.phone ? `+${link.phone}` : '—'}{link.name ? ` · ${link.name}` : ''}</dd>
          <dt className="text-slate-500">Conectado desde</dt>
          <dd>{fmtDate(link.connectedAt)}</dd>
          <dt className="text-slate-500">Última actividad</dt>
          <dd>{fmtDate(link.activityAt)}</dd>
        </dl>
      )}
      {['reconectando', 'sin_senal', 'error'].includes(state) && <p className="text-sm text-rose-700">{text}</p>}
      {state === 'apagado' && text !== 'Sin vincular' && <p className="text-sm text-amber-700">{text}</p>}

      <div className="mt-auto flex gap-2 pt-1">
        {state === 'apagado' && (
          <button className="btn-primary" disabled={pending} onClick={onLink}>
            Vincular
          </button>
        )}
        {waiting && (
          <button className="btn-ghost" disabled={pending} onClick={onUnlink}>
            Cancelar
          </button>
        )}
        {linked && (
          <button
            className="btn-danger"
            disabled={pending}
            onClick={() => {
              if (confirm(`¿Desvincular el ${info.label.toLowerCase()}? Deja de funcionar hasta que lo vuelvas a vincular.`)) onUnlink()
            }}
          >
            Desvincular
          </button>
        )}
      </div>
    </section>
  )
}

export default function WhatsappLinks({ kinds, initial }) {
  const [links, setLinks] = useState(initial)
  const [error, setError] = useState(null)
  const [pending, startTransition] = useTransition()

  const busy = Object.values(links).some((l) => BUSY_STATES.has(l.state))

  const refresh = useCallback(async () => {
    try {
      setLinks(await getWhatsappLinksAction())
    } catch {
      // Un fallo de red pasajero: se reintenta en la próxima vuelta.
    }
  }, [])

  useEffect(() => {
    const id = setInterval(refresh, busy ? 3000 : 15000)
    return () => clearInterval(id)
  }, [busy, refresh])

  const run = (action) =>
    startTransition(async () => {
      setError(null)
      try {
        setLinks(await action())
      } catch (e) {
        setError(e.message)
      }
    })

  const phones = Object.values(links).filter((l) => l.state === 'conectado' && l.phone).map((l) => l.phone)
  const samePhone = phones.length === 2 && phones[0] === phones[1]

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {samePhone && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Los dos agentes usan el mismo número, cada uno con su sesión. Ten registrados a todos los proveedores con su
          número: si uno no está registrado, el agente de ventas lo atiende como cliente.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {kinds.map((info) => (
          <LinkCard
            key={info.kind}
            info={info}
            link={links[info.kind]}
            pending={pending}
            onLink={() => run(() => linkWhatsappAction(info.kind))}
            onUnlink={() => run(() => unlinkWhatsappAction(info.kind))}
          />
        ))}
      </div>
    </div>
  )
}
