import { ArrowRight, Check, Repeat } from 'lucide-react'
import { useState } from 'react'
import type { CambioMetodoSolicitud } from '../../application/shared/models'
import { Modal } from '../../components/Modal'
import { cambioMetodoService } from '../../infrastructure/services'
import { ETIQUETA_METODO, MOTIVOS_CAMBIO, NOTA_RECHAZO_CAMBIO_MIN, hintUi } from '../../domain/cash/cambioMetodo'
import { metodoVisual } from './ui/iconosCaja'
import { Chip, PanelHeader } from './ui/PanelHeader'
import { EstadoVacioBandeja } from './SupervisionVistas'

const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })
const quien = (email?: string) => (email ? email.split('@')[0] : '—')
const errorMessage = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)
const nombreTicket = (c: CambioMetodoSolicitud) => c.numero ?? `Venta ${c.ventaId}`
const etiquetaMotivo = (c: CambioMetodoSolicitud) => MOTIVOS_CAMBIO.find((m) => m.id === c.motivoTipo)?.etiqueta ?? c.motivoTipo

/** Los que el banco respalda (chip verde): los únicos que entran en «Aprobar los N verificados». */
export const verificadosDe = (pendientes: CambioMetodoSolicitud[]) => pendientes.filter((c) => c.estado === 'SOLICITADA' && hintUi(c.bancoHint, hhmm).verificado)

function IconoMetodo({ metodo, tenue = false }: { metodo: CambioMetodoSolicitud['metodoAnterior']; tenue?: boolean }) {
  const v = metodoVisual(metodo)
  const Icono = v.icono
  return <span className="metodo-icono" style={{ background: v.bg, color: v.ink, opacity: tenue ? 0.6 : 1 }} aria-hidden="true"><Icono /></span>
}

/** Motivo del rechazo en un modal centrado y chico (nunca en la fila). */
function RechazoCambioModal({ cambio, onClose, onRechazado, notify }: { cambio: CambioMetodoSolicitud; onClose: () => void; onRechazado: () => void; notify: (m: string) => void }) {
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valida = nota.trim().length >= NOTA_RECHAZO_CAMBIO_MIN
  const confirmar = async () => {
    if (!valida || busy) return
    setBusy(true)
    setError('')
    try {
      await cambioMetodoService.rechazar(cambio.id, nota.trim())
      notify(`Cambio de método de ${nombreTicket(cambio)} rechazado`)
      onRechazado()
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'No se pudo rechazar la solicitud'))
      setBusy(false)
    }
  }
  return <Modal className="cash-dialog cambio-rechazo-dialog centrada" title="Rechazar cambio de método" subtitle={`${nombreTicket(cambio)} · ${ETIQUETA_METODO[cambio.metodoAnterior]} → ${ETIQUETA_METODO[cambio.metodoNuevo]} · Bs ${bs(cambio.montoBs)}`} onClose={() => { if (!busy) onClose() }} escapeToClose={!busy}>
    <div className="modal-body form-grid">
      <label className="full">Motivo del rechazo (obligatorio)
        <textarea rows={3} maxLength={300} value={nota} disabled={busy} autoFocus onChange={(e) => setNota(e.target.value)} placeholder="Qué le dices al cajero (mínimo 5 caracteres)" />
      </label>
      {error && <p role="alert" className="full cash-error">{error}</p>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="primary-button peligro" disabled={!valida || busy} onClick={() => void confirmar()}>{busy ? 'Rechazando…' : 'Confirmar rechazo'}</button></footer>
  </Modal>
}

