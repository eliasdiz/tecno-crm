'use client'

import Link from 'next/link'
import { useTransition } from 'react'
import { confirmOrderPayment, rejectOrderPayment, changeOrderStatus } from '../actions.js'
import { Badge, fmtDate } from '@/components/ui.jsx'
import { formatCOP } from '@/lib/util.js'

function Check({ label, value }) {
  const icon = value == null ? '○' : value.ok ? '✓' : '✗'
  const color = value == null ? 'text-slate-400' : value.ok ? 'text-emerald-600' : 'text-rose-600'
  return (
    <span className={`text-xs ${color}`} title={value?.note || ''}>
      {icon} {label}
    </span>
  )
}

export default function OrdersTable({ orders, canConfirm = false }) {
  const [pending, start] = useTransition()

  if (orders.length === 0) return <div className="card text-sm text-slate-500">Todavía no hay pedidos.</div>

  return (
    <div className="space-y-3">
      {orders.map((o) => {
        const receipt = o.payment?.receipts?.at(-1)
        const checks = o.payment?.checks ?? {}
        return (
          <div key={o._id} className="card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold">{o.code}</span> · {o.product} ·{' '}
                <span className="font-semibold">{formatCOP(o.amount)}</span>
                <div className="text-xs text-slate-500">
                  <Link href={`/panel/conversaciones/${o.phone}`} className="text-brand-text hover:underline">
                    +{o.phone}
                  </Link>{' '}
                  · {fmtDate(o.createdAt)}
                </div>
              </div>
              <Badge value={o.status} />
            </div>

            <div className="mt-2 flex gap-4">
              <Check label="Botón Bancolombia (API)" value={checks.bancoApi} />
              <Check label="Correo del banco" value={checks.correo} />
              <Check label="Encargado" value={checks.encargado} />
            </div>

            {receipt && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                <div className="flex flex-wrap gap-4">
                  <a
                    href={`/api/comprobantes/${encodeURIComponent(receipt.filePath)}`}
                    target="_blank"
                    className="text-brand-text hover:underline"
                  >
                    Ver comprobante
                  </a>
                  {receipt.extracted && (
                    <span className="text-slate-600">
                      Leído: {receipt.extracted.banco || '¿banco?'} · {formatCOP(receipt.extracted.valor)} ·{' '}
                      {receipt.extracted.fecha || '¿fecha?'} · ref. “{receipt.extracted.referencia || '—'}” · N.º{' '}
                      {receipt.extracted.numeroComprobante || '—'}
                    </span>
                  )}
                </div>
                {receipt.warnings?.length > 0 ? (
                  <ul className="mt-1 list-disc pl-5 text-rose-700">
                    {receipt.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-emerald-700">Sin alertas automáticas.</p>
                )}
              </div>
            )}

            {canConfirm && (
            <div className="mt-3 flex flex-wrap gap-2">
              {['pendiente_pago', 'comprobante_recibido', 'rechazado'].includes(o.status) && (
                <>
                  <button
                    className="btn-primary"
                    disabled={pending}
                    onClick={() => {
                      if (confirm(`¿Viste ${formatCOP(o.amount)} del ${o.code} en la cuenta del banco?`)) {
                        start(() => confirmOrderPayment(o._id, ''))
                      }
                    }}
                  >
                    ✓ Confirmar pago (lo vi en el banco)
                  </button>
                  <button
                    className="btn-danger"
                    disabled={pending}
                    onClick={() => {
                      const reason = prompt('Motivo (se le dice al cliente, opcional):', '')
                      if (reason !== null) start(() => rejectOrderPayment(o._id, reason))
                    }}
                  >
                    ✗ No aparece
                  </button>
                </>
              )}
              {o.status === 'pagado' && (
                <button className="btn-ghost" disabled={pending} onClick={() => start(() => changeOrderStatus(o._id, 'entregado'))}>
                  Marcar entregado
                </button>
              )}
              {!['entregado', 'cancelado'].includes(o.status) && (
                <button
                  className="btn-ghost"
                  disabled={pending}
                  onClick={() => confirm('¿Cancelar el pedido?') && start(() => changeOrderStatus(o._id, 'cancelado'))}
                >
                  Cancelar
                </button>
              )}
            </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
