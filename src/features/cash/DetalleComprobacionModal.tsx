import { Check, Circle } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { comoSeConfirmo, pasosDeComprobacion, type EstadoComprobacion, type FilaQr } from '../../domain/cash/qrBanco'
import { Chip } from './ui/PanelHeader'

const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

export const CHIP_COMPROBACION: Record<EstadoComprobacion, { tono: 'ok' | 'info' | 'danger' | 'warn'; texto: string }> = {
  verificado: { tono: 'ok', texto: 'Verificado ✓' },
  esperando: { tono: 'info', texto: 'Esperando' },
  sin_confirmar: { tono: 'danger', texto: 'Sin confirmar' },
  monto_distinto: { tono: 'warn', texto: 'Monto distinto' },
  sin_vincular: { tono: 'warn', texto: 'Sin vincular' },
}

const diferenciaTexto = (d: number | undefined) => (d == null ? '—' : d === 0 ? 'Bs 0,00' : `${d < 0 ? '−' : '+'} Bs ${bs(Math.abs(d))}`)

/**
 * Detalle de comprobación de un pago QR (modal centrado): línea de tiempo a la izquierda y resumen a la derecha.
 * Si no está verificado se puede verificar a mano (con la referencia en línea, sin window.prompt) o rechazar.
 */
export function DetalleComprobacionModal({ fila, onClose, onVerProductos, onVerificarManual, onRechazar, onVincularCandidato }: {
  fila: FilaQr
  onClose: () => void
  onVerProductos: (ventaId: string) => void
  onVerificarManual: (ventaPagoId: string, referencia: string) => Promise<boolean>
  onRechazar: (ventaPagoId: string) => Promise<boolean>
  onVincularCandidato?: (ventaPagoId: string, movimientoId: string) => Promise<boolean>
}) {
  const pago = fila.pago
  const [verificando, setVerificando] = useState(false)
  const [referencia, setReferencia] = useState('')
  const [busy, setBusy] = useState(false)
  if (!pago) return null
  const pasos = pasosDeComprobacion(fila)
  const mov = fila.movimiento ?? fila.candidato
  const como = fila.estado === 'verificado' ? comoSeConfirmo(pago, fila.movimiento).texto : 'Sin confirmar todavía'
  const diffHora = mov ? Math.round((new Date(mov.fechaTransaccion).getTime() - new Date(pago.creadoEn).getTime()) / 60000) : null
  const dif = fila.diferenciaBs
  const tonoDif = dif == null ? '' : dif === 0 ? 'ok' : 'warn'
  const chip = CHIP_COMPROBACION[fila.estado]
  const resoluble = fila.estado !== 'verificado' && pago.estadoVerificacion === 'PENDIENTE'

  const correr = async (accion: () => Promise<boolean>) => {
    if (busy) return
    setBusy(true)
    const ok = await accion()
    setBusy(false)
    if (ok) onClose()
  }

  return <Modal className="cash-dialog detalle-comprobacion centrada" title={`${pago.numero ?? `Venta ${pago.ventaId}`} · Bs ${bs(pago.montoBs)}`} subtitle={<Chip tono={chip.tono}>{chip.texto}</Chip>} onClose={() => { if (!busy) onClose() }} escapeToClose={!busy}>
    <div className="modal-body detalle-comprobacion-cuerpo">
      <div className="detalle-resumen3" aria-label="Resumen">
        <div><span>Caja</span><b>Bs {bs(pago.montoBs)}</b></div>
        <div><span>Banco</span><b>{mov ? `Bs ${bs(mov.importeBs)}` : '—'}</b></div>
        <div className={tonoDif ? `dif-${tonoDif}` : undefined}><span>Diferencia</span><b>{diferenciaTexto(dif)}</b></div>
      </div>
      <ol className="detalle-pasos" aria-label="Pasos de la comprobación">
        {pasos.map((p) => <li key={p.titulo} className={p.hecho ? 'hecho' : undefined}>
          <span className="detalle-paso-icono" aria-hidden="true">{p.hecho ? <Check /> : <Circle />}</span>
          <span><strong>{p.titulo}</strong><small>{p.detalle}</small></span>
        </li>)}
      </ol>
      <dl className="detalle-datos">
        <div><dt>Cobrado en caja</dt><dd>Bs {bs(pago.montoBs)} · {hhmm(pago.creadoEn)}</dd></div>
        <div><dt>Recibido en banco</dt><dd>{mov ? `Bs ${bs(mov.importeBs)} · ${hhmm(mov.fechaTransaccion)}` : '—'}</dd></div>
        <div><dt>Diferencia</dt><dd className={tonoDif ? `dif-${tonoDif}` : undefined}>{diferenciaTexto(dif)}</dd></div>
        <div><dt>Diferencia de hora</dt><dd>{diffHora == null ? '—' : diffHora === 0 ? 'Misma hora' : `${Math.abs(diffHora)} min ${diffHora > 0 ? 'después' : 'antes'}`}</dd></div>
        <div><dt>Cómo se confirmó</dt><dd>{como}</dd></div>
      </dl>
      {resoluble && verificando && <div className="aprobacion-row-form detalle-verificar">
        <label>Referencia del pago<input type="text" maxLength={120} value={referencia} disabled={busy} autoFocus onChange={(e) => setReferencia(e.target.value)} placeholder="Número o comprobante del banco" /></label>
        <div className="aprobacion-row-actions"><button type="button" disabled={busy} onClick={() => { setVerificando(false); setReferencia('') }}>Cancelar</button><button type="button" className="primary-button" disabled={busy || !referencia.trim()} onClick={() => void correr(() => onVerificarManual(pago.ventaPagoId, referencia.trim()))}>Confirmar verificación</button></div>
      </div>}
    </div>
    <footer className="modal-actions detalle-pie">
      <button type="button" className="secondary-button" disabled={busy} onClick={() => onVerProductos(pago.ventaId)}>Ver productos</button>
      {resoluble && !verificando && <>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void correr(() => onRechazar(pago.ventaPagoId))}>Rechazar</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setVerificando(true)}>Verificar a mano</button>
        {fila.candidato && onVincularCandidato && <button type="button" className="primary-button" disabled={busy} onClick={() => void correr(() => onVincularCandidato(pago.ventaPagoId, fila.candidato!.id))}>Vincular</button>}
      </>}
      <button type="button" className="primary-button" disabled={busy} onClick={onClose}>Cerrar</button>
    </footer>
  </Modal>
}