/** Confirma y corre «Aprobar los N verificados»: de a uno, con avance, y se detiene en el primer error. */
function AprobarVerificadosModal({ verificados, onClose, onTerminado, notify }: { verificados: CambioMetodoSolicitud[]; onClose: () => void; onTerminado: () => void; notify: (m: string) => void }) {
  // La lista se congela al abrir: la bandeja se refresca mientras se aprueba y no debe mover el avance.
  const [lista] = useState(verificados)
  const [hechos, setHechos] = useState(0)
  const [corriendo, setCorriendo] = useState(false)
  const [error, setError] = useState('')
  const aprobar = async () => {
    if (corriendo) return
    setCorriendo(true)
    setError('')
    let aprobados = hechos
    for (const c of lista.slice(hechos)) {
      try {
        await cambioMetodoService.aprobar(c.id)
        aprobados += 1
        setHechos(aprobados)
      } catch (err) {
        setError(`${nombreTicket(c)}: ${errorMessage(err, 'no se pudo aprobar')}. Se detuvo; faltan ${lista.length - aprobados}.`)
        setCorriendo(false)
        onTerminado()
        return
      }
    }
    notify(`${aprobados} ${aprobados === 1 ? 'cambio de método aprobado' : 'cambios de método aprobados'}`)
    onTerminado()
    onClose()
  }
  return <Modal className="cash-dialog cambio-verificados-dialog centrada" title={`Aprobar ${lista.length} ${lista.length === 1 ? 'cambio verificado' : 'cambios verificados'}`} subtitle="Solo los que el banco respalda (QR encontrado o sin QR en banco). Se aprueban de a uno." onClose={() => { if (!corriendo) onClose() }} escapeToClose={!corriendo}>
    <div className="modal-body">
      <ul className="cambio-verificados-lista" aria-label="Cambios a aprobar">
        {lista.map((c, i) => <li key={c.id} className={i < hechos ? 'hecho' : undefined}>{i < hechos ? <Check aria-hidden="true" /> : <Repeat aria-hidden="true" />}<span><strong>{nombreTicket(c)}</strong> · {ETIQUETA_METODO[c.metodoAnterior]} → {ETIQUETA_METODO[c.metodoNuevo]}</span><b>Bs {bs(c.montoBs)}</b></li>)}
      </ul>
      {corriendo && <p role="status" className="cambio-progreso">Aprobando {Math.min(hechos + 1, lista.length)} de {lista.length}…</p>}
      {error && <p role="alert" className="cash-error">{error}</p>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary-button" disabled={corriendo} onClick={onClose}>{error ? 'Cerrar' : 'Cancelar'}</button><button type="button" className="primary-button" disabled={corriendo} onClick={() => void aprobar()}>{corriendo ? 'Aprobando…' : error ? 'Reintentar' : `Aprobar ${lista.length}`}</button></footer>
  </Modal>
}

function FilaCambio({ cambio: c, ocupado, onAprobar, onRechazar }: { cambio: CambioMetodoSolicitud; ocupado: boolean; onAprobar: () => void; onRechazar: () => void }) {
  const hint = hintUi(c.bancoHint, hhmm)
  const textoMotivo = `${etiquetaMotivo(c)}: ${c.detalle}`
  return <article className="cambio-fila" aria-label={`Cambio de método ${nombreTicket(c)}`}>
    <div className="cambio-celda-ticket"><strong>{nombreTicket(c)}</strong><small>{quien(c.solicitadoPor)} · {hhmm(c.solicitadoEn)}</small></div>
    <div className="cambio-celda-cambio" title={`${ETIQUETA_METODO[c.metodoAnterior]} → ${ETIQUETA_METODO[c.metodoNuevo]}`}>
      <IconoMetodo metodo={c.metodoAnterior} tenue /><s>{ETIQUETA_METODO[c.metodoAnterior]}</s><ArrowRight aria-hidden="true" /><IconoMetodo metodo={c.metodoNuevo} /><strong>{ETIQUETA_METODO[c.metodoNuevo]}</strong>
    </div>
    <p className="cambio-celda-motivo" title={textoMotivo}>{textoMotivo}</p>
    <b className="cambio-celda-monto">Bs {bs(c.montoBs)}</b>
    <div className="cambio-celda-banco"><Chip tono={hint.tono}>{hint.chip}</Chip><small>{hint.texto}</small></div>
    <div className="cambio-celda-acciones">
      <button type="button" disabled={ocupado} onClick={onRechazar}>Rechazar</button>
      <button type="button" className="aprobacion-aprobar" disabled={ocupado} onClick={onAprobar}><Check aria-hidden="true" /> {ocupado ? 'Aprobando…' : 'Aprobar'}</button>
    </div>
  </article>
}

/** Panel «Cambios de método de pago» de Supervisión: una fila por solicitud, aprobar en un clic y rechazo en modal. */
export function CambiosMetodoBandeja({ pendientes, notify, onResolved }: { pendientes: CambioMetodoSolicitud[]; notify: (message: string) => void; onResolved: () => void }) {
  const [aprobando, setAprobando] = useState<Set<string>>(() => new Set())
  const [rechazando, setRechazando] = useState<CambioMetodoSolicitud | null>(null)
  const [verificadosOpen, setVerificadosOpen] = useState(false)
  const verificados = verificadosDe(pendientes)

  const aprobar = async (c: CambioMetodoSolicitud) => {
    if (aprobando.has(c.id)) return
    setAprobando((s) => new Set(s).add(c.id))
    try {
      await cambioMetodoService.aprobar(c.id)
      notify(`Cambio de método aprobado — ${nombreTicket(c)}`)
    } catch (err) {
      notify(errorMessage(err, 'No se pudo aprobar la solicitud'))
    } finally {
      setAprobando((s) => { const n = new Set(s); n.delete(c.id); return n })
      onResolved()
    }
  }

  const accion = verificados.length > 0
    ? <button type="button" className="cambio-aprobar-verificados" onClick={() => setVerificadosOpen(true)}><Check aria-hidden="true" /> Aprobar los {verificados.length} verificados</button>
    : undefined

  return <section id="bandeja-cambios-metodo" className="cash-movements bandeja-aprobacion bandeja-cambios" aria-labelledby="bandeja-cambios-metodo-titulo">
    <PanelHeader
      id="bandeja-cambios-metodo-titulo"
      titulo={<><span className="header-icono-circulo" aria-hidden="true"><Repeat /></span>Cambios de método de pago</>}
      subtitulo="El cajero declaró un método y el cliente pagó con otro. Al aprobar, el cobro se mueve en el turno."
      accion={accion}
    >
      <Chip tono={pendientes.length ? 'info' : 'neutro'}>{pendientes.length}</Chip>
    </PanelHeader>
    {pendientes.length
      ? <div className="cambio-tabla" role="list">{pendientes.map((c) => <div role="listitem" key={c.id}><FilaCambio cambio={c} ocupado={aprobando.has(c.id)} onAprobar={() => void aprobar(c)} onRechazar={() => setRechazando(c)} /></div>)}</div>
      : <EstadoVacioBandeja texto="Sin cambios de método por revisar." />}
    {rechazando && <RechazoCambioModal cambio={rechazando} notify={notify} onClose={() => setRechazando(null)} onRechazado={onResolved} />}
    {verificadosOpen && <AprobarVerificadosModal verificados={verificados} notify={notify} onClose={() => setVerificadosOpen(false)} onTerminado={onResolved} />}
  </section>
}
