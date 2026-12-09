import { Warehouse, X } from 'lucide-react'
import type { VtdPorCobrar } from '../../application/shared/models'
import s from './KitVtdDocument.module.css'

const bs = (amount: number) => 'Bs ' + amount.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** VTD ya pedida a almacén dentro del carrito: fila bloqueada con su número, se cobra junto con lo de tienda. */
export function KitVtdDocument({ venta, locked, onRemove }: { venta: VtdPorCobrar; locked: boolean; onRemove: () => void }) {
  const numero = venta.numero ?? `#${venta.ventaId}`
  return (
    <div className={s.doc}>
      <span className={s.thumb}><Warehouse aria-hidden /></span>
      <div className={s.main}>
        <div className={s.top}><b>{numero}</b><strong className="sx-num">{bs(venta.totalBs)}</strong></div>
        <div className={s.row}>
          <span className={s.tag}><Warehouse aria-hidden />Solicitado a almacén</span>
          <small>{venta.clienteNombre ?? 'Cliente de mostrador'}</small>
          {!locked && <button type="button" className={s.remove} aria-label={`Quitar ${numero}`} title="Quitar del cobro" onClick={onRemove}><X aria-hidden /></button>}
        </div>
      </div>
    </div>
  )
}
