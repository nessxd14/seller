import { ArrowLeftRight, ArrowRight, Clock, PackageCheck, Plus, Printer, RotateCcw, Truck, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { fechaFmt, fmtQty, mmss, motivoLabel, nombreSucursal, sucursalLabel } from './transferFormat'
import { useTransferForm, type TransferFormProps } from './useTransferForm'
import type { TransferDispatchLine, TransferEstado, TransferMotivo, TransferRecord } from '../../application/shared/models'
import type { AuthSession } from '../../application/auth/AuthSessionProvider'
import { cantidadDevolucion, diasEnTransito, estadoLineaTraslado, mensajeErrorTraslado, pendienteTraslado, puedeDespacharTraslado, puedeSolicitarTraslado, recibibleTraslado, sucursalPermiteTraslado } from '../../domain/sales/transfers'
import { transferService, productRepository } from '../../infrastructure/services'
import type { CartItem } from '../../types'
import { FeatureShell, FeatureState, FeatureToolbar } from '../shared/FeatureShell'
import { SellerTray, SellerTrayOptions, SellerTrayPreview, SellerTrayRow } from '../shared/SellerTray'
import { useTraySelection } from '../shared/useTraySelection'
import { coincideBusqueda } from '../../domain/customers/textSearch'
import { Modal } from '../../components/Modal'
import { usePos } from '../../context/PosContext'
import { NumberField } from '../../components/NumberField'
import { TrasladoExportable } from '../../components/TrasladoExportable'
import { TrasladoQr } from '../../components/TrasladoQr'
import { matchesNumero } from '../../domain/documents/matchesNumero'

// Exportados (Brief S8): TrasladoExportable e InicioPiso los reusan tal cual — viven en transferFormat.
export { fechaFmt, fmtQty, motivoLabel, sucursalLabel }

export interface PendingTransferRequest {
  productId: string
  productName: string
  productSku: string
  quantity: number
}

type FiltroTraslados = 'todos' | 'solicitado' | 'transito' | 'cerrados'

/** Lo que la bandeja del kit necesita de la página: traslados filtrados y las acciones de siempre. */
export interface BandejaTraslados {
  traslados: TransferRecord[]
  total: number
  estado: 'loading' | 'ready' | 'error'
  seleccionado?: TransferRecord
  seleccionar: (id: string) => void
  query: string
  setQuery: (value: string) => void
  filtro: FiltroTraslados
  setFiltro: (value: FiltroTraslados) => void
  /** Reloj de la cuenta para revertir. */
  ahora: number
  error: string
  ocupado: boolean
  actualizar: () => void
  /** undefined = este usuario no puede solicitar traslados. */
  nuevo?: () => void
  abrir: (transfer: TransferRecord) => void
}

export function TransfersPage({ notify, session, initialRequest = null, onInitialRequestConsumed, onRegistrarDevolucion, Bandeja, Editor = CreateTransferModal }: {
  Bandeja?: ComponentType<{ bandeja: BandejaTraslados }>
  Editor?: ComponentType<TransferFormProps>
  session?: AuthSession | null
  notify: (message: string) => void
  initialRequest?: PendingTransferRequest | null
  onInitialRequestConsumed?: () => void
  // Brief K: "Registrar devolución" abre el carrito en modo traslado — la navegación de
  // vuelta a la pestaña Venta vive en PosPage, no acá (mismo patrón que onOpenDraftOrder).
  onRegistrarDevolucion?: () => void
}) {
  const { loadTrasladoDraft } = usePos()
  const [transfers, setTransfers] = useState<TransferRecord[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<TransferRecord | null>(null)
  const [creating, setCreating] = useState(false)
  const [creationRequest, setCreationRequest] = useState(initialRequest)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mutation = useRef(false)
  const [relatedId, setRelatedId] = useState<string | null>(null)
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'solicitado' | 'transito' | 'cerrados'>('todos')
  // Contador mm:ss en vivo. `now` (no Date.now() inline en el render — la regla de pureza
  // de hooks lo rechaza) se actualiza cada segundo mientras haya algo EN_TRANSITO con
  // reversible_hasta futuro visible en pantalla.
  const [now, setNow] = useState(() => Date.now())

  const load = () => { setStatus('loading'); return transferService.list().then((items) => { setTransfers(items); setStatus('ready') }).catch(() => setStatus('error')) }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch on mount, not a derived-state sync
    void load()
  }, [])

  useEffect(() => {
    const hasLiveCountdown = transfers.some((t) => t.estado === 'EN_TRANSITO' && t.reversibleHasta && new Date(t.reversibleHasta).getTime() > now)
    if (!hasLiveCountdown) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` deliberately excluded: re-evaluating hasLiveCountdown every tick would tear down and rebuild the interval every second
  }, [transfers])

  // Cart -> Traslados handoff (Brief J item 1.2): opens the create form pre-filled with the
  // shortfall line, mirroring QuotationsPage's initialDraft/onInitialDraftConsumed pattern.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs an external pending request (from CartPanel) into local UI state, then immediately notifies the parent to clear it
    if (initialRequest) { setCreationRequest(initialRequest); setCreating(true); onInitialRequestConsumed?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRequest])

  const filteredTransfers = useMemo(() => transfers.filter((t) => {
    const grupo = t.estado === 'SOLICITADO' ? 'solicitado' : t.estado === 'EN_TRANSITO' ? 'transito' : 'cerrados'
    if (filtroEstado !== 'todos' && grupo !== filtroEstado) return false
    return matchesNumero(t.numero, query) || coincideBusqueda(
      [t.referencia, sucursalLabel[t.sucursalOrigenId], sucursalLabel[t.sucursalDestinoId], motivoLabel[t.motivo], t.solicitadoPor].filter(Boolean).join(' '), query)
  }), [transfers, query, filtroEstado])
  const seleccion = useTraySelection(filteredTransfers)
  const ficha = seleccion.active
  const restante = ficha?.reversibleHasta ? new Date(ficha.reversibleHasta).getTime() - now : 0

  const openTransfer = async (transfer: TransferRecord) => {
    try {
      const current = await transferService.getById(transfer.id)
      if (!current) throw new Error('La solicitud de traslado ya no está disponible')
      setSelected(current)
      setError(''); setRelatedId(null)
    } catch (error) {
      notify(mensajeErrorTraslado(error, 'No se pudo cargar el traslado completo'))
    }
  }

  const runMutation = async (action: () => Promise<void>) => {
    if (mutation.current) return
    mutation.current = true; setBusy(true); setError('')
    try { await action() } catch (e) { setError(mensajeErrorTraslado(e, 'No se pudo completar la operación')) }
    finally { mutation.current = false; setBusy(false) }
  }
  const dispatchTransfer = async (transfer: TransferRecord, lines: TransferDispatchLine[]) => {
    const updated = await transferService.dispatch(transfer.id, lines)
    setSelected(updated)
    setRelatedId(updated.resultadoDespacho?.tanda_faltante_id != null ? String(updated.resultadoDespacho.tanda_faltante_id) : null)
    await load()
    notify(updated.estado === 'EN_TRANSITO' ? `${updated.numero}: salida registrada; revisa el resumen` : `${updated.numero}: no salió mercadería; revisa el resultado`)
  }

  const revertTransfer = async (transfer: TransferRecord) => {
    if (!confirm(`¿Revertir ${transfer.numero}? El stock vuelve a su ubicación de origen.`)) return
    const updated = await transferService.revert(transfer.id)
    setSelected(updated)
    await load()
    notify(`${updated.numero} revertido`)
  }

  // Brief K: fuera de ventana (o ya RECIBIDO) revertir_traslado rechaza — el camino es una
  // devolución nueva Tienda -> Almacén, precargada con lo que efectivamente salió/llegó.
  const registrarDevolucion = async (transfer: TransferRecord) => {
    const items = await Promise.all(transfer.lines.filter((l) => cantidadDevolucion(l) > 0).map(async (line): Promise<CartItem | null> => {
      const product = await productRepository.getById(line.productId)
      if (!product) throw new Error(`No se puede preparar la devolución: falta el producto ${line.name}`)
      const cantidadBase = cantidadDevolucion(line)
      const factor = line.presentacionId != null && line.cantidadPresentacion ? line.cantidadBase / line.cantidadPresentacion : 1
      return {
        ...product,
        cantidad: factor !== 0 ? cantidadBase / factor : cantidadBase,
        precioAplicado: 0,
        descuento: 0,
        ubicacion: transfer.sucursalDestinoId === 1 ? 'Almacén' : 'Tienda',
        observacion: '',
        motivoPrecio: '',
        presentacionId: line.presentacionId,
        presentacionNombre: line.presentacionNombre,
        factorUnidadBase: line.presentacionId != null ? factor : undefined,
      }
    }))
    const cart = items.filter((item): item is CartItem => item !== null)
    if (!cart.length) { notify('No se pudo precargar el carrito — los productos ya no existen'); return }
    loadTrasladoDraft({ cart, trasladoMotivo: 'DEVOLUCION', trasladoOrigenId: transfer.sucursalDestinoId, trasladoDestinoId: transfer.sucursalOrigenId })
    setSelected(null)
    onRegistrarDevolucion?.()
    notify('Carrito de devolución abierto con la dirección inversa y las cantidades entregadas')
  }

  const receiveTransfer = async (transfer: TransferRecord, lines: null | Array<{ lineaId: string; cantidadBase: number }>) => {
    if (!confirm('¿Confirmas que comprobaste físicamente los productos y las cantidades recibidas?')) return
    const updated = await transferService.receive(transfer.id, lines)
    setSelected(updated)
    await load()
    notify('Recepción registrada')
  }

  const recoverTransfer = async (transfer: TransferRecord) => {
    if (!confirm('¿Crear una nueva solicitud con las líneas que nunca salieron? Esta acción no mueve stock ni confirma una recepción.')) return
    const result = await transferService.recover(transfer.id)
    const current = await transferService.getById(transfer.id)
    if (current) setSelected(current)
    setRelatedId(result.tandaFaltanteId ?? null)
    await load()
    notify(`${result.recuperadas} líneas recuperadas en una solicitud pendiente`)
  }
  const openRelated = async (id: string) => {
    const t = await transferService.getById(id)
    if (!t) throw new Error('No se encontró la tanda relacionada')
    setSelected(t); setRelatedId(null); setError('')
  }

  // Detalle y solicitud nueva: los mismos con las dos bandejas.
  const modales = <>
    {selected && (
      <TransferDetailPanel
        key={`${selected.id}:${selected.estado}:${selected.lines.map((l) => l.estado).join(',')}`}
        transfer={selected}
        session={session} busy={busy} error={error} relatedId={relatedId}
        childrenTransfers={transfers.filter((t) => t.tandaDeId === selected.id)}
        onClose={() => { if (!busy) { setSelected(null); setError(''); setRelatedId(null) } }}
        onDispatch={(lines) => void runMutation(() => dispatchTransfer(selected, lines))}
        onRevert={() => void runMutation(() => revertTransfer(selected))}
        onRegistrarDevolucion={onRegistrarDevolucion ? () => void runMutation(() => registrarDevolucion(selected)) : undefined}
        onReceive={(lines) => void runMutation(() => receiveTransfer(selected, lines))}
        onRecover={() => void runMutation(() => recoverTransfer(selected))}
        onRelated={(id) => void runMutation(() => openRelated(id))}
      />
    )}
    {creating && (
      <Editor
        initialRequest={creationRequest}
        session={session}
        onClose={() => { setCreating(false); setCreationRequest(null) }}
        onCreated={async () => { setCreating(false); setCreationRequest(null); await load(); notify('Solicitud de traslado creada') }}
      />
    )}
  </>

  if (Bandeja) return <>
    <Bandeja bandeja={{
      traslados: filteredTransfers, total: transfers.length, estado: status, seleccionado: ficha,
      seleccionar: (id) => { const transfer = filteredTransfers.find((item) => item.id === id); if (transfer) seleccion.select(transfer) },
      query, setQuery, filtro: filtroEstado, setFiltro: setFiltroEstado, ahora: now,
      error: selected ? '' : error, ocupado: busy, actualizar: () => { setError(''); void load() },
      nuevo: puedeSolicitarTraslado(session) ? () => setCreating(true) : undefined,
      abrir: (transfer) => void openTransfer(transfer),
    }} />
    {modales}
  </>

  return <FeatureShell className="transfers-workspace" eyebrow="LOGÍSTICA" title="Traslados" subtitle="Solicita mercadería y sigue el despacho y la recepción entre ubicaciones."
    action={<div className="traslado-toolbar seller-tray-hero">
      <button className="secondary-button" disabled={busy} onClick={() => { setError(''); void load() }}>Actualizar</button>
      {puedeSolicitarTraslado(session) && <button className="primary-button" onClick={() => setCreating(true)}><Plus /> Nueva solicitud</button>}
    </div>}>
    {error && !selected && <p role="alert" className="line-stock-error">{error}</p>}
    <div className="seller-tray-layout">
      <SellerTray title="Solicitudes" icon={ArrowLeftRight} count={status === 'ready' ? `${filteredTransfers.length} ${filteredTransfers.length === 1 ? 'resultado' : 'resultados'}` : undefined}
        filters={<FeatureToolbar query={query} onQuery={setQuery} placeholder="Número, asunto, ubicación o solicitante">
          <SellerTrayOptions label="Estado del traslado" value={filtroEstado}
            options={[['todos', 'Todos'], ['solicitado', 'Por despachar'], ['transito', 'En tránsito'], ['cerrados', 'Cerrados']]} onChange={setFiltroEstado} />
        </FeatureToolbar>}>
        {status === 'loading' ? <FeatureState type="skeleton" text="Cargando traslados" /> : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar los traslados" />
          : !filteredTransfers.length ? <FeatureState type={transfers.length ? 'no-results' : 'empty'} text={transfers.length ? 'No hay traslados con esos filtros' : 'No hay solicitudes de traslado'} />
            : <ul className="seller-tray-list">{filteredTransfers.map((t) => <SellerTrayRow key={t.id} icon={ArrowLeftRight}
              title={t.referencia || motivoLabel[t.motivo]} secondary={`${t.numero} · ${nombreSucursal(t.sucursalOrigenId)} → ${nombreSucursal(t.sucursalDestinoId)}`}
              selected={ficha?.id === t.id} onSelect={() => seleccion.select(t)}
              trailing={<><EstadoBadge estado={t.estado} />{t.lines.length > 0 && <small>{t.lines.length} {t.lines.length === 1 ? 'línea' : 'líneas'}</small>}</>} />)}</ul>}
      </SellerTray>
      <SellerTrayPreview title="Detalle del traslado" icon={ArrowLeftRight} mobileOpen={seleccion.mobileOpen} onClose={seleccion.close}
        state={ficha && <EstadoBadge estado={ficha.estado} />}
        actions={ficha && <button type="button" className="primary-button" onClick={() => void openTransfer(ficha)}><ArrowRight aria-hidden /> Abrir traslado</button>}>
        {ficha ? <>
          <div className="seller-preview-identity"><p>{ficha.numero} · {motivoLabel[ficha.motivo]}</p><h3>{ficha.referencia || motivoLabel[ficha.motivo]}</h3></div>
          <div className="seller-transfer-route">
            <dl><div><dt>Origen</dt><dd>{nombreSucursal(ficha.sucursalOrigenId)}</dd></div></dl><ArrowRight size={15} aria-hidden />
            <dl><div><dt>Destino</dt><dd>{nombreSucursal(ficha.sucursalDestinoId)}</dd></div></dl>
          </div>
          {ficha.lines.length > 0 && <section><h4>Productos · {ficha.lines.length}</h4><ul className="seller-preview-line-list">
            {ficha.lines.map((linea) => <li key={linea.id}><span><strong>{linea.name}</strong><small>{linea.sku}</small></span><strong>{fmtQty(linea.cantidadPresentacion ?? linea.cantidadBase)} {linea.presentacionNombre ?? 'uds.'}</strong></li>)}
          </ul></section>}
          <section><h4>Seguimiento</h4><dl className="seller-preview-meta">
            <div><dt>Solicitud registrada</dt><dd>{fechaFmt(ficha.solicitadoEn)}</dd></div>
            {ficha.solicitadoPor && <div><dt>Solicitado por</dt><dd>{ficha.solicitadoPor}</dd></div>}
            {ficha.tandaDeId && <div><dt>Faltante de traslado #{ficha.tandaDeId}</dt><dd>Tanda {ficha.numeroTanda}</dd></div>}
          </dl>
          {ficha.estado === 'EN_TRANSITO' && restante > 0 && <p>{mmss(restante)} para revertir el despacho.</p>}
          {diasEnTransito(ficha, now) > 0 && <p>{diasEnTransito(ficha, now)} días sin recepción registrada.</p>}</section>
        </> : <p>Selecciona una solicitud para ver su recorrido.</p>}
      </SellerTrayPreview>
    </div>
    {modales}
  </FeatureShell>
}

function EstadoBadge({ estado }: { estado: TransferEstado }) {
  // Brief K: reusa la convención de colores de PedidosApp.jsx (WMS) — mismo significado
  // semántico, trasladado a las clases de este proyecto (sin Tailwind acá).
  const cls = estado === 'SOLICITADO' ? 'solicitado' : estado === 'EN_TRANSITO' ? 'en-transito' : estado === 'RECIBIDO' ? 'recibido' : 'cerrado'
  const label = estado === 'SOLICITADO' ? 'Por despachar' : estado === 'EN_TRANSITO' ? 'En tránsito' : estado === 'RECIBIDO' ? 'Recibido' : estado === 'RECHAZADO' ? 'Rechazado' : 'Cancelado'
  return <span className={`traslado-badge traslado-badge-${cls}`}>{label}</span>
}

function TransferDetailPanel({ transfer, session, busy, error, relatedId, childrenTransfers, onClose, onDispatch, onRevert, onRegistrarDevolucion, onReceive, onRecover, onRelated }: {
  transfer: TransferRecord
  session?: AuthSession | null
  busy: boolean
  error: string
  relatedId: string | null
  childrenTransfers: TransferRecord[]
  onClose: () => void
  onDispatch: (lines: TransferDispatchLine[]) => void
  onRevert: () => void
  onRegistrarDevolucion?: () => void
  onReceive: (lines: null | Array<{ lineaId: string; cantidadBase: number }>) => void
  onRecover: () => void
  onRelated: (id: string) => void
}) {
  const [receivedByLine, setReceivedByLine] = useState<Record<string, number>>(() =>
    Object.fromEntries(transfer.lines.map((line) => [line.id, line.cantidadDespachada ?? line.cantidadBase])))
  const [now, setNow] = useState(() => Date.now())
  const [printing, setPrinting] = useState(false)
  const [dispatchByLine, setDispatchByLine] = useState<Record<string, number>>(() => Object.fromEntries(transfer.lines.map((l) => [l.id, l.cantidadBase])))
  const [actions, setActions] = useState<Record<string, TransferDispatchLine['accion']>>({})
  const almacen = puedeDespacharTraslado(session) && sucursalPermiteTraslado(session, transfer.sucursalOrigenId)
  const sinSalida = transfer.lines.filter(pendienteTraslado)
  const legacy = transfer.estado !== 'SOLICITADO' && sinSalida.length > 0
  const canDispatch = transfer.estado === 'SOLICITADO' && almacen
  const canReceive = transfer.estado === 'EN_TRANSITO' && puedeSolicitarTraslado(session) && sucursalPermiteTraslado(session, transfer.sucursalDestinoId) && !legacy
  const resultado = transfer.resultadoDespacho
  const invalidDispatch = sinSalida.some((l) => (actions[l.id] ?? 'DESPACHAR') === 'DESPACHAR' && (!Number.isFinite(dispatchByLine[l.id]) || dispatchByLine[l.id] <= 0 || dispatchByLine[l.id] > l.cantidadBase))
  const restanteMs = transfer.reversibleHasta ? new Date(transfer.reversibleHasta).getTime() - now : 0
  const dentroDeVentana = transfer.estado === 'EN_TRANSITO' && restanteMs > 0
  const fueraDeVentana = transfer.estado === 'EN_TRANSITO' && !dentroDeVentana
  useEffect(() => {
    if (!dentroDeVentana) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [dentroDeVentana])
  const confirmReceive = () => {
    onReceive(transfer.lines.filter(recibibleTraslado).map((line) => ({ lineaId: line.id, cantidadBase: receivedByLine[line.id] ?? line.cantidadDespachada ?? 0 })))
  }
  return <Modal title={transfer.numero} subtitle={motivoLabel[transfer.motivo]} onClose={onClose} side wide escapeToClose={!printing && !busy}>
    <div className="modal-body transfer-detail">
      {error && <p role="alert" className="line-stock-error">{error}</p>}
      {resultado && <section className="traslado-result" role="status"><strong>{Number(resultado.cantidad_despachada) > 0 ? `Salida registrada: ${fmtQty(Number(resultado.cantidad_despachada))} unidades base` : 'No salió mercadería de este traslado'}</strong>
        {(resultado.bloqueadas_por_stock ?? []).map((l) => <p key={l.linea_id}>{transfer.lines.find((x) => x.id === String(l.linea_id))?.name ?? `Línea ${l.linea_id}`}: no salió por stock; pedido {fmtQty(l.pedido)}, disponible {fmtQty(l.disponible)}.</p>)}
        {(resultado.parciales ?? []).map((l) => <p key={l.linea_id}>{transfer.lines.find((x) => x.id === String(l.linea_id))?.name}: salieron {fmtQty(l.despachado)} de {fmtQty(l.pedido)}; saldo {fmtQty(l.saldo)} en otra tanda.</p>)}
        {!!resultado.rechazadas?.length && <p>{resultado.rechazadas.length} líneas rechazadas.</p>}
        {!!resultado.omitidas?.length && <p>{resultado.omitidas.length} líneas omitidas pasaron a faltante.</p>}
      </section>}
      {relatedId && <button className="secondary-button" disabled={busy} onClick={() => onRelated(relatedId)}>Abrir nueva tanda de faltantes</button>}
      {childrenTransfers.filter((t) => t.id !== relatedId).map((t) => <button key={t.id} className="secondary-button" disabled={busy} onClick={() => onRelated(t.id)}>Ver faltante {t.numero} · tanda {t.numeroTanda}</button>)}
      {transfer.tandaDeId && <button className="secondary-button" disabled={busy} onClick={() => onRelated(transfer.tandaDeId!)}>Ver traslado de origen · tanda {transfer.numeroTanda}</button>}
      {legacy && <section role="alert" className="traslado-result"><p>{sinSalida.length} líneas de este traslado nunca salieron. Almacén debe recuperarlas en otra solicitud antes de registrar la recepción.</p>{almacen && <button className="secondary-button" disabled={busy} onClick={onRecover}>Recuperar líneas sin salida</button>}</section>}
      <div className="order-status-line"><PackageCheck /><div><span>Estado actual</span><strong><EstadoBadge estado={transfer.estado} /></strong></div></div>
      <p><b>Dirección:</b> {sucursalLabel[transfer.sucursalOrigenId] ?? `Sucursal ${transfer.sucursalOrigenId}`} <ArrowRight size={11} /> {sucursalLabel[transfer.sucursalDestinoId] ?? `Sucursal ${transfer.sucursalDestinoId}`}</p>
      {transfer.referencia && <p><b>Asunto:</b> {transfer.referencia}</p>}
      <p><b>Solicitado por:</b> {transfer.solicitadoPor} · {fechaFmt(transfer.solicitadoEn)}</p>
      {transfer.despachadoPor && <p><b>Despachado por:</b> {transfer.despachadoPor} · {fechaFmt(transfer.despachadoEn)}</p>}
      {transfer.recibidoPor && <p><b>Recibido por:</b> {transfer.recibidoPor} · {fechaFmt(transfer.recibidoEn)}</p>}
      {transfer.nota && <p><b>Nota:</b> {transfer.nota}</p>}
      <h3>Líneas</h3>
      <TrasladoQr id={transfer.id} numero={transfer.numero} />
      <div className="feature-table transfer-lines-table">
        <div className="table-head"><span>Producto</span><span>Solicitado</span><span>Despachado</span><span>{canReceive ? 'Recibido (editable)' : 'Recibido'}</span></div>
        {transfer.lines.map((line) => {
          const despachada = line.cantidadDespachada ?? line.cantidadBase
          const factor = line.presentacionId != null && line.cantidadPresentacion ? line.cantidadBase / line.cantidadPresentacion : 1
          const receivedBase = receivedByLine[line.id] ?? despachada
          const short = canReceive && receivedBase < despachada
          const receivedInUnit = receivedBase / factor
          const despachadaInUnit = despachada / factor
          const onChangeReceived = (enteredUnit: number) => {
            const nextBase = Math.max(0, Math.min(despachada, enteredUnit * factor))
            setReceivedByLine((prev) => ({ ...prev, [line.id]: nextBase }))
          }
          return <article key={line.id}>
            <span><strong>{line.name}</strong><small>{line.sku} · {estadoLineaTraslado(line)}</small></span>
            <span><small className="traslado-mobile-label">Solicitado</small>{line.presentacionNombre ? `${line.cantidadPresentacion} ${line.presentacionNombre}` : line.cantidadBase}</span>
            <span><small className="traslado-mobile-label">Salida</small>{line.cantidadDespachada != null ? `${fmtQty(line.cantidadDespachada / factor)} ${line.presentacionNombre ?? 'base'}` : '—'}{canDispatch && pendienteTraslado(line) && <><select aria-label={`Acción ${line.name}`} disabled={busy} value={actions[line.id] ?? 'DESPACHAR'} onChange={(e) => setActions((prev) => ({ ...prev, [line.id]: e.target.value as TransferDispatchLine['accion'] }))}><option value="DESPACHAR">Despachar</option><option value="FALTANTE">Faltante</option><option value="RECHAZAR">Rechazar</option></select>{(actions[line.id] ?? 'DESPACHAR') === 'DESPACHAR' && <NumberField ariaLabel={`Despachar ${line.name}`} min={0} max={line.cantidadBase / factor} step="any" disabled={busy} value={dispatchByLine[line.id] / factor} onCommit={(q) => setDispatchByLine((prev) => ({ ...prev, [line.id]: q * factor }))} />}</>}</span>
            {canReceive && recibibleTraslado(line) ? (
              <div>
                <small className="traslado-mobile-label">Recibir</small>
                <NumberField ariaLabel={`Recibir ${line.name}`} min={0} max={despachadaInUnit} step="any" disabled={busy} value={receivedInUnit} onCommit={onChangeReceived} />
                {factor !== 1 && <small className="line-equivalence">{line.presentacionNombre} = {fmtQty(receivedBase)} u</small>}
                {short && <small className="line-stock-error">La diferencia ({fmtQty(despachada - receivedBase)}) se registrará como faltante en destino</small>}
              </div>
            ) : <span><small className="traslado-mobile-label">Recibido</small>{line.cantidadRecibida ?? '—'}</span>}
          </article>
        })}
      </div>
    </div>
    <footer className="modal-actions">
      <button className="secondary-button" onClick={() => setPrinting(true)}><Printer /> Imprimir</button>
      {canDispatch && <button className="primary-button" disabled={busy || invalidDispatch || !sinSalida.length} onClick={() => onDispatch(sinSalida.map((l) => ({ lineaId: l.id, accion: actions[l.id] ?? 'DESPACHAR', cantidadBase: dispatchByLine[l.id] })))}><Truck /> Registrar salida</button>}
      {dentroDeVentana && almacen && <button className="danger-button" disabled={busy} onClick={onRevert}><Undo2 /> Revertir <Clock size={11} /> {mmss(restanteMs)}</button>}
      {(fueraDeVentana || transfer.estado === 'RECIBIDO') && onRegistrarDevolucion && sucursalPermiteTraslado(session, transfer.sucursalDestinoId) && <button className="danger-button" disabled={busy} onClick={onRegistrarDevolucion}><RotateCcw /> Registrar devolución</button>}
      {canReceive && <button className="primary-button" disabled={busy || !transfer.lines.some(recibibleTraslado)} onClick={confirmReceive}><PackageCheck /> {busy ? 'Registrando…' : 'Confirmar recepción física'}</button>}
    </footer>
    {printing && <TrasladoExportable transfer={transfer} onClose={() => setPrinting(false)} />}
  </Modal>
}

function CreateTransferModal(props: TransferFormProps) {
  const { onClose } = props
  const {
    motivo, changeMotivo, referencia, setReferencia, nota, setNota, reverse, setReverse, origin, destination,
    lines, updateLine, addProduct, removeLine, choosePresentation, presentationsByProduct,
    productQuery, setProductQuery, productResults, saving, error, valid, submit,
  } = useTransferForm(props)

  return <Modal title="Nueva solicitud de traslado" subtitle={`${sucursalLabel[origin]} → ${sucursalLabel[destination]}`} onClose={() => { if (!saving) onClose() }} wide>
    <div className="modal-body form-grid">
      {error && <p role="alert" className="line-stock-error full">{error}</p>}
      <label>Dirección<select aria-label="Dirección del traslado" disabled={saving} value={reverse ? 'reverse' : 'forward'} onChange={(e) => setReverse(e.target.value === 'reverse')}><option value="forward">Almacén → Tienda</option><option value="reverse">Tienda → Almacén</option></select></label>
      <label>Motivo<select value={motivo} disabled={saving} onChange={(e) => changeMotivo(e.target.value as TransferMotivo)}><option value="VENTA_DIRECTA">Venta directa</option><option value="REPOSICION">Reposición</option><option value="DEVOLUCION">Devolución</option></select></label>
      <label>Referencia (opcional)<input value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ej. TR-0005" /></label>
      <label className="full">Nota (opcional)<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Motivo del traslado, notas para almacén..." /></label>
      <div className="full line-add-controls">
        <input value={productQuery} onChange={(e) => setProductQuery(e.target.value)} placeholder="Buscar producto por nombre, código o SKU..." />
        {productResults.length > 0 && (
          <div className="product-search-results">
            {productResults.map((product) => <button type="button" key={product.id} onClick={() => addProduct(product)}><strong>{product.nombre}</strong><small>{product.sku}</small></button>)}
          </div>
        )}
      </div>
      <div className="full editor-lines draft-lines">
        <header><strong>Productos a solicitar</strong></header>
        {lines.map((line) => {
          const presentations = presentationsByProduct[line.productId] ?? []
          return <div key={line.productId} className="draft-line-row presentation-line-row">
            <div className="draft-line-top">
              <span><strong>{line.name}</strong><small>{line.sku}</small></span>
              <NumberField ariaLabel={`Cantidad ${line.name}`} min={0.000001} step="any" disabled={saving} value={line.quantity} onCommit={(quantity) => updateLine(line.productId, { quantity })} />
              {presentations.length > 0 && (
                <select
                  aria-label={`Presentación ${line.name}`}
                  value={line.presentacionId ?? presentations.find((p) => p.esBase)?.id ?? presentations[0]?.id}
                  onChange={(e) => choosePresentation(line.productId, Number(e.target.value))}
                >
                  {presentations.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              )}
              <button type="button" onClick={() => removeLine(line.productId)}><X /></button>
            </div>
          </div>
        })}
        {!lines.length && <div className="empty-hint" style={{ padding: '10px 12px' }}>Busca y agrega productos a la solicitud.</div>}
      </div>
    </div>
    <footer className="modal-actions">
      <button className="secondary-button" onClick={onClose}>Cancelar</button>
      <button className="primary-button" disabled={!valid || saving} onClick={() => void submit()}>Crear solicitud</button>
    </footer>
  </Modal>
}
