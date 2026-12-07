import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, HandCoins, PackagePlus, Paperclip, Trash2, Truck, XCircle, RotateCcw, FileDown, ClipboardList, List, Store, Boxes, CircleDollarSign, RefreshCw, Ban } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useId, type FormEvent, type ComponentType } from 'react'
import type { OrderView, OrderWorkflowStatus, WorkflowLine } from '../../application/shared/models'
import { authSessionProvider, cashService, orderService, pedidoAdjuntosRepository, pedidoEdicionService, productRepository, sensitiveOperations } from '../../infrastructure/services'
import { formatMoney, money } from '../../domain/common/money'
import { FeatureShell, FeatureState, FeatureToolbar, statusChipClass, statusLabel } from '../shared/FeatureShell'
import { Modal } from '../../components/Modal'
import { LegacyBlock } from '../../components/LegacyBlock'
import { NumberField } from '../../components/NumberField'
import { DocumentoExportable } from '../../components/DocumentoExportable'
import { ProductQuickAdd } from '../../components/ProductQuickAdd'
import type { Product } from '../../types'
import { featureFlags } from '../../config/featureFlags'
import { useCashSession } from '../../context/CashSessionContext'
import { contarVersionesPedidos, eliminarPedido, listVersionesPedido, puedeEliminarsePedido, type PedidoVersion, type PuedeEliminarsePedido } from '../../infrastructure/supabase/OrderAdmin.supabase'
import { buildLineasJsonb, listComprasDePedido, marcarPedidoAtencionVista, type CompraDePedido } from '../../infrastructure/supabase/OrderRepository.supabase'
import { diffVersionLines } from '../../domain/orders/versionDiff'
import { decidirEliminacionPedido } from '../../domain/orders/deletionDecision'
import { matchesNumero } from '../../domain/documents/matchesNumero'
import { agregarLineasPedido, AmpliarPedidoError } from '../../infrastructure/hermes/client'
import { CobroDestinoField } from '../../components/CobroDestinoField'
import { aplicarDestinoCobro, destinoObligatorio, destinoPendiente, useCobroDestino, type CobroDestino } from '../../components/useCobroDestino'
import { channelToCategoria, type PosPaymentMethodExt } from '../../infrastructure/supabase/mappers'
import { categoriasDeSegmento, SEGMENTOS_PEDIDO, type CategoriaPedido, type SegmentoPedido } from '../../domain/orders/segmentoPedido'
import { useRoute } from '../../router/useRoute'
import { navigate } from '../../router/history'
import { pedidoPath } from '../../router/appRoute'
import { useEsCelular } from '../../mobile/useEsCelular'
import { SaldoPedidoModal } from '../../components/SaldoPedidoModal'
import { useSaldoCliente } from '../../hooks/useSaldoCliente'
import { useCobrosPedidos } from '../../hooks/useCobrosPedidos'
import { ResumenCobroPedido } from '../../components/CobroPedidoBadge'
import { DetalleCobroPedido } from '../../components/DetalleCobroPedido'
import { cobroConMontos, etiquetasCobro, type CobroPedido, type EstadoCobroPedido } from '../../domain/orders/cobroPedido'
import type { PedidoDetalle, ResumenPedido } from '../../domain/orders/pedidoEdicion.types'
import { DetallePedidoModal } from './detalle/DetallePedidoModal'
import { PedidoDetalleSaldo, PedidoDetalleShell } from './detalle/PedidoDetalleShell'
import { EditarPedidoView } from './edicion/EditarPedidoView'
import { priceForOrderChannel } from './edicion/canal'
import { admiteAdjuntos, requiereTipoDocumentoPedido } from '../../domain/orders/pedidoAdjuntos'
import { PedidoAdjuntosDialog, PedidoAdjuntosPanel } from './detalle/PedidoAdjuntos'
import { PedidoResumenModal, PedidoResumenPanel } from './detalle/PedidoResumenModal'

type SortKey = 'number' | 'customerName' | 'channel' | 'status' | 'total' | 'createdAt'
type SortDir = 'asc' | 'desc'

// El backend ya calculó pedido.total (subtotal con descuentos de línea, menos
// descuento_general). Se usa tal cual. El cálculo de abajo es solo el fallback
// para modo mock y pedidos sin precios, y ahí sí aplica discountBasisPoints —
// ignorarlo era el bug original.
const orderTotal = (order: OrderView) =>
  order.totalCents ?? order.lines.reduce(
    (sum, line) => sum + Math.round(line.unitPriceCents * line.quantity * (10_000 - line.discountBasisPoints) / 10_000),
    0
  )
const channelNames: Record<string, string> = { mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }
const metodoPagoLabel: Record<string, string> = { EFECTIVO: 'Efectivo', QR: 'QR', TRANSFERENCIA: 'Transferencia', SIGEP: 'SIGEP', CHEQUE: 'Cheque', DEPOSITO: 'Depósito' }

// Brief S-I Tarea 3: las acciones que producen estos tres estados (Rechazar/Cambiar/Restar)
// se disparan desde Almacén — acá solo se muestran, distintas de una línea activa.
const lineaEstadoLabel: Record<string, string> = { RECHAZADO: 'Rechazada', CAMBIADA: 'Cambiada', RETIRADA: 'Retirada' }
const compraEstadoLabel: Record<CompraDePedido['estado'], string> = { SOLICITADA: 'Solicitada', COMPRADA: 'Comprada' }
const lineaInactiva = (status?: string): boolean =>
  status === 'RECHAZADO' || status === 'CAMBIADA' || status === 'RETIRADA'

// Brief P1 Tarea 4: persiste durante la sesión (sessionStorage, mismo patrón que
// PosContext), nunca entre sesiones.
const SEGMENTO_PEDIDO_KEY = 'roari-pedidos-segmento-v1'
const segmentoValido = (raw: string | null): SegmentoPedido =>
  raw === 'retail' || raw === 'wholesale' || raw === 'todos' ? raw : 'todos'
const segmentoLabel: Record<SegmentoPedido, string> = { retail: 'Retail', wholesale: 'Wholesale', todos: 'Todos' }

type ConteosSegmento = { retail: number; wholesale: number; todos: number }

const contarPorSegmento = (items: OrderView[]): ConteosSegmento => {
  const porCategoria: Record<CategoriaPedido, number> = { TIENDA: 0, MAYOR: 0, INSTITUCIONAL: 0, CORPORATIVO: 0 }
  for (const order of items) porCategoria[channelToCategoria(order.channel)]++
  const sumar = (categorias: CategoriaPedido[]) => categorias.reduce((sum, c) => sum + porCategoria[c], 0)
  return { retail: sumar(SEGMENTOS_PEDIDO.retail), wholesale: sumar(SEGMENTOS_PEDIDO.wholesale), todos: items.length }
}

const segmentoIcono = { todos: List, retail: Store, wholesale: Boxes }
const ordenesBandeja = {
  'number:desc': 'Recientes primero',
  'number:asc': 'Antiguos primero',
  'total:desc': 'Mayor importe',
  'total:asc': 'Menor importe',
  'customerName:asc': 'Cliente A–Z',
  'channel:asc': 'Por canal',
  'status:asc': 'Por estado',
  'createdAt:desc': 'Fecha más reciente',
} as const

/** Lo que la bandeja necesita de la página: datos ya filtrados y las acciones de siempre. */
export interface BandejaPedidos {
  status: 'loading' | 'ready' | 'error'
  segmento: SegmentoPedido
  cambiarSegmento: (segmento: SegmentoPedido) => void
  filas: Array<{ order: OrderView; total: number }>
  seleccionada?: string
  seleccionar: (id: string) => void
  query: string
  setQuery: (value: string) => void
  filter: 'all' | OrderWorkflowStatus
  setFilter: (value: 'all' | OrderWorkflowStatus) => void
  paymentFilter: 'all' | EstadoCobroPedido
  setPaymentFilter: (value: 'all' | EstadoCobroPedido) => void
  channelFilter: string
  setChannelFilter: (value: string) => void
  orden: string
  ordenes: Readonly<Record<string, string>>
  setOrden: (value: string) => void
  canales: Readonly<Record<string, string>>
  conAvisosActivo: boolean
  soloAvisos: boolean
  setSoloAvisos: (value: boolean) => void
  totalPedidos: number
  conAvisos: number
  /** null = todavía no se conoce el cobro de todos los pedidos. */
  porVerificar: number | null
  cobrosCargados: boolean
  cobrosActualizados: Date | null | undefined
  refreshCobros: () => void
  getCobro: (id: string) => CobroPedido | null
  resumenes: Map<number, ResumenPedido>
  versionCounts: Record<string, number>
  conteosAdjuntos: Record<string, number>
  revisionAdjuntos: number
  readOnly: boolean
  abrir: (id: string) => void
  adjuntar: (order: OrderView) => void
}

