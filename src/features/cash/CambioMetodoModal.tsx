import { ArrowRight } from 'lucide-react'
import { useId, useState } from 'react'
import type { CambioMetodoMotivo, CambioMetodoSolicitudResultado, MetodoCambiable } from '../../application/shared/models'
import { Modal } from '../../components/Modal'
import { cambioMetodoService } from '../../infrastructure/services'
import { DETALLE_CAMBIO_MAX, DETALLE_CAMBIO_MIN, ETIQUETA_METODO, METODOS_CAMBIABLES, MOTIVOS_CAMBIO, metodoNuevoPorDefecto, motivoSugerido, notaEfectoCambio } from '../../domain/cash/cambioMetodo'
import { metodoVisual } from './ui/iconosCaja'

const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

export interface TicketCambioMetodo {
  ventaPagoId: string
  numero: string | null
  cliente?: string
  /** Hora del cobro. */
  creadoEn: string
  montoBs: number
  metodoActual: MetodoCambiable
}

function TarjetaMetodo({ etiqueta, metodo, montoBs, tachado = false, destacada = false }: { etiqueta: string; metodo: MetodoCambiable; montoBs: number; tachado?: boolean; destacada?: boolean }) {
  const v = metodoVisual(metodo)
  const Icono = v.icono
  return <div className={`cambio-tarjeta${destacada ? ' destacada' : ''}`}>
    <span className="cambio-tarjeta-etiqueta">{etiqueta}</span>
    <span className="cambio-tarjeta-metodo">
      <span className="metodo-icono grande" style={{ background: v.bg, color: v.ink }} aria-hidden="true"><Icono /></span>
      <strong className={tachado ? 'tachado' : undefined}>{ETIQUETA_METODO[metodo]}</strong>
    </span>
    <b>Bs {bs(montoBs)}</b>
  </div>
}

/**
 * Solicitud de cambio de método de pago (modal centrado, nunca panel lateral). El efecto sobre el cajón se
 * explica solo con la diferencia en Bs: nunca se muestra el efectivo esperado (conteo ciego).
 */
export function CambioMetodoModal({ ticket, notify, onClose, onSent }: { ticket: TicketCambioMetodo; notify: (message: string) => void; onClose: () => void; onSent: (r: CambioMetodoSolicitudResultado) => void }) {
  const [nuevo, setNuevo] = useState<MetodoCambiable>(() => metodoNuevoPorDefecto(ticket.metodoActual))
  const [motivoElegido, setMotivoElegido] = useState<CambioMetodoMotivo | null>(null)
  const [detalle, setDetalle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const detalleId = useId()

  // Mientras no elija a mano, el motivo sigue la dirección del cambio (Efectivo ↔ QR).
  const motivo = motivoElegido ?? motivoSugerido(ticket.metodoActual, nuevo)
  const largo = detalle.trim().length
  const valido = !!motivo && largo >= DETALLE_CAMBIO_MIN && largo <= DETALLE_CAMBIO_MAX

  const enviar = async () => {
    if (!valido || busy || !motivo) return
    setBusy(true)
    setError('')
    try {
      const r = await cambioMetodoService.solicitar({ ventaPagoId: ticket.ventaPagoId, metodoNuevo: nuevo, motivoTipo: motivo, detalle: detalle.trim() })
      notify(`Solicitud enviada — ${r.numero ?? ticket.numero ?? 'ticket'}`)
      onSent(r)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud')
      setBusy(false)
    }
  }

  return <Modal className="cash-dialog cambio-metodo-dialog centrada" title="Cambiar método de pago" subtitle={`${ticket.numero ?? 'Ticket'} · ${ticket.cliente ?? 'Mostrador'} · cobrado hoy ${hhmm(ticket.creadoEn)}`} onClose={() => { if (!busy) onClose() }} escapeToClose={!busy}>
    <div className="modal-body cambio-metodo-cuerpo">
      <div className="cambio-comparacion" aria-live="polite">
        <TarjetaMetodo etiqueta="DECLARADO" metodo={ticket.metodoActual} montoBs={ticket.montoBs} tachado />
        <ArrowRight className="cambio-flecha" aria-hidden="true" />
        <TarjetaMetodo etiqueta="PAGÓ REALMENTE" metodo={nuevo} montoBs={ticket.montoBs} destacada />
      </div>

      <fieldset className="cambio-grupo" disabled={busy}>
        <legend>¿Cómo pagó el cliente?</legend>
        <div className="cambio-metodos">
          {METODOS_CAMBIABLES.map((m) => {
            const v = metodoVisual(m)
            const Icono = v.icono
            const actual = m === ticket.metodoActual
            return <button key={m} type="button" className="cambio-metodo-boton" aria-pressed={nuevo === m} disabled={actual} title={actual ? 'Es el método con el que se declaró' : undefined} onClick={() => setNuevo(m)}>
              <Icono aria-hidden="true" />{ETIQUETA_METODO[m]}
            </button>
          })}
        </div>
      </fieldset>

      <fieldset className="cambio-grupo" disabled={busy}>
        <legend>Motivo</legend>
        <div className="cambio-motivos">
          {MOTIVOS_CAMBIO.map((m) => <button key={m.id} type="button" className="cambio-motivo" aria-pressed={motivo === m.id} onClick={() => setMotivoElegido(m.id)}>{m.etiqueta}</button>)}
        </div>
      </fieldset>

      <div className="cambio-detalle">
        <label htmlFor={detalleId}>Detalle (obligatorio)</label>
        <textarea id={detalleId} rows={3} maxLength={DETALLE_CAMBIO_MAX} value={detalle} disabled={busy} onChange={(e) => setDetalle(e.target.value)} placeholder="Qué pasó y cómo pagó el cliente (mínimo 10 caracteres)" />
        <small className={largo > 0 && largo < DETALLE_CAMBIO_MIN ? 'corto' : undefined}>{largo}/{DETALLE_CAMBIO_MAX}{largo < DETALLE_CAMBIO_MIN ? ` · faltan ${DETALLE_CAMBIO_MIN - largo}` : ''}</small>
      </div>

      <p className="cambio-efecto" role="note">{notaEfectoCambio(ticket.metodoActual, nuevo, ticket.montoBs)}</p>
      {error && <p role="alert" className="cash-error">{error}</p>}
    </div>
    <footer className="modal-actions cambio-pie">
      <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button>
      <button type="button" className="primary-button cambio-enviar" disabled={!valido || busy} onClick={() => void enviar()}>{busy ? 'Enviando…' : 'Enviar solicitud'}</button>
    </footer>
  </Modal>
}
