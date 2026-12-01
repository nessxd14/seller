import { useState } from 'react'
import { anulacionService } from '../../infrastructure/services'
import type { AnulacionSolicitud } from '../../application/shared/models'
import { badgeDevolucion, explicarDevolucion, MOTIVO_ANULACION_MIN, mensajeAnulacion } from '../../domain/sales/anulacion'
import { VentaDetalleModal } from './VentaDetalleModal'
import { TIPOS_CAJA, metodoVisual } from './ui/iconosCaja'
import { TipoIcono } from './ui/CajaIconos'
import { Chip, PanelHeader } from './ui/PanelHeader'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fechaCorta = (iso: string) => new Date(iso).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })
const horaCorta = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })
const quien = (email?: string) => (email ? email.split('@')[0] : '—')
const errorMessage = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

const ESTADO_CHIP: Record<AnulacionSolicitud['estado'], string> = { SOLICITADA: 'Pendiente', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada', RETIRADA: 'Retirada' }
const TONO_ESTADO: Record<AnulacionSolicitud['estado'], 'warn' | 'ok' | 'danger' | 'neutro'> = { SOLICITADA: 'warn', APROBADA: 'ok', RECHAZADA: 'danger', RETIRADA: 'neutro' }

/** Métodos con los que se devuelve, si la base los informó en `reintegroDetalle`; si no, no se inventa ninguno. */
function metodosDeDevolucion(detalle: unknown): string {
  if (!Array.isArray(detalle)) return ''
  const etiquetas = detalle
    .map((d) => (d && typeof d === 'object' && 'metodo' in d && typeof d.metodo === 'string' ? metodoVisual(d.metodo).label : ''))
    .filter(Boolean)
  return [...new Set(etiquetas)].join(' + ')
}

/**
 * Bandeja de revisión (solo Ness / gerente, dentro de Supervisión). Los datos los carga el panel con su
 * propio ciclo de refresco (useCashRefresh); aquí solo se resuelve y se avisa con `onResolved`.
 */
export function SolicitudesAnulacionBandeja({ pendientes, resueltas, notify, onResolved }: { pendientes: AnulacionSolicitud[]; resueltas: AnulacionSolicitud[]; notify: (message: string) => void; onResolved: () => void }) {
  const [detalleVentaId, setDetalleVentaId] = useState<string | null>(null)
  return <section id="bandeja-anulaciones" className="cash-movements bandeja-aprobacion bandeja-anulaciones" aria-labelledby="bandeja-anulaciones-titulo">
    <PanelHeader
      id="bandeja-anulaciones-titulo"
      marca="var(--cash-danger)"
      titulo="Solicitudes de anulación"
      subtitulo="Tickets que un cajero pide anular. Al aprobar se anula la venta y se devuelve el dinero según el turno del cobro."
    >
      <span className="anulacion-contador" aria-label={`${pendientes.length} pendientes`}>{pendientes.length}</span>
    </PanelHeader>
    {pendientes.length
      ? pendientes.map((s) => <SolicitudRevisionRow key={s.id} solicitud={s} notify={notify} onResolved={onResolved} onVerProductos={() => setDetalleVentaId(s.ventaId)} />)
      : <p className="anulacion-vacia" role="status">Sin solicitudes por revisar</p>}
    {resueltas.length > 0 && <details className="anulacion-resueltas">
      <summary>Resueltas recientes ({resueltas.length})</summary>
      <table>
        <thead><tr><th scope="col">Ticket</th><th scope="col">Estado</th><th scope="col">Motivo / nota</th><th scope="col">Resolvió</th><th scope="col" className="num">Monto</th></tr></thead>
        <tbody>
          {resueltas.map((s) => <tr key={s.id}>
            <td><strong>{s.numero ?? `Venta ${s.ventaId}`}</strong></td>
            <td><Chip tono={TONO_ESTADO[s.estado]} className={`anulacion-chip ${s.estado.toLowerCase()}`}>{ESTADO_CHIP[s.estado]}</Chip></td>
            <td className="truncar" title={s.notaResolucion || s.motivo}>{s.notaResolucion || s.motivo}</td>
            <td>{s.resueltaPor ? `${quien(s.resueltaPor)}${s.resueltaEn ? ` · ${horaCorta(s.resueltaEn)}` : ''}` : '—'}</td>
            <td className="num">Bs {bs(s.total)}</td>
          </tr>)}
        </tbody>
      </table>
    </details>}
    {detalleVentaId && <VentaDetalleModal key={detalleVentaId} id={detalleVentaId} notify={notify} onChanged={onResolved} onClose={() => setDetalleVentaId(null)} />}
  </section>
}

/** Tarjeta de revisión: texto a la izquierda, importes a la derecha y pie de acciones. */
function SolicitudRevisionRow({ solicitud: s, notify, onResolved, onVerProductos }: { solicitud: AnulacionSolicitud; notify: (message: string) => void; onResolved: () => void; onVerProductos: () => void }) {
  const [modo, setModo] = useState<'aprobar' | 'rechazar' | null>(null)
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const badge = badgeDevolucion(s)
  const notaValida = modo === 'aprobar' || nota.trim().length >= MOTIVO_ANULACION_MIN
  const metodos = metodosDeDevolucion(s.reintegroDetalle)
  const fueraDeArqueo = badge.tipo === 'fuera-de-arqueo'

  const cerrar = () => { setModo(null); setNota(''); setError('') }
  const confirmar = async () => {
    if (!modo || busy || !notaValida) return
    setBusy(true)
    setError('')
    try {
      if (modo === 'aprobar') {
        const resultado = await anulacionService.aprobar(s.id, nota.trim() || undefined)
        notify(mensajeAnulacion(s.numero, { tipo: 'anulada', resultado }))
      } else {
        await anulacionService.rechazar(s.id, nota.trim())
        notify(`Solicitud de ${s.numero ?? `venta ${s.ventaId}`} rechazada`)
      }
      onResolved()
    } catch (err) {
      setError(errorMessage(err, 'No se pudo resolver la solicitud'))
      setBusy(false)
    }
  }

  return <article className={`anulacion-card${modo ? ' resolviendo' : ''}`} aria-label={`Solicitud de anulación ${s.numero ?? s.ventaId}`}>
    <div className="anulacion-card-cuerpo">
      <div className="anulacion-card-texto">
        <div className="anulacion-card-titulo">
          <strong>{s.numero ?? `Venta ${s.ventaId}`} · {s.cliente ?? 'Cliente de mostrador'}</strong>
          <span className={`anulacion-badge ${badge.tipo}`}>{badge.texto}</span>
        </div>
        <p className="anulacion-card-meta">Pidió <b>{quien(s.solicitadaPor)}</b> · {fechaCorta(s.solicitadaEn)}{s.sesionCobroId ? ` · cobrado en turno #${s.sesionCobroId} (${s.sesionCobroAbierta ? 'abierto' : 'cerrado'})` : ''}</p>
        <div className="anulacion-motivo"><span>MOTIVO</span><p>{s.motivo}</p></div>
      </div>
      <dl className="anulacion-card-importes">
        <div><dt>Total del ticket</dt><dd className="total">Bs {bs(s.total)}</dd></div>
        <div><dt>A devolver{metodos ? ` (${metodos})` : ''}</dt><dd className="devolver">{s.cobrado > 0 ? `− Bs ${bs(s.cobrado)}` : '—'}</dd></div>
      </dl>
    </div>
    {modo
      ? <div className="anulacion-card-form">
        {modo === 'aprobar' && <p className={`anular-venta-refund ${fueraDeArqueo ? 'ambar' : 'azul'}`} role="note">{explicarDevolucion(s, true)}</p>}
        <label>{modo === 'aprobar' ? 'Nota (opcional)' : 'Motivo del rechazo (obligatorio)'}
          <input type="text" maxLength={300} value={nota} disabled={busy} autoFocus onChange={(e) => setNota(e.target.value)} placeholder={modo === 'aprobar' ? 'Comentario para el cajero' : 'Por qué no se anula'} />
        </label>
        {error && <p role="alert" className="cash-error">{error}</p>}
        <div className="aprobacion-row-actions">
          <button type="button" disabled={busy} onClick={cerrar}>Cancelar</button>
          <button type="button" className={modo === 'aprobar' ? 'primary-button' : 'aprobacion-rechazar'} disabled={busy || !notaValida} onClick={() => void confirmar()}>{modo === 'aprobar' ? 'Confirmar anulación' : 'Confirmar rechazo'}</button>
        </div>
      </div>
      : <footer className="anulacion-card-pie">
        <button type="button" className="anulacion-ver" onClick={onVerProductos}>Ver productos</button>
        <div>
          <button type="button" className="anulacion-rechazar-btn" onClick={() => setModo('rechazar')}>Rechazar</button>
          <button type="button" className="primary-button" onClick={() => setModo('aprobar')}>Aprobar anulación</button>
        </div>
      </footer>}
  </article>
}

/** "Mis solicitudes" del cajero: tarjetas compactas con el estado de cada pedido y retiro de los pendientes. Oculto si no hay ninguna. */
export function MisSolicitudesAnulacion({ solicitudes, notify, onChanged }: { solicitudes: AnulacionSolicitud[]; notify: (message: string) => void; onChanged: () => void }) {
  const [retirandoId, setRetirandoId] = useState<string | null>(null)
  if (!solicitudes.length) return null
  const retirar = async (s: AnulacionSolicitud) => {
    if (retirandoId) return
    setRetirandoId(s.id)
    try {
      await anulacionService.retirar(s.id)
      notify('Solicitud de anulación retirada')
      onChanged()
    } catch (err) {
      notify(errorMessage(err, 'No se pudo retirar la solicitud'))
    } finally {
      setRetirandoId(null)
    }
  }
  const detalle = (s: AnulacionSolicitud) => {
    if (s.estado === 'APROBADA') return `Aprobada por ${quien(s.resueltaPor)}${s.resueltaEn ? ` ${horaCorta(s.resueltaEn)}` : ''}${s.notaResolucion ? ` · ${s.notaResolucion}` : ''}`
    if (s.estado === 'RECHAZADA') return `“${s.motivo}”${s.notaResolucion ? ` · Rechazo: ${s.notaResolucion}` : ''}`
    return `“${s.motivo}”`
  }
  return <section className="cash-movements mis-anulaciones" aria-labelledby="mis-anulaciones-titulo">
    <PanelHeader id="mis-anulaciones-titulo" titulo="Mis solicitudes de anulación" />
    <ul>
      {solicitudes.map((s) => <li key={s.id} className="solicitud-compacta">
        <TipoIcono tipo="ANULACION" tamano={28} />
        <div className="solicitud-compacta-texto">
          <span><strong>{s.numero ?? `Venta ${s.ventaId}`}</strong> · {TIPOS_CAJA.ANULACION.label} <Chip tono={TONO_ESTADO[s.estado]} className={`anulacion-chip ${s.estado.toLowerCase()}`}>{ESTADO_CHIP[s.estado]}</Chip></span>
          <small title={detalle(s)}>{fechaCorta(s.solicitadaEn)} · {detalle(s)}</small>
        </div>
        <div className="solicitud-compacta-monto">
          <b>Bs {bs(s.total)}</b>
          {s.estado === 'SOLICITADA' && <button type="button" className="aprobacion-link" disabled={retirandoId === s.id} onClick={() => void retirar(s)}>Retirar</button>}
        </div>
      </li>)}
    </ul>
  </section>
}