export function OrdersPage({ notify, canDispatch = true, readOnly = false, Bandeja }: { notify: (message: string) => void; canDispatch?: boolean; readOnly?: boolean; Bandeja?: ComponentType<{ bandeja: BandejaPedidos }> }) {
  const [advanceOperationId, setAdvanceOperationId] = useState(() => crypto.randomUUID())
  const [orders, setOrders] = useState<OrderView[]>([])
  // Brief P1: Retail/Wholesale/Todos — filtra por pedido.categoria del lado del servidor
  // (nunca por prefijo de numero: los 221 retail históricos son PED-, no TKT-). Default
  // 'todos' — no cambia el comportamiento conocido sin que el usuario lo pida.
  const [segmento, setSegmento] = useState<SegmentoPedido>(() => segmentoValido(sessionStorage.getItem(SEGMENTO_PEDIDO_KEY)))
  const [conteosSegmento, setConteosSegmento] = useState<ConteosSegmento | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | OrderWorkflowStatus>('all')
  const [paymentFilter, setPaymentFilter] = useState<'all' | EstadoCobroPedido>('all')
  const [channelFilter, setChannelFilter] = useState('all')
  // Brief T3 Tarea 3: orden natural "lo último primero" — coincide con el cronológico
  // porque la numeración se asignó por fecha de creación.
  const [sortKey, setSortKey] = useState<SortKey>('number')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [resumenId, setResumenId] = useState<string | null>(null)
  const esCelular = useEsCelular()
  const solicitudLista = useRef(0)
  const [selected, setSelected] = useState<OrderView | null>(null)
  const [pedidoAdjuntos, setPedidoAdjuntos] = useState<OrderView | null>(null)
  const [conteosAdjuntos, setConteosAdjuntos] = useState<Record<string, number>>({})
  const [revisionAdjuntos, setRevisionAdjuntos] = useState(0)
  const { getCobro, cobros, actualizado: cobrosActualizados, refresh: refreshCobros } = useCobrosPedidos([...orders.map(order => order.id), ...(selected ? [selected.id] : [])])
  // Brief: mismo bug que en Cotizaciones — list() ya no trae líneas (tope de 1.000 filas
  // de Supabase), así que abrir /pedidos/:id no puede reusar el objeto de `orders`.
  // selectedLoading solo gatea el modal de esqueleto mientras dura ese fetch por id.
  const [selectedLoading, setSelectedLoading] = useState(false)
  const [deliveryNote, setDeliveryNote] = useState<OrderView | null>(null)
  const [orderDoc, setOrderDoc] = useState<OrderView | null>(null)
  const [advanceOpen, setAdvanceOpen] = useState(false)
  const [balanceOpen, setBalanceOpen] = useState(false)
  const { saldo: orderBalance } = useSaldoCliente(selected?.customerId, selected?.id)
  // SEL-01: "Agregar ítems" llama a ampliar_pedido, que agrega las líneas y el cargo en la
  // cartera en una sola transacción. addItemsKey identifica un envío: se conserva en los
  // reintentos (respuesta perdida = mismo resultado, sin duplicar) y se renueva al abrir.
  const [addItemsOpen, setAddItemsOpen] = useState(false)
  const [addItemsKey, setAddItemsKey] = useState(() => crypto.randomUUID())
  const [versionsLoadedFor, setVersionsLoadedFor] = useState<string | null>(null)
  const [advances, setAdvances] = useState<Array<{ id: string; amountCents: number; method: string | null; note: string; at: string }>>([])
  const [reasonModal, setReasonModal] = useState<{ action: 'cancel' | 'restore'; order: OrderView } | null>(null)
  // Brief S11 Bloque B: conteo de versiones por pedido (para resaltar filas editadas en
  // la grilla), versiones del pedido seleccionado (navegador), y la versión que se está
  // mirando — null = la vigente.
  const [versionCounts, setVersionCounts] = useState<Record<string, number>>({})
  const [versions, setVersions] = useState<PedidoVersion[]>([])
  // Brief S-PC: solicitudes de compra abiertas de las líneas POR_COMPRAR / a pedido (solo lectura).
  const [compras, setCompras] = useState<CompraDePedido[]>([])
  const [viewingVersionIndex, setViewingVersionIndex] = useState<number | null>(null)
  const [deleteCheck, setDeleteCheck] = useState<PuedeEliminarsePedido | null>(null)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const { sessionId } = useCashSession()
  // Brief "Seller: edición de pedido": con el flag encendido el detalle sale de pedido_detalle
  // (ítems + surtido + línea de tiempo) y la lista suma Surtido/Avisos desde resumen_pedidos.
  const usarEdicion = featureFlags.edicionPedido
  const [detalleNuevo, setDetalleNuevo] = useState<PedidoDetalle | null>(null)
  const [detalleEstado, setDetalleEstado] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [resumenes, setResumenes] = useState<Map<number, ResumenPedido>>(new Map())
  const [soloAvisos, setSoloAvisos] = useState(false)
  // Brief P1 Tarea 6: el contador por segmento sale de una lista completa (sin filtro de
  // categoria) ya cargada — nunca una consulta aparte solo para el contador. Eso pasa
  // naturalmente al ver "Todos"; si la sesión arranca en Retail/Wholesale (segmento
  // restaurado de sessionStorage), se carga la lista completa una vez además, en paralelo,
  // porque en ese caso ninguna carga en curso trae el universo completo para contar.
  const cargarPedidos = (seg: SegmentoPedido) => {
    const solicitud = ++solicitudLista.current
    setStatus('loading')
    return orderService.list({ categorias: categoriasDeSegmento(seg) }).then((items) => {
      if (solicitud !== solicitudLista.current) return
      setOrders(items)
      setStatus('ready')
      if (seg === 'todos') setConteosSegmento(contarPorSegmento(items))
    }).catch(() => { if (solicitud === solicitudLista.current) setStatus('error') })
  }
  useEffect(() => {
    const update = () => { void cargarPedidos(segmento); if (selected) void orderService.getById(selected.id).then(setSelected) }
    window.addEventListener('pago-cliente-registrado', update)
    return () => window.removeEventListener('pago-cliente-registrado', update)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- consulta después de un pago con el filtro y pedido actuales
  }, [segmento, selected?.id])
  const load = () => cargarPedidos(segmento)
  const cambiarSegmento = (seg: SegmentoPedido) => {
    if (seg === segmento) return
    setSegmento(seg)
    sessionStorage.setItem(SEGMENTO_PEDIDO_KEY, seg)
    void cargarPedidos(seg)
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch on mount, not a derived-state sync
    void load()
    if (segmento !== 'todos') void orderService.list().then((items) => setConteosSegmento(contarPorSegmento(items)))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar; cambiar de segmento pasa por cambiarSegmento, no por este efecto
  }, [])
  const comprasLineIdsKey = selected && featureFlags.supabase
    ? selected.lines.filter((line) => line.lineStatus === 'POR_COMPRAR' || line.isCustomItem).map((line) => line.id).join(',')
    : ''
  useEffect(() => {
    let cancelled = false
    const ids = comprasLineIdsKey ? comprasLineIdsKey.split(',').map(Number).filter(Number.isFinite) : []
    // eslint-disable-next-line react-hooks/set-state-in-effect -- limpia al cambiar de pedido, sin esperar la respuesta
    if (!ids.length) { setCompras([]); return }
    void listComprasDePedido(ids).then((rows) => { if (!cancelled) setCompras(rows) }).catch(() => { if (!cancelled) setCompras([]) })
    return () => { cancelled = true }
  }, [comprasLineIdsKey])
  useEffect(() => { void (selected ? cashService.getAdvancesForOrder(selected.id) : Promise.resolve([])).then(setAdvances) }, [selected])
  const cargarDetalleNuevo = async (id: number) => {
    const detalle = await pedidoEdicionService.detalle(id)
    setDetalleNuevo(detalle)
    setDetalleEstado('ready')
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir otro pedido se descarta el detalle anterior antes de pedir el nuevo
    if (!usarEdicion || !selected) { setDetalleNuevo(null); setDetalleEstado('idle'); return }
    const id = Number(selected.id)
    if (!Number.isFinite(id)) { setDetalleNuevo(null); setDetalleEstado('error'); return }
    let cancelled = false
    setDetalleNuevo((previo) => (previo && previo.pedido.id === id ? previo : null))
    setDetalleEstado('loading')
    void pedidoEdicionService.detalle(id)
      .then((detalle) => { if (!cancelled) { setDetalleNuevo(detalle); setDetalleEstado('ready') } })
      .catch(() => { if (!cancelled) { setDetalleNuevo(null); setDetalleEstado('error') } })
    return () => { cancelled = true }
  }, [selected, usarEdicion])
  useEffect(() => {
    if (!usarEdicion || !orders.length) return
    const ids = orders.map((o) => Number(o.id)).filter(Number.isFinite)
    if (!ids.length) return
    let cancelled = false
    void pedidoEdicionService.resumenPedidos(ids)
      .then((rows) => { if (!cancelled) setResumenes(new Map(rows.map((row) => [row.pedido_id, row]))) })
      .catch(() => { if (!cancelled) setResumenes(new Map()) })
    return () => { cancelled = true }
  }, [orders, usarEdicion])
  // Brief S3 Parte A: /pedidos/:id sobrevive al refresco y es compartible — la lista
  // (con sus filtros) nunca se desmonta, así que "Volver" (navigate('/')) los conserva
  // gratis; esto solo sincroniza qué pedido muestra el modal con la URL actual.
  const route = useRoute()
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resincroniza el modal abierto con la URL actual (navegación / botón atrás), no un fetch que difiera
    if (route.kind !== 'pedido') { setSelected(null); setSelectedLoading(false); return }
    if (!route.id) return
    let cancelled = false
    setSelectedLoading(true)
    setSelected(null)
    void orderService.getById(route.id).then((found) => {
      if (cancelled) return
      setSelectedLoading(false)
      if (found) {
        setSelected(found)
        // Fire-and-forget: no bloquea el render (mismo criterio que syncAnticipoHermes).
        // Si falla, no pasa nada grave — el flag sigue prendido hasta la próxima apertura.
        if (found.needsAttention) {
          void marcarPedidoAtencionVista(Number(found.id)).then(() => {
            setOrders((prev) => prev.map((o) => o.id === found.id ? { ...o, needsAttention: false } : o))
          })
        }
      }
      else { notify('Pedido no encontrado'); navigate('/') }
    })
    // Corta el `setSelected`/`setSelectedLoading` de una promesa vieja si la ruta cambia
    // (o el componente se desmonta) antes de que resuelva.
    return () => { cancelled = true; setSelectedLoading(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- notify/navigate son estables por convención en este archivo (props/imports), no deben reprogramar el efecto
  }, [route])
  useEffect(() => {
    if (!featureFlags.supabase || !orders.length) return
    const ids = orders.map((o) => Number(o.id)).filter(Number.isFinite)
    void contarVersionesPedidos(ids)
      .then((counts) => setVersionCounts(Object.fromEntries(Array.from(counts.entries()).map(([id, n]) => [String(id), n]))))
      .catch((error: unknown) => {
        // El conteo solo resalta filas editadas: si falla, la grilla sigue sin resaltados.
        console.error('No se pudo contar las versiones de los pedidos', error)
        setVersionCounts({})
      })
  }, [orders])
  useEffect(() => {
    const ids = orders.filter((order) => admiteAdjuntos(order.channel)).map(({ id }) => id)
    if (!ids.length) return
    let vigente = true
    void pedidoAdjuntosRepository.contar(ids).then(
      (conteos) => { if (vigente) setConteosAdjuntos(conteos) },
      () => { if (vigente) setConteosAdjuntos({}) },
    )
    return () => { vigente = false }
  }, [orders, revisionAdjuntos])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the version browser immediately when the selected order changes, before the new fetch resolves
    setViewingVersionIndex(null)
    setVersions([])
    setVersionsLoadedFor(null)
    if (!selected || !featureFlags.supabase) return
    const id = Number(selected.id)
    if (!Number.isFinite(id)) return
    let cancelled = false
    void listVersionesPedido(id).then((v) => { if (!cancelled) { setVersions(v); setVersionsLoadedFor(selected.id) } })
    return () => { cancelled = true }
  }, [selected])
  const viewingIndex = viewingVersionIndex ?? (versions.length ? versions.length - 1 : null)
  const viewingCurrent = viewingVersionIndex === null
  const viewedVersion = viewingIndex !== null ? versions[viewingIndex] : null
  const previousVersion = viewingIndex !== null && viewingIndex > 0 ? versions[viewingIndex - 1] : undefined
  const versionDiff = viewedVersion ? diffVersionLines(previousVersion?.lineas, viewedVersion.lineas) : null
  const removedInViewedVersion = versionDiff ? Array.from(versionDiff.values()).filter((d) => d.kind === 'removed') : []
  const openDeleteCheck = async (order: OrderView) => {
    if (conteosAdjuntos[order.id] > 0) {
      notify('El pedido tiene documentos de respaldo y no se puede eliminar.')
      return
    }
    const numId = Number(order.id)
    if (!Number.isFinite(numId)) return
    setDeleteModalOpen(true)
    setDeleteCheck(null)
    const check = await puedeEliminarsePedido(numId)
    setDeleteCheck(check)
  }
  const confirmDelete = async (motivo: string) => {
    if (!selected) return
    const actorSession = await authSessionProvider.getSession()
    const actor = actorSession?.user.email ?? actorSession?.user.name ?? 'pos'
    try {
      await eliminarPedido(Number(selected.id), motivo, actor)
      setDeleteModalOpen(false)
      setSelected(null)
      await load()
      notify(`Pedido ${selected.number} eliminado`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo eliminar el pedido')
    }
  }
  const registerAdvance = async (amountCents: number, method: PosPaymentMethodExt, destino: CobroDestino | null) => {
    if (!selected || !sessionId) throw new Error('No hay una sesión de caja activa para registrar el anticipo.')
    const resultado = await sensitiveOperations.ejecutarIdempotente('register_payment', advanceOperationId, JSON.stringify([selected.id, amountCents, method, sessionId]), key => cashService.registerAdvance(selected.id, amountCents, method, sessionId, key))
    await aplicarDestinoCobro(destino, resultado?.movementId, notify)
    setAdvanceOperationId(crypto.randomUUID())
    setAdvanceOpen(false)
    notify('Anticipo registrado')
    try { setAdvances(await cashService.getAdvancesForOrder(selected.id)) }
    catch { notify('El anticipo se registró. Actualiza el pedido para consultar los pagos.') }
    refreshCobros()
  }
  // El mensaje distingue MISMA_PARTIDA de PARTIDA_HIJA: una entrega nueva nace cuando el
  // pedido ya había salido o ya estaba pagado, y quien amplía tiene que saberlo.
  const openAddItems = () => { setAddItemsKey(crypto.randomUUID()); setAddItemsOpen(true) }
  const submitAddItems = async (lines: WorkflowLine[], motivo: string) => {
    if (!selected) return
    const lineasJsonb = buildLineasJsonb(lines, selected.channel)
    // Solo se exige versión cuando el historial de este pedido ya cargó; si no, la base
    // igual serializa ampliaciones del mismo pedido.
    const versionEsperada = versionsLoadedFor === selected.id
      ? versions.reduce((max, v) => Math.max(max, v.version), 0)
      : undefined
    try {
      const resultado = await agregarLineasPedido({ pedidoId: selected.id, clave: addItemsKey, lineas: lineasJsonb, motivo: motivo || undefined, versionEsperada })
      setAddItemsOpen(false)
      setAddItemsKey(crypto.randomUUID())
      await load()
      refreshCobros()
      notify(
        resultado.camino === 'PARTIDA_HIJA'
          ? `Se generó la Entrega ${resultado.entregaNumero ?? ''} por lo agregado.`
          : 'Se agregó al pedido.'
      )
    } catch (error) {
      if (error instanceof AmpliarPedidoError && error.esConflicto) {
        // El pedido cambió o la clave ya se usó con otro contenido: se recarga y el
        // siguiente intento sale con clave nueva sobre el pedido vigente.
        setAddItemsKey(crypto.randomUUID())
        await load()
      }
      // Cualquier otro error: no quedó nada escrito; se conserva la clave para reintentar.
      notify(error instanceof Error ? error.message : 'No se pudieron agregar los ítems al pedido')
    }
  }
  const filtered = useMemo(() => {
    const list = orders.filter((order) =>
      (filter === 'all' || order.status === filter) &&
      (channelFilter === 'all' || order.channel === channelFilter) &&
      (!soloAvisos || (resumenes.get(Number(order.id))?.avisos.length ?? 0) > 0) &&
      (matchesNumero(order.number, query) || order.customerName.toLowerCase().includes(query.toLowerCase()))
    )
    const dir = sortDir === 'asc' ? 1 : -1
    // requested/prepared (progreso de despacho por línea) salían de order.lines, que
    // list() ya no trae (mismo tope de 1.000 filas de Supabase que en Cotizaciones) — ese
    // detalle solo está disponible al abrir el pedido puntual (`selected`, traído fresco
    // por id). La columna "Líneas" queda como placeholder acá; ver detalle para el
    // desglose real.
    const withStats = list.map((order) => ({ order, total: orderTotal(order) }))
    withStats.sort((a, b) => {
      switch (sortKey) {
        case 'number': return a.order.number.localeCompare(b.order.number) * dir
        case 'customerName': return a.order.customerName.localeCompare(b.order.customerName) * dir
        case 'channel': return a.order.channel.localeCompare(b.order.channel) * dir
        case 'status': return a.order.status.localeCompare(b.order.status) * dir
        case 'total': return (a.total - b.total) * dir
        case 'createdAt': return (new Date(a.order.createdAt).getTime() - new Date(b.order.createdAt).getTime()) * dir
      }
    })
    return withStats
  }, [orders, query, filter, channelFilter, sortKey, sortDir, soloAvisos, resumenes])
  const dispatch = async (order: OrderView) => { if (!canDispatch) { notify('Tu rol no permite despachar pedidos'); return } if (!confirm('¿Registrar un despacho parcial simulado? No modificará inventario.')) return; const result = await sensitiveOperations.execute('dispatch',order.id,()=>orderService.partialDispatch(order.id)); setSelected(result); await load(); notify('Despacho parcial simulado') }
  // TAREA 2 (Ronda 9): anular/restaurar, siempre con motivo obligatorio y confirmación.
  // Decisión confirmada con Ness: solo se anulan pedidos sin líneas despachadas.
  const hasDispatchedLines = (order: OrderView) => order.lines.some((line) => line.prepared > 0)
  const confirmReason = async (motivo: string) => {
    if (readOnly || !reasonModal) { notify('Modo solo lectura'); return }
    const { action, order } = reasonModal
    try {
      const updated = action === 'cancel' ? await orderService.cancel(order.id, motivo) : await orderService.restore(order.id, motivo)
      setReasonModal(null)
      setSelected(updated)
      await load()
      refreshCobros()
      notify(action === 'cancel' ? 'Pedido anulado' : 'Pedido restaurado')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo completar la acción')
    }
  }
  const pedidoFooter = selected ? <footer className="modal-actions order-footer"><button className="secondary-button" onClick={() => navigate('/')}>Cerrar</button>{selected.status === 'cancelled' ? <button className="primary-button" onClick={() => setReasonModal({ action: 'restore', order: selected })}><RotateCcw /> Restaurar</button> : <button className="danger-button" disabled={hasDispatchedLines(selected)} title={hasDispatchedLines(selected) ? 'No se puede anular: tiene líneas despachadas' : undefined} onClick={() => setReasonModal({ action: 'cancel', order: selected })}><XCircle /> Anular pedido</button>}{!featureFlags.supabase && <button className="primary-button" disabled={!['preparing','ready'].includes(selected.status)} onClick={() => dispatch(selected)}><Truck /> Despacho parcial</button>}{featureFlags.supabase && <button className="danger-button" onClick={() => void openDeleteCheck(selected)}><Trash2 /> Eliminar pedido</button>}</footer> : null
  const cobroSeleccionado = selected ? getCobro(selected.id) : null
  const saldoSeleccionado = cobroConMontos(cobroSeleccionado)
  const adjuntarSeleccionado = selected && !readOnly && admiteAdjuntos(selected.channel) && selected.status !== 'cancelled'
    ? () => setPedidoAdjuntos(selected) : undefined
  // Pestañas Pagos y Documentos de ambas versiones del detalle.
  const pagosNode = selected ? <>
    <ResumenCobroPedido cobro={cobroSeleccionado} />
    {selected.medioPago && <p className="pedido-detalle-asunto">Medio de pago previsto · {metodoPagoLabel[selected.medioPago]}</p>}
    <details className="cobro-traza-acordeon"><summary>Partidas saldadas y responsables de cobros</summary><DetalleCobroPedido pedidoId={selected.id} /></details>
    <div className="panel-top-actions">{featureFlags.supabase && !readOnly && selected.status !== 'cancelled' && (orderBalance?.disponible ?? 0) > 0 && <button className="secondary-button credit-apply-button" disabled={!sessionId} onClick={() => setBalanceOpen(true)}><HandCoins /> Usar saldo a favor</button>}<button className="secondary-button" disabled={readOnly || selected.status === 'cancelled' || (featureFlags.supabase && !sessionId)} onClick={()=>setAdvanceOpen(true)}><HandCoins /> Registrar anticipo</button></div>
    {(orderBalance?.aplicadoPedido ?? 0) > 0 && <div className="credit-payment-summary"><strong>Saldo a favor aplicado: Bs {orderBalance!.aplicadoPedido.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong><span>Pendiente sin pagos en revisión: Bs {orderBalance!.pedidoPendiente.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>}
    <h3>Anticipos</h3>{advances.length ? <div className="timeline">{advances.map((advance) => <div key={advance.id}><HandCoins /><span><strong>{formatMoney(money(advance.amountCents))} · {advance.method ? (metodoPagoLabel[advance.method] ?? advance.method) : '—'}</strong><small>{new Date(advance.at).toLocaleString('es-BO')}</small></span></div>)}</div> : <FeatureState type="empty" text="Sin anticipos registrados" />}{featureFlags.supabase && !sessionId && <p className="mock-note">Caja cerrada — abrí la caja para poder registrar un anticipo.</p>}
  </> : null
  const respaldoNode = selected && admiteAdjuntos(selected.channel) ? <PedidoAdjuntosPanel key={selected.id} pedidoId={selected.id} revision={revisionAdjuntos} mostrarTipo={requiereTipoDocumentoPedido(selected.channel)} onAdjuntar={adjuntarSeleccionado} /> : null
  const documentosNode = selected ? <>
    <div className="panel-top-actions"><button className="secondary-button" onClick={()=>setOrderDoc(selected)}><FileDown /> Pedido A4</button><button className="secondary-button" disabled={selected.status === 'cancelled' || !selected.lines.some((line) => !lineaInactiva(line.lineStatus))} title="Registro manual de cantidades y firmas de esta entrega" onClick={()=>setDeliveryNote(selected)}><FileDown /> Nota de entrega A4</button></div>
    {respaldoNode}
  </> : null
  const cargandoDetalleNuevo = usarEdicion && !!selected && detalleEstado !== 'error' && !(detalleNuevo && detalleNuevo.pedido.id === Number(selected.id))
  const recargarDetalleNuevo = async () => { if (selected) { await cargarDetalleNuevo(Number(selected.id)); void load(); refreshCobros() } }
  const filas = filtered.filter(({ order }) => paymentFilter === 'all' || cobros?.get(order.id)?.estado === paymentFilter)
  const filaResumen = filas.find(({ order }) => order.id === resumenId) ?? (esCelular ? undefined : filas[0])
  const conAvisos = orders.filter((order) => (resumenes.get(Number(order.id))?.avisos.length ?? 0) > 0).length
  const cobrosConocidos = orders.every(({ id }) => {
    const estado = cobros?.get(id)?.estado
    return estado && estado !== 'no_disponible'
  })
  const porVerificar = orders.filter(({ id }) => cobros?.get(id)?.estado === 'por_verificar').length
  const resumenProps = filaResumen ? {
    pedido: filaResumen.order,
    total: filaResumen.total,
    canal: channelNames[filaResumen.order.channel] ?? 'Retail',
    cobro: getCobro(filaResumen.order.id),
    resumen: resumenes.get(Number(filaResumen.order.id)),
    revision: revisionAdjuntos,
    onAbrir: () => { if (esCelular) setResumenId(null); navigate(pedidoPath(filaResumen.order.id)) },
    onAdjuntar: admiteAdjuntos(filaResumen.order.channel) ? () => setPedidoAdjuntos(filaResumen.order) : undefined,
    readOnly,
  } : null
  // Edición: /pedidos/:id/editar es una pantalla completa dentro del módulo, no un modal.
  if (usarEdicion && route.kind === 'pedidoEditar') {
    const editarId = route.id
    const editor = <EditarPedidoView key={editarId} pedidoId={Number(editarId)} notify={notify} onGuardado={({ version }) => {
      notify(`Pedido actualizado a la versión ${version}`)
      void load()
      refreshCobros()
      navigate(`${pedidoPath(editarId)}?tab=linea-tiempo`)
    }} />
    // Con el kit el contenedor ya no es el anterior: el editor conserva sus estilos dentro de LegacyBlock.
    return Bandeja ? <LegacyBlock bare>{editor}</LegacyBlock> : editor
  }
  // Ventanas del pedido (detalle, anticipo, adjuntos…): son las mismas con la bandeja
  // anterior y con la del kit de interfaz.
  const modales = <>
    {selectedLoading && <Modal title="Cargando pedido" onClose={() => navigate('/')}><FeatureState type="skeleton" text="Cargando pedido" /></Modal>}
    {usarEdicion && selected && detalleNuevo && detalleNuevo.pedido.id === Number(selected.id) && <DetallePedidoModal key={'detalle-' + selected.id} order={selected} detalle={detalleNuevo} cobro={cobroSeleccionado} onAdjuntar={adjuntarSeleccionado} notify={notify} onRecargar={recargarDetalleNuevo} onClose={() => navigate('/')} onImprimir={() => setOrderDoc(selected)} pagos={pagosNode} documentos={documentosNode} pie={pedidoFooter} />}
    {cargandoDetalleNuevo && <Modal title={`Pedido ${selected!.number}`} onClose={() => navigate('/')}><FeatureState type="skeleton" text="Cargando pedido" /></Modal>}
    {selected && (!usarEdicion || detalleEstado === 'error') && <PedidoDetalleShell key={'basico-' + selected.id} order={selected}
      version={versionCounts[selected.id]} onClose={() => navigate('/')} onImprimir={() => setOrderDoc(selected)}
      onAdjuntar={adjuntarSeleccionado} pie={pedidoFooter} estados={<EstadosDetalleBasico order={selected} cobro={cobroSeleccionado} />}
      resumen={<PedidoDetalleSaldo total={orderTotal(selected)} pendiente={saldoSeleccionado?.porCobrarCents}
        pagado={saldoSeleccionado?.aplicadoCents} enRevision={saldoSeleccionado?.enRevisionCents} />}
      paneles={{
        items: <div className="order-detail pedido-detalle-legacy">
          {featureFlags.supabase && !usarEdicion && !readOnly && selected.status !== 'cancelled' &&
            <button className="secondary-button" onClick={openAddItems}><PackagePlus /> Agregar ítems</button>}
          {versions.length > 1 && viewingIndex !== null && (
            <div className="version-nav">
              <button disabled={viewingIndex <= 0} onClick={() => setViewingVersionIndex(Math.max(0, viewingIndex - 1))} aria-label="Versión anterior"><ChevronLeft /></button>
              <span>Versión {viewingIndex + 1} de {versions.length}</span>
              <button disabled={viewingIndex >= versions.length - 1} onClick={() => setViewingVersionIndex(Math.min(versions.length - 1, viewingIndex + 1))} aria-label="Versión siguiente"><ChevronRight /></button>
              {viewedVersion && <small>{viewedVersion.usuario ?? 'usuario desconocido'} · {new Date(viewedVersion.creadoEn).toLocaleString('es-BO')}{viewedVersion.motivo ? ` · "${viewedVersion.motivo}"` : ''}</small>}
            </div>
          )}
          {!viewingCurrent && (
            <p className="version-readonly-banner">Estás viendo una versión anterior — no es la vigente, solo lectura. <button type="button" onClick={() => setViewingVersionIndex(null)}>Volver a la vigente</button></p>
          )}
          {viewingCurrent && (() => {
            const filas = selected.lines.filter((line) => line.lineStatus === 'POR_COMPRAR' || (line.isCustomItem && compras.some((c) => c.pedidoLineaId === line.id)))
            if (!filas.length) return null
            return (
              <section className="order-por-comprar-block" aria-label="Por comprar">
                <h4>Por comprar</h4>
                <ul>
                  {filas.map((line) => {
                    const compra = compras.find((c) => c.pedidoLineaId === line.id)
                    return (
                      <li key={line.id}>
                        <span>{line.name} · {line.quantity}</span>
                        <span>{compra ? `${compraEstadoLabel[compra.estado]}${compra.cantidadRecibida > 0 ? ` · recibido ${compra.cantidadRecibida} de ${compra.cantidadBase}` : ''}` : 'Pendiente de solicitud'}</span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })()}
          <h3>{viewingCurrent ? 'Ítems del pedido' : 'Productos de esta versión'}</h3>
          {viewingCurrent ? <>
            {selected.lines.filter((line) => !line.isCustomItem).map((line) => <article key={line.id} className={lineaInactiva(line.lineStatus) ? 'order-line-inactive' : ''}><header><div><strong>{line.name}</strong><small>{line.sku}{line.sourceLocation ? ` · Origen: ${line.sourceLocation}` : ''}</small>{lineaInactiva(line.lineStatus) && <span className="order-line-inactive-badge">{lineaEstadoLabel[line.lineStatus!]}</span>}{line.lineStatus === 'POR_COMPRAR' && <span className="order-line-por-comprar-badge">Por comprar</span>}{line.lineStatus === 'CAMBIADA' && line.replacedByName && <small className="order-line-replacement">→ ahora: {line.replacedByName} × {line.replacedByQuantity}</small>}</div><span>{line.prepared}/{line.quantity} preparadas</span></header><div className="allocation-bars">{line.allocations.map((allocation) => <div key={allocation.location}><span>{allocation.location}</span><b>{allocation.quantity} uds.</b></div>)}</div></article>)}
            {selected.lines.some((line) => line.isCustomItem) && <><h3>Ítems especiales / a pedido</h3>{selected.lines.filter((line) => line.isCustomItem).map((line) => <article key={line.id} className={lineaInactiva(line.lineStatus) ? 'order-line-inactive' : ''}><header><div><strong>{line.name}</strong><small>Personalizado{line.unitOfMeasure ? ` · ${line.unitOfMeasure}` : ''}</small>{lineaInactiva(line.lineStatus) && <span className="order-line-inactive-badge">{lineaEstadoLabel[line.lineStatus!]}</span>}{line.lineStatus === 'CAMBIADA' && line.replacedByName && <small className="order-line-replacement">→ ahora: {line.replacedByName} × {line.replacedByQuantity}</small>}</div><span>{line.prepared}/{line.quantity} preparadas</span></header></article>)}</>}
          </> : viewedVersion && (
            <div className="version-lines">
              {viewedVersion.lineas.map((linea) => {
                const d = versionDiff?.get(linea.lineaId)
                const nombre = linea.esPersonalizado ? (linea.descripcion ?? 'Ítem personalizado') : (linea.descripcion || linea.productoNombre || 'Producto')
                const cambioTexto = d?.kind === 'changed' ? [d.cantidadCambio && 'cantidad', d.precioCambio && 'precio'].filter(Boolean).join(' y ') : ''
                return <article key={linea.lineaId} className={`version-line version-line-${d?.kind ?? 'unchanged'}`}>
                  <header><div><strong>{nombre}</strong>{linea.sku && <small>{linea.sku}</small>}</div>
                    {d?.kind === 'added' && <span className="version-line-badge version-line-badge-added">Agregada</span>}
                    {d?.kind === 'changed' && <span className="version-line-badge version-line-badge-changed">{cambioTexto} distinto</span>}
                  </header>
                  <span>{linea.cantidadPresentacion ?? linea.cantidadBase} · {formatMoney(money(Math.round(linea.precioUnitario * 100)))}</span>
                </article>
              })}
              {removedInViewedVersion.map((d) => {
                const prevLinea = previousVersion?.lineas.find((l) => l.lineaId === d.lineaId)
                if (!prevLinea) return null
                const nombre = prevLinea.esPersonalizado ? (prevLinea.descripcion ?? 'Ítem personalizado') : (prevLinea.descripcion || prevLinea.productoNombre || 'Producto')
                return <article key={`removed-${d.lineaId}`} className="version-line version-line-removed"><header><div><strong>{nombre}</strong></div><span className="version-line-badge version-line-badge-removed">Quitada</span></header></article>
              })}
            </div>
          )}
        </div>,
        tiempo: <><h3>Actividad del pedido</h3>{selected.events.length ? <div className="timeline">{selected.events.map((event, index) =>
          <div key={event.at + '-' + index}><CheckCircle2 aria-hidden /><span><strong>{event.label}</strong><small>{event.at} · {event.detail}</small></span></div>
        )}</div> : <FeatureState type="empty" text="Este pedido todavía no tiene actividad" />}</>,
        pagos: <div className="ped-pagos">{pagosNode}</div>,
        documentos: <div className="ped-documentos">{documentosNode}</div>,
      }} />}
    {balanceOpen && selected && selected.customerId && sessionId && <SaldoPedidoModal key={'saldo-' + selected.id} pedidoId={selected.id} clienteId={selected.customerId} numero={selected.number} sesionId={sessionId} onClose={() => setBalanceOpen(false)} onSuccess={() => { setBalanceOpen(false); notify('Saldo a favor aplicado al pedido'); void cashService.getAdvancesForOrder(selected.id).then(setAdvances) }} />}
    {advanceOpen && selected && <AdvanceModal orderNumber={selected.number} onClose={()=>setAdvanceOpen(false)} onConfirm={registerAdvance}/>}
    {addItemsOpen && selected && <AddItemsModal orderNumber={selected.number} channel={selected.channel} onClose={()=>setAddItemsOpen(false)} onConfirm={submitAddItems}/>}
    {reasonModal && <ReasonModal action={reasonModal.action} orderNumber={reasonModal.order.number} onClose={()=>setReasonModal(null)} onConfirm={confirmReason}/>}
    {/* Brief "documentos diferenciados": la nota de entrega es un documento propio del
        pedido (no tiene número ni id independiente todavía) — usa el mismo pedido como
        origen del QR y de "Origen: Pedido ...", con deliveryNote.number como referencia
        visible mientras no exista un correlativo de NE separado. */}
    {deliveryNote && <DocumentoExportable mode="nota-entrega" doc={{ number: deliveryNote.number, customerId: deliveryNote.customerId, createdAt: deliveryNote.createdAt, status: deliveryNote.status, solicitanteNombre: deliveryNote.solicitanteNombre, subtotalCents: deliveryNote.subtotalCents, totalCents: deliveryNote.totalCents, customerName: deliveryNote.customerName, channel: deliveryNote.channel, lines: deliveryNote.lines, generalDiscountCents: deliveryNote.generalDiscountCents, conditionPago: deliveryNote.conditionPago, medioPago: deliveryNote.medioPago, asunto: deliveryNote.asunto, sourceQuoteNumber: deliveryNote.sourceQuoteNumber, orderId: deliveryNote.id, originOrderNumber: deliveryNote.number, creadoPor: deliveryNote.creadoPor }} onClose={()=>setDeliveryNote(null)} />}
    {orderDoc && <DocumentoExportable mode="pedido" doc={{ number: orderDoc.number, customerId: orderDoc.customerId, createdAt: orderDoc.createdAt, status: orderDoc.status, solicitanteNombre: orderDoc.solicitanteNombre, subtotalCents: orderDoc.subtotalCents, totalCents: orderDoc.totalCents, customerName: orderDoc.customerName, channel: orderDoc.channel, lines: orderDoc.lines, generalDiscountCents: orderDoc.generalDiscountCents, conditionPago: orderDoc.conditionPago, medioPago: orderDoc.medioPago, asunto: orderDoc.asunto, sourceQuoteNumber: orderDoc.sourceQuoteNumber, orderId: orderDoc.id, creadoPor: orderDoc.creadoPor }} onClose={()=>setOrderDoc(null)} />}
    {deleteModalOpen && selected && <DeletePedidoModal orderNumber={selected.number} check={deleteCheck} onClose={() => setDeleteModalOpen(false)} onConfirm={confirmDelete} />}
    {pedidoAdjuntos && <PedidoAdjuntosDialog key={'adjuntos-' + pedidoAdjuntos.id} pedido={pedidoAdjuntos} readOnly={readOnly} onClose={() => setPedidoAdjuntos(null)} onGuardados={(n) => {
      setRevisionAdjuntos((revision) => revision + 1)
      notify(n === 1 ? 'Se adjuntó 1 archivo al pedido.' : `Se adjuntaron ${n} archivos al pedido.`)
    }} />}
  </>
  if (Bandeja) return <>
    <Bandeja bandeja={{
      status, segmento, cambiarSegmento, filas, seleccionada: filaResumen?.order.id, seleccionar: setResumenId,
      query, setQuery, filter, setFilter, paymentFilter, setPaymentFilter, channelFilter, setChannelFilter,
      orden: `${sortKey}:${sortDir}`, ordenes: ordenesBandeja, canales: channelNames,
      setOrden: (valor) => { const [key, direction] = valor.split(':') as [SortKey, SortDir]; setSortKey(key); setSortDir(direction) },
      conAvisosActivo: usarEdicion, soloAvisos, setSoloAvisos, totalPedidos: orders.length, conAvisos,
      porVerificar: cobrosConocidos ? porVerificar : null, cobrosCargados: !!cobros, cobrosActualizados, refreshCobros,
      getCobro, resumenes, versionCounts, conteosAdjuntos, revisionAdjuntos, readOnly,
      abrir: (id) => navigate(pedidoPath(id)), adjuntar: setPedidoAdjuntos,
    }} />
    {modales}
  </>
  return <FeatureShell className="orders-page" eyebrow="OPERACIONES" title="Pedidos" subtitle="Seguimiento de pedidos, despacho y cobros."
    action={<div className="pedidos-sync">
      {cobrosActualizados && <small>Consultado {cobrosActualizados.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</small>}
      <button type="button" className="secondary-button" onClick={refreshCobros}><RefreshCw size={15} aria-hidden /> Actualizar cobros</button>
    </div>}>
    <div className="pedidos-segmento-tabs" role="group" aria-label="Canal de pedidos">
      {(['todos', 'retail', 'wholesale'] as const).map((seg) => {
        const Icon = segmentoIcono[seg]
        return <button key={seg} type="button" aria-pressed={segmento === seg} className={segmento === seg ? 'active' : ''} onClick={() => cambiarSegmento(seg)}>
          <Icon size={15} aria-hidden />{segmentoLabel[seg]}{conteosSegmento && <span className="pedidos-solo-lectores">{conteosSegmento[seg]}</span>}
        </button>
      })}
    </div>
    <div className="pedidos-metricas" aria-label="Resumen de la bandeja">
      <div><span className="pedidos-metrica-icono"><ClipboardList size={19} aria-hidden /></span><span><strong>{status === 'ready' ? orders.length : '—'}</strong>Pedidos</span></div>
      <div data-tono="ambar"><span className="pedidos-metrica-icono"><AlertTriangle size={19} aria-hidden /></span><span><strong>{usarEdicion && status === 'ready' ? conAvisos : '—'}</strong>Con avisos de almacén</span></div>
      <div data-tono="violeta"><span className="pedidos-metrica-icono"><CircleDollarSign size={19} aria-hidden /></span><span><strong>{cobrosConocidos && status === 'ready' ? porVerificar : '—'}</strong>Pagos por verificar</span></div>
    </div>
    <div className="pedidos-distribucion">
      <section className="pedidos-bandeja" aria-labelledby="pedidos-bandeja-titulo">
        <header><h2 id="pedidos-bandeja-titulo">Bandeja de pedidos</h2></header>
        <FeatureToolbar query={query} onQuery={setQuery} placeholder="Buscar pedido o cliente">
          <select aria-label="Filtrar por estado" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">Estado</option>{['draft','confirmed','awaiting_stock','reserved','preparing','ready','dispatched','delivered','cancelled'].map((value) => <option key={value} value={value}>{statusLabel[value]}</option>)}</select>
          <select aria-label="Filtrar por cobro" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value as typeof paymentFilter)}><option value="all">Cobro</option>{(['pagado', 'parcial', 'por_verificar', 'pendiente', 'revisar', 'cancelado', 'sin_partida', 'sin_pendiente', 'no_aplica', 'no_disponible'] as EstadoCobroPedido[]).map(value => <option key={value} value={value}>{etiquetasCobro[value]}</option>)}</select>
          <select aria-label="Ordenar pedidos" value={`${sortKey}:${sortDir}`} onChange={(e) => {
            const [key, direction] = e.target.value.split(':') as [SortKey, SortDir]
            setSortKey(key)
            setSortDir(direction)
          }}>{Object.entries(ordenesBandeja).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
          {usarEdicion && <button type="button" className="secondary-button pedidos-avisos-filtro" aria-pressed={soloAvisos} onClick={() => setSoloAvisos((value) => !value)}><AlertTriangle size={14} aria-hidden /> Con avisos</button>}
          <select className="pedidos-filtro-canal" aria-label="Filtrar por canal comercial" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}><option value="all">Canal comercial</option>{Object.entries(channelNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </FeatureToolbar>
        {status === 'loading' ? <FeatureState type="skeleton" text="Cargando pedidos" /> : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar" /> : !filas.length ? <FeatureState type={orders.length ? 'no-results' : 'empty'} text={paymentFilter !== 'all' && !cobros ? 'Consultando cobros…' : 'No hay pedidos con estos filtros'} /> : <>
          <div className="pedidos-filas-encabezado" aria-hidden="true"><span>Pedido / cliente</span><span>Canal</span><span>Estado</span><span>Total</span><Paperclip size={16} /></div>
          <ul className="pedidos-filas">
            {filas.map(({ order, total }) => {
              const actual = filaResumen?.order.id === order.id
              const adjuntos = conteosAdjuntos[order.id] ?? 0
              const resumenFila = resumenes.get(Number(order.id))
              const version = resumenFila?.version ?? versionCounts[order.id] ?? 1
              const avisos = resumenFila?.avisos.length ?? 0
              const atencionPendiente = order.status !== 'cancelled' && order.needsAttention
              const cobro = getCobro(order.id)
              return <li key={order.id} data-selected={actual}>
                <a className="pedidos-fila-link" href={pedidoPath(order.id)} aria-label={`Resumen rápido del pedido ${order.number}`}
                  aria-current={actual ? 'true' : undefined} onClick={(event) => {
                    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                    event.preventDefault()
                    setResumenId(order.id)
                  }}>
                  <div className="pedidos-identidad"><strong>{order.customerName}</strong><small>{order.number} · {new Date(order.createdAt).toLocaleDateString('es-BO', { day: 'numeric', month: 'short' })}{version > 1 && ` · v${version}`}</small></div>
                  <span className={`pedidos-canal-chip ${order.channel}`}>{channelNames[order.channel] ?? 'Retail'}</span>
                  <div className="pedidos-fila-estado">
                    <span className={`status-chip ${statusChipClass(order.status)}`}>{statusLabel[order.status]}</span>
                    {(atencionPendiente || avisos > 0) && <span className="pedidos-fila-aviso"
                      title={atencionPendiente ? 'Almacén rechazó o cambió un ítem — sin revisar' : undefined}>
                      <AlertTriangle size={13} aria-hidden />{atencionPendiente ? 'Por revisar' : `${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}`}
                    </span>}
                  </div>
                  <div className="pedidos-importe"><strong>{formatMoney(money(total))}</strong><small>{cobro ? etiquetasCobro[cobro.estado] : 'Consultando cobro…'}</small></div>
                </a>
                {admiteAdjuntos(order.channel) && <button type="button" className="pedidos-fila-adjuntar"
                  aria-label={`${readOnly ? 'Ver' : 'Adjuntar'} documentos del pedido ${order.number}`}
                  title={readOnly ? 'Ver adjuntos' : 'Adjuntar documentos'} onClick={() => setPedidoAdjuntos(order)}>
                  <Paperclip size={15} aria-hidden />{adjuntos > 0 && <span>{adjuntos}</span>}
                </button>}
              </li>
            })}
          </ul>
          <footer className="pedidos-filas-total">{filas.length} {filas.length === 1 ? 'pedido' : 'pedidos'}</footer>
        </>}
      </section>
      {!esCelular && (resumenProps && status === 'ready' ? <PedidoResumenPanel {...resumenProps} />
        : <aside className="pedido-resumen-inline pedido-resumen-vacio" aria-label="Panel rápido del pedido"><ClipboardList aria-hidden /><h2>Resumen rápido</h2><p>Selecciona un pedido para ver su seguimiento.</p></aside>)}
    </div>
    {esCelular && resumenProps && <PedidoResumenModal {...resumenProps} onClose={() => setResumenId(null)} />}
    {modales}
  </FeatureShell>
}

function EstadosDetalleBasico({ order, cobro }: { order: OrderView; cobro: CobroPedido | null }) {
  const vigentes = order.lines.filter((line) => !lineaInactiva(line.lineStatus) && line.quantity > 0)
  const preparadas = vigentes.filter((line) => line.prepared >= line.quantity).length
  return <ul className="ped-estados" aria-label="Estados del pedido">
    <li><span className="ped-estado-titulo">Estado</span><strong>{statusLabel[order.status]}</strong></li>
    <li><span className="ped-estado-titulo">Preparación</span><strong>{preparadas} de {vigentes.length} líneas</strong>
      {vigentes.length > 0 && <progress aria-label="Líneas preparadas" value={preparadas} max={vigentes.length} />}</li>
    <li><span className="ped-estado-titulo">Cobro</span><strong>{cobro ? etiquetasCobro[cobro.estado] : 'Consultando…'}</strong></li>
    <li><span className="ped-estado-titulo">Devolución</span><strong>Sin información</strong></li>
  </ul>
}

// TAREA 2 (Ronda 9): motivo obligatorio + confirmación explícita antes de anular o
// restaurar — la bitácora sin motivo responde quién y cuándo, pero no por qué.
function ReasonModal({ action, orderNumber, onClose, onConfirm }: { action: 'cancel' | 'restore'; orderNumber: string; onClose: () => void; onConfirm: (motivo: string) => void | Promise<void> }) {
  const [motivo, setMotivo] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const title = action === 'cancel' ? 'Anular pedido' : 'Restaurar pedido'
  const valid = motivo.trim().length > 0 && confirmed
  const submit = async () => { setSaving(true); try { await onConfirm(motivo.trim()) } finally { setSaving(false) } }
  return <Modal title={title} titleIcon={action === 'cancel' ? Ban : RotateCcw} subtitle={orderNumber} onClose={() => { if (!saving) onClose() }} className="commercial-modal seller-form-modal"><div className="modal-body form-grid">
    <label className="full">Motivo<textarea rows={3} autoFocus disabled={saving} placeholder={action === 'cancel' ? 'Ej. cliente canceló el pedido' : 'Ej. anulación por error, se repone'} value={motivo} onChange={(e)=>setMotivo(e.target.value)}/></label>
    <label className="full seller-form-repeat"><input type="checkbox" disabled={saving} checked={confirmed} onChange={(e)=>setConfirmed(e.target.checked)}/> {action === 'cancel' ? `Confirmo que quiero anular ${orderNumber}` : `Confirmo que quiero restaurar ${orderNumber}`}</label>
  </div><footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className={action === 'cancel' ? 'danger-button' : 'primary-button'} disabled={!valid || saving} onClick={()=>void submit()}>{title}</button></footer></Modal>
}

// Brief S-E: mismos 6 métodos reales que PagoModal.tsx ofrece — antes solo 3
// (cash/qr/transfer), aunque el enum de la base ya distinguía los 6.
const metodoAnticipoLabels: Record<PosPaymentMethodExt, string> = { cash: 'Efectivo', qr: 'QR', deposit: 'Depósito', transfer: 'Transferencia', sigep: 'SIGEP', check: 'Cheque' }
const metodoAnticipoOrder: PosPaymentMethodExt[] = ['cash', 'qr', 'deposit', 'transfer', 'sigep', 'check']

export function AdvanceModal({ orderNumber, onClose, onConfirm }: {
  orderNumber?: string
  onClose: () => void
  onConfirm: (amountCents: number, method: PosPaymentMethodExt, destino: CobroDestino | null) => void | Promise<void>
}) {
  const formId = useId()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<PosPaymentMethodExt | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { esEncargado, destino, setDestino } = useCobroDestino()
  const cents = Math.round(Number(amount) * 100)
  const valid = Number.isSafeInteger(cents) && cents > 0 && Math.abs(Number(amount) * 100 - cents) < 0.000001 &&
    method !== null && !destinoPendiente(esEncargado, method, destino)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid || !method || saving) return
    setSaving(true)
    setError('')
    try { await onConfirm(cents, method, destinoObligatorio(esEncargado, method) ? destino : null) }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo registrar el anticipo') }
    finally { setSaving(false) }
  }
  return <Modal title="Registrar anticipo" titleIcon={HandCoins} subtitle={orderNumber} onClose={() => { if (!saving) onClose() }}
    className="commercial-modal seller-form-modal">
    <form id={formId} className="modal-body form-grid seller-form-fields" onSubmit={(event) => void submit(event)}>
      <label>Monto (Bs)<input autoFocus type="number" inputMode="decimal" required min="0.01" step="0.01" placeholder="0,00"
        disabled={saving} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label>Método<select required disabled={saving} value={method ?? ''} onChange={(e) => {
        setMethod((e.target.value || null) as PosPaymentMethodExt | null)
        setDestino(null)
      }}><option value="" disabled>Elige un método…</option>{metodoAnticipoOrder.map((m) => <option key={m} value={m}>{metodoAnticipoLabels[m]}</option>)}</select></label>
      {destinoObligatorio(esEncargado, method) && <fieldset className="full seller-form-destination" disabled={saving}><CobroDestinoField value={destino} onChange={setDestino} /></fieldset>}
      {error && <p className="full seller-form-error" role="alert">{error}</p>}
    </form>
    <footer className="modal-actions">
      <button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancelar</button>
      <button type="submit" form={formId} className="primary-button" disabled={!valid || saving}><CheckCircle2 aria-hidden /> {saving ? 'Registrando…' : 'Confirmar'}</button>
    </footer>
  </Modal>
}

// Brief S-I: mismo selector de productos que la cotización (ProductQuickAdd) para armar
// una lista de líneas nuevas a agregar a un pedido ya armado. Reagregar un producto ya
// puesto en la lista suma cantidad, no duplica línea — mismo criterio que DraftOrderEditor.
function AddItemsModal({ orderNumber, channel, onClose, onConfirm }: {
  orderNumber: string
  channel: OrderView['channel']
  onClose: () => void
  onConfirm: (lines: WorkflowLine[], motivo: string) => void | Promise<void>
}) {
  const [productQuery, setProductQuery] = useState('')
  const [productResults, setProductResults] = useState<Product[]>([])
  const [productLoading, setProductLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [lines, setLines] = useState<WorkflowLine[]>([])
  const [motivo, setMotivo] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- limpia los resultados en cuanto el término queda vacío, sin esperar al debounce de abajo
    setSearchError('')
    if (!productQuery.trim()) { setProductResults([]); setProductLoading(false); return }
    setProductLoading(true)
    const handle = setTimeout(() => {
      void productRepository.search({ query: productQuery, active: true, page: { page: 1, pageSize: 100 } }).then((page) => {
        if (cancelled) return
        setProductResults(page.items)
        setProductLoading(false)
      }).catch(() => { if (!cancelled) { setProductResults([]); setProductLoading(false); setSearchError('No se pudo buscar. Intenta nuevamente.') } })
    }, 250)
    return () => { cancelled = true; clearTimeout(handle) }
  }, [productQuery])

  const addProduct = (product: Product) => {
    const existing = lines.find((line) => line.productId === String(product.id))
    if (existing) { setLines((prev) => prev.map((line) => line.id === existing.id ? { ...line, quantity: line.quantity + 1 } : line)); return }
    const unitPriceCents = Math.round(priceForOrderChannel(product, channel) * 100)
    setLines((prev) => [...prev, {
      id: crypto.randomUUID(),
      productId: String(product.id),
      name: product.nombre,
      sku: product.sku,
      quantity: 1,
      unitPriceCents,
      discountBasisPoints: 0,
      listPriceCents: unitPriceCents,
    }])
  }
  const removeLine = (productId: number) => setLines((prev) => prev.filter((line) => line.productId !== String(productId)))

  const valid = lines.length > 0
  const submit = async () => { setSaving(true); try { await onConfirm(lines, motivo.trim()) } finally { setSaving(false) } }

  return <Modal title="Agregar productos al pedido" titleIcon={PackagePlus} subtitle={`${orderNumber} · ${channelNames[channel] ?? 'Retail'}`} onClose={() => { if (!saving) onClose() }} className="commercial-modal seller-form-modal"><div className="modal-body form-grid">
    <div className="full">
      {searchError && <p className="field-error" role="alert">{searchError}</p>}
      <ProductQuickAdd
        value={productQuery}
        onValueChange={setProductQuery}
        results={productResults}
        loading={productLoading}
        chips={lines.map((l) => ({ productId: Number(l.productId), nombre: l.name, cantidad: l.quantity }))}
        priceFor={(p) => formatMoney(money(Math.round(priceForOrderChannel(p, channel) * 100)))}
        onAdd={addProduct}
        onRemoveChip={removeLine}
      />
    </div>
    {lines.length > 0 ? <div className="full">
      {lines.map((line) => <div key={line.id} className="order-add-row"><div><strong>{line.name}</strong><small>{line.sku} · {formatMoney(money(line.unitPriceCents))} c/u</small></div><label>Cantidad<NumberField min={1} allowDecimals={false} ariaLabel={`Cantidad ${line.name}`} value={line.quantity} disabled={saving} onCommit={(quantity) => setLines((prev) => prev.map((item) => item.id === line.id ? { ...item, quantity } : item))} /></label><strong>{formatMoney(money(line.unitPriceCents * line.quantity))}</strong><button type="button" disabled={saving} aria-label={`Quitar ${line.name}`} onClick={() => removeLine(Number(line.productId))}><Trash2 /></button></div>)}
      <div className="commercial-inline-total"><span>Total a agregar · {lines.length} ítem{lines.length === 1 ? '' : 's'}</span><strong>{formatMoney(money(lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0)))}</strong></div>
    </div> : <div className="full commercial-empty order-add-empty"><PackagePlus /><strong>Agrega productos al pedido</strong><span>Busca por nombre o SKU y luego ajusta las cantidades.</span></div>}
    <label className="full">Motivo (opcional)<textarea rows={2} placeholder="Ej. el cliente pidió agregar más unidades" value={motivo} onChange={(e)=>setMotivo(e.target.value)}/></label>
  </div><footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={!valid || saving} onClick={()=>void submit()}>{saving ? 'Agregando...' : 'Agregar al pedido'}</button></footer></Modal>
}

// Brief S11 Bloque B3: consultar puede_eliminarse_pedido PRIMERO y mostrar el resultado
// antes de pedir confirmación — si no se puede borrar, ni se ofrece la opción (un botón
// que siempre falla es peor que no tenerlo). check === null mientras se está consultando.
function DeletePedidoModal({ orderNumber, check, onClose, onConfirm }: { orderNumber: string; check: PuedeEliminarsePedido | null; onClose: () => void; onConfirm: (motivo: string) => void | Promise<void> }) {
  const [motivo, setMotivo] = useState('')
  const [saving, setSaving] = useState(false)
  if (!check) return <Modal title="Eliminar pedido" titleIcon={Trash2} subtitle={orderNumber} onClose={onClose} className="commercial-modal seller-form-modal"><div className="modal-body"><FeatureState type="loading" text="Consultando si se puede eliminar" /></div></Modal>
  // domain/orders/deletionDecision.ts: mismo mapeo jsonb -> decisión de UI que se testea
  // sin red — acá solo se renderiza el resultado.
  const decision = decidirEliminacionPedido(check)
  if (decision.kind === 'blocked') {
    return <Modal title="No se puede eliminar" titleIcon={AlertTriangle} subtitle={orderNumber} onClose={onClose} className="commercial-modal seller-form-modal">
      <div className="modal-body"><p>{decision.reason}</p></div>
      <footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cerrar</button></footer>
    </Modal>
  }
  const valid = motivo.trim().length > 0
  const submit = async () => { setSaving(true); try { await onConfirm(motivo.trim()) } finally { setSaving(false) } }
  return <Modal title="Eliminar pedido" titleIcon={Trash2} subtitle={orderNumber} onClose={onClose} className="commercial-modal seller-form-modal">
    <div className="modal-body form-grid">
      <p className="full">Se va a eliminar el pedido {orderNumber} ({check.lineas} línea{check.lineas === 1 ? '' : 's'}, sin despachos). Esta acción no se puede deshacer.</p>
      <label className="full">Motivo<textarea rows={3} autoFocus placeholder="Ej. pedido duplicado por error" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
    </div>
    <footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className="danger-button" disabled={!valid || saving} onClick={() => void submit()}>{saving ? 'Eliminando...' : 'Eliminar pedido'}</button></footer>
  </Modal>
}
