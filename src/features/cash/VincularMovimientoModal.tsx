import { useState } from 'react'
import type { MovimientoBancoPeriodo, PagoDigital } from '../../application/shared/models'
import { Modal } from '../../components/Modal'
import { sugerirPagosQr } from '../../domain/cash/qrSuggestions'

const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

/** Pagos pendientes en el orden del modal: primero los que sugerirPagosQr da como candidatos del movimiento, luego el resto. */
export function ordenarPagosParaVincular(movimiento: MovimientoBancoPeriodo, pagos: PagoDigital[]): { pago: PagoDigital; sugerido: boolean }[] {
  const qr = pagos.filter((p) => p.metodo === 'QR' && p.estadoVerificacion === 'PENDIENTE')
  const sugeridos = new Set(sugerirPagosQr(
    qr.map((p) => ({ ventaPagoId: p.ventaPagoId, montoBs: p.montoBs, creadoEn: p.creadoEn })),
    [{ id: movimiento.id, importeBs: movimiento.importeBs, fechaTransaccion: movimiento.fechaTransaccion }],
  ).filter((s) => s.candidatos.length > 0).map((s) => s.pago.ventaPagoId))
  const ordenados = [...qr].sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
  return [
    ...ordenados.filter((p) => sugeridos.has(p.ventaPagoId)).map((pago) => ({ pago, sugerido: true })),
    ...ordenados.filter((p) => !sugeridos.has(p.ventaPagoId)).map((pago) => ({ pago, sugerido: false })),
  ]
}

/** Vincula un pago del banco sin ticket con un cobro QR pendiente (modal centrado). */
export function VincularMovimientoModal({ movimiento, pagos, onClose, onVincular }: { movimiento: MovimientoBancoPeriodo; pagos: PagoDigital[]; onClose: () => void; onVincular: (ventaPagoId: string, movimientoId: string) => Promise<boolean> }) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const lista = ordenarPagosParaVincular(movimiento, pagos)
  const vincular = async (pagoId: string) => {
    if (busyId) return
    setBusyId(pagoId)
    const ok = await onVincular(pagoId, movimiento.id)
    setBusyId(null)
    if (ok) onClose()
  }
  return <Modal className="cash-dialog vincular-modal centrada" title="Vincular pago del banco" subtitle={`Bs ${bs(movimiento.importeBs)} · ${hhmm(movimiento.fechaTransaccion)} · ${movimiento.bancoId}`} onClose={() => { if (!busyId) onClose() }} escapeToClose={!busyId}>
    <div className="modal-body">
      {lista.length === 0
        ? <p role="status">No hay cobros QR pendientes para vincular.</p>
        : <ul className="vincular-lista" aria-label="Cobros pendientes">
          {lista.map(({ pago, sugerido }) => <li key={pago.ventaPagoId} className={sugerido ? 'sugerido' : undefined}>
            <span><strong>{pago.numero ?? `Venta ${pago.ventaId}`}</strong><small>{hhmm(pago.creadoEn)}{pago.cajero ? ` · ${pago.cajero.split('@')[0]}` : ''}{sugerido ? ' · coincide por monto y hora' : ''}</small></span>
            <b>Bs {bs(pago.montoBs)}</b>
            <button type="button" className={sugerido ? 'primary-button' : 'secondary-button'} disabled={!!busyId} onClick={() => void vincular(pago.ventaPagoId)}>{busyId === pago.ventaPagoId ? 'Vinculando…' : 'Vincular'}</button>
          </li>)}
        </ul>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary-button" disabled={!!busyId} onClick={onClose}>Cancelar</button></footer>
  </Modal>
}
