import { useState } from 'react'
import { Package, PauseCircle, RotateCcw, Trash2 } from 'lucide-react'
import { readSuspendedSales, removeSuspendedSale, type SuspendedSale } from '../infrastructure/local/suspendedSales'
import { Modal } from './Modal'
import d from './sale/KitDialogs.module.css'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '·'
function hace(date: string, now: number) {
  const min = Math.max(0, Math.round((now - new Date(date).getTime()) / 60000))
  if (min < 1) return 'recién'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  return h < 24 ? `hace ${h} h` : new Date(date).toLocaleDateString('es-BO', { day: '2-digit', month: 'short' })
}

/** Ventas suspendidas de este equipo: restaurar una o descartarla. */
export function SuspendedSalesModal({ onRestore, onClose }: { onRestore: (sale: SuspendedSale) => void; onClose: () => void }) {
  const [sales, setSales] = useState(readSuspendedSales)
  const [now] = useState(() => Date.now())
  const discard = (id: string) => { removeSuspendedSale(id); setSales(readSuspendedSales()) }
  return (
    <Modal title="Ventas suspendidas" titleIcon={RotateCcw} subtitle={`${sales.length} ${sales.length === 1 ? 'venta' : 'ventas'} en este equipo`} onClose={onClose} className={d.modal}>
      <div className={d.body}>
        {!sales.length && <p className={d.muted} style={{ margin: '30px 0', textAlign: 'center', fontSize: 13 }}>No hay ventas suspendidas.</p>}
        <div className={d.list}>
          {sales.map((sale, i) => {
            const name = sale.customerName ?? sale.customer ?? 'Mostrador'
            const units = sale.cart.reduce((n, item) => n + item.cantidad, 0)
            const old = now - new Date(sale.date).getTime() > 60 * 60000
            return <article key={sale.id} className={d.card} style={{ animationDelay: `${i * 60}ms` }}>
              <div className={d.row}>
                <span className={d.avatar}>{initials(name)}</span>
                <div className={d.grow} style={{ minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{name}</b><div className={d.muted} style={{ fontSize: 11.5 }}>{sale.seller} · {sale.channel} · {units} {units === 1 ? 'unidad' : 'unidades'}</div></div>
                <div style={{ textAlign: 'right' }}><b className="sx-num" style={{ fontSize: 16 }}>Bs {money(sale.total)}</b><div style={{ fontSize: 11, fontWeight: 700, color: old ? '#835311' : '#526279' }}>{hace(sale.date, now)}</div></div>
              </div>
              <div className={d.row}>
                <div className={d.row} style={{ flex: 1, minWidth: 0, gap: 6 }}>
                  {sale.cart.slice(0, 3).map((item) => <span key={item.id} className={d.mini}>{item.imagenMiniaturaUrl ?? item.imagenUrl ? <img src={item.imagenMiniaturaUrl ?? item.imagenUrl} alt="" /> : <Package aria-hidden />}</span>)}
                  <span className={d.muted} style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sale.cart.map((item) => item.nombre).join(', ')}</span>
                </div>
                <button type="button" className={`${d.danger} ${d.small}`} style={{ width: 34 }} aria-label={`Descartar venta de ${name}`} title="Descartar" onClick={() => discard(sale.id)}><Trash2 aria-hidden /></button>
                <button type="button" className={`${d.primary} ${d.small}`} style={{ flex: 'none' }} onClick={() => { onRestore(sale); onClose() }}><RotateCcw aria-hidden />Restaurar</button>
              </div>
            </article>
          })}
        </div>
      </div>
      <footer className={d.foot}>
        <small><PauseCircle aria-hidden style={{ width: 13, height: 13, verticalAlign: -2 }} /> Las suspendidas quedan en este equipo.</small>
        <button type="button" className={d.btn} onClick={onClose}>Volver a la venta</button>
      </footer>
    </Modal>
  )
}
