import type { ReactNode } from 'react'
import { cx, money } from '../format'
import s from './CartBits.module.css'

/** Piezas chicas del panel de venta: detalle de línea, avisos, documentos por cobrar y filas del pie. */

export function LineMeta({ children }: { children: ReactNode }) {
  return <div className={s.meta}>{children}</div>
}

export function LineNote({ tone = 'muted', children }: { tone?: 'muted' | 'warn' | 'error'; children: ReactNode }) {
  return <p className={cx(s.note, s[tone])}>{children}</p>
}

/** Bloque con el margen lateral del panel. */
export function CartStack({ children }: { children: ReactNode }) {
  return <div className={s.stack}>{children}</div>
}

export function CartMessage({ tone = 'muted', role, children }: { tone?: 'muted' | 'warn' | 'error' | 'ok'; role?: 'status' | 'alert'; children: ReactNode }) {
  return <p className={cx(s.message, s[tone])} role={role}>{children}</p>
}

/** Etiqueta y campo en la misma fila (descuento general). */
export function CartField({ label, children }: { label: string; children: ReactNode }) {
  return <label className={s.field}><span>{label}</span>{children}</label>
}

export function CartTotals({ rows }: { rows: Array<{ label: string; value: string }> }) {
  return <dl className={s.totals}>{rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd className="sx-num">{row.value}</dd></div>)}</dl>
}

/** Documento que se cobra junto con el carrito (pedido de vendedor, VTD). `amount` en centavos. */
export function CartDocument({ title, detail, amount, action }: { title: ReactNode; detail?: ReactNode; amount: number; action?: ReactNode }) {
  return (
    <div className={s.document}>
      <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
      <b className="sx-num">{money(amount)}</b>
      {action}
    </div>
  )
}

/** Ocupa las dos columnas del pie del panel. */
export function FooterRow({ children }: { children: ReactNode }) {
  return <div className={s.footerRow}>{children}</div>
}

export const inlineInputClass = s.inline
