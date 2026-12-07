import { ChevronDown, CirclePause, FileText, HandCoins, MoreHorizontal, Plus, Printer, RotateCcw, ShoppingCart, Truck, Warehouse } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { usePos, type CartCustomer } from '../context/PosContext'
import { useCajaAlmacen } from '../context/CajaAlmacenContext'
import { CajaAlmacenPanel } from './CajaAlmacenPanel'
import type { CartItem as CartItemType, SalesChannel } from '../types'
import { useBorrador, borradorKey } from '../hooks/useBorrador'
import { BorradorBanner } from './BorradorBanner'
import { authSessionProvider, pedidoVendedorService, transferService, ventaDirectaService, borradorOperacionService } from '../infrastructure/services'
import { hasPermission } from '../application/auth/AuthSessionProvider'
import { CartItem } from './CartItem'
import { Modal } from './Modal'
import { EditCartItemModal } from './EditCartItemModal'
import { focusPosSearch } from '../lib/focusPosSearch'
import { SellerCustomItemDialog } from './SellerCustomItemDialog'
import { PaymentModal } from './PaymentModal'
import { TicketPreviewModal } from './TicketPreviewModal'
import { VtdTicketPreviewModal } from './VtdTicketPreviewModal'
import { VtdPaymentModal } from './VtdPaymentModal'
import { CobrarVtdPickerModal } from './CobrarVtdPickerModal'
import { SUCURSAL_ALMACEN_ID } from '../infrastructure/supabase/mappers'
import { VtdUbicacionPicker } from './VtdUbicacionPicker'
import { GuardarBorradorModal } from './GuardarBorradorModal'
import type { BorradorContenido } from '../domain/sales/borradorContenido'
import { CustomerPicker } from './CustomerPicker'
import { SaldoBadge } from './SaldoBadge'
import { useSaldoCliente } from '../hooks/useSaldoCliente'
import { TrasladoTargetPicker } from './TrasladoTargetPicker'
import { TrasladoQr } from './TrasladoQr'
import { CartReview } from './CartReview'
import type { CustomerRecord, QuoteDraft, TransferMotivo, TransferRecord, VentaDirectaRecord, VtdPorCobrar, WorkflowLine } from '../application/shared/models'
import type { SaleCheckoutPayment } from '../application/ports/repositories'
import type { PendingTransferRequest } from '../features/transfers/TransfersPage'
import { featureFlags } from '../config/featureFlags'
import { useCashSession } from '../context/CashSessionContext'
import { customerService, getStockBySucursalBatch } from '../infrastructure/services'
import { isLineUnpriced } from '../domain/sales/priceCheck'
import { isLineBlocking, type StockControlInfo } from '../domain/sales/stockCheck'
import { netUnitPriceCents } from '../domain/sales/ventaPricing'
import { esErrorSoloRetail } from '../domain/sales/vtd'
import { hoyLocal, sumarDiasIso } from '../domain/common/fechas'
import { PagoModal } from './PagoModal'
import { NumberField } from './NumberField'
import { vendedoresCaja } from '../infrastructure/supabase/CajaCheckout.supabase'
import { bloqueos, construirCobro, totalLineaCents } from '../domain/sales/pedidoCaja'
import { addSuspendedSale, readSuspendedSales, removeSuspendedSale } from '../infrastructure/local/suspendedSales'

import { useEsCelular } from '../mobile/useEsCelular'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const channelNames = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }
const fmtQty = (n: number) => n.toLocaleString('es-BO', { maximumFractionDigits: 2 })

// TAREA 12 (Tanda 3): ver el comentario en el useBorrador de más abajo.
const stripStockFields = (key: string, value: unknown): unknown => (key === 'stockTienda' || key === 'stockAlmacen' ? undefined : value)

// Brief J — modo traslado: mismo carrito, cambia el destino. Estado persistido por
// useBorrador difiere según el modo (ver justo abajo), así que es una unión, no un
// tipo único — cada draft sabe a qué modo pertenece.
type CartBorradorEstado =
  | { mode: 'venta'; channel: SalesChannel; cart: CartItemType[]; discount: number; customer: CartCustomer | null }
  | { mode: 'traslado'; cart: CartItemType[]; trasladoMotivo: TransferMotivo; trasladoOrigenId: number; trasladoDestinoId: number }
  | { mode: 'ventaDirecta'; cart: CartItemType[]; vtdUbicacionId: number | null; vtdPrecobrado: boolean }

/** Anticipo desde el carrito: usa el mismo formulario de Registrar pago (motivo obligatorio y lista de pedidos). */
function AnticipoPago({ cliente, onClose, notify }: { cliente: CartCustomer | null; onClose: () => void; notify: (message: string) => void }) {
  const clienteId = cliente?.id
  const [record, setRecord] = useState<CustomerRecord | null | undefined>(clienteId ? undefined : null)
  useEffect(() => {
    if (!clienteId) return
    let active = true
    void customerService.getById(clienteId).then(found => { if (active) setRecord(found) }).catch(() => { if (active) setRecord(null) })
    return () => { active = false }
  }, [clienteId])
  if (record === undefined) return null
  return <PagoModal initialCustomer={record ?? undefined} initialTab="anticipo" onClose={onClose} notify={notify} />
}

export function CartPanel({ notify, onOpenDraftOrder, onGoToCash, sellerName, onRequestTransfer, pedidosVendedorEnEspera = 0, onOpenPedidosVendedor, onTrasladoCreado, desktopLayout = false }: { desktopLayout?: boolean; notify: (message: string) => void; onOpenDraftOrder: (draft: QuoteDraft) => void; onGoToCash: () => void; sellerName?: string; onRequestTransfer?: (request: PendingTransferRequest) => void; pedidosVendedorEnEspera?: number; onOpenPedidosVendedor?: () => void; /** Solo la versión celular lo pasa: muestra su ticket térmico con QR en lugar de la ventana del QR. Sin él, todo igual que siempre. */ onTrasladoCreado?: (traslado: TransferRecord) => void }) {
  const { warehouseLocked, warehousePaid, pedidoEnCarrito, vtdsEnCarrito: vtdCobroSeleccionadas = [], setVtdsEnCarrito: setVtdCobroSeleccionadas, vendedorId, setVendedorId, channel, cart, subtotal, total, discount, setDiscount, operationNumber, operationId, clearOperation, loadSuspendedSale, updateItem, addCustomItem, customer, mode, setMode, trasladoMotivo, trasladoOrigenId, trasladoDestinoId, setTrasladoDireccion, loadTrasladoDraft, vtdUbicacionId, setVtdUbicacionId, vtdPrecobrado, setVtdPrecobrado, loadVtdDraft, notifyVentaSuspendida, setSelectedLineId, lastRemoved, undoLastRemove } = usePos()
  const { sessionId } = useCashSession()
  // Pedido de vendedor de canal ALMACEN: se cobra como venta directa (cobrar_pedido_vendedor_vtd), nunca en el carrito de venta.
  const pedidoAlmacen = pedidoEnCarrito?.pedido.canal === 'ALMACEN' ? pedidoEnCarrito : null
  useEffect(() => { if (pedidoAlmacen && mode !== 'ventaDirecta') setMode('ventaDirecta') }, [pedidoAlmacen, mode, setMode])
  const { saldo: customerBalance } = useSaldoCliente(mode === 'venta' ? customer?.id : undefined)
  const creditorCustomer = customerBalance?.esAcreedor === true
  const cashClosed = channel === 'retail' && featureFlags.supabase && !sessionId
  const [editing, setEditing] = useState<CartItemType | null>(null)
  const editViaKeyboard = useRef(false)
  const [customItemOpen, setCustomItemOpen] = useState(false)
  // La lista ligera abre con el desglose plegado. Se respeta la preferencia
  // guardada; cliente y vendedor siguen visibles y accesibles en ambos estados.
  const [chromeCollapsed, setChromeCollapsed] = useState(() => localStorage.getItem('roari-cart-chrome-collapsed') !== '0')
  useEffect(() => { localStorage.setItem('roari-cart-chrome-collapsed', chromeCollapsed ? '1' : '0') }, [chromeCollapsed])
  const showPedidoAction = featureFlags.supabase && !!onOpenPedidosVendedor
  // Regla que no se negocia: un campo con valor cargado nunca se oculta. Si hay
  // descuento, el desglose se queda visible aunque el cromo esté colapsado —
  // un descuento invisible que sigue aplicándose es el tipo de bug que nadie
  // explica semanas después.
  const breakdownCollapsed = chromeCollapsed && discount <= 0
  // Barra de "Quitaste …": visible 6 s tras quitar una línea. El contexto recuerda la última
  // quita para Ctrl+Z; acá solo se decide cuánto tiempo se ofrece el botón.
  const [dismissedUndoAt, setDismissedUndoAt] = useState<number | null>(null)
  useEffect(() => {
    if (!lastRemoved) return
    const at = lastRemoved.at
    const timer = window.setTimeout(() => setDismissedUndoAt(at), 6000)
    return () => window.clearTimeout(timer)
  }, [lastRemoved])
  const showUndoBar = lastRemoved != null && dismissedUndoAt !== lastRemoved.at && !warehousePaid

  // Brief H — useBorrador: autosave del carrito. `usuarioId` por sesión (evita que en
  // un mostrador compartido a alguien le aparezca el borrador de otro); 'anon' solo
  // hasta que resuelva la sesión (mismo patrón que actorId en DraftOrderEditor).
  const [usuarioId, setUsuarioId] = useState('anon')
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => { void authSessionProvider.getSession().then((session) => { if (session) { setUsuarioId(session.user.id); setIsAdmin(hasPermission(session, 'admin')) } }) }, [])
  // Brief J: el borrador de venta y el de traslado viven bajo claves distintas
  // (…:carrito vs …:traslado) — son formularios distintos, restaurar uno con la
  // forma del otro no tiene sentido (venta necesita cliente, traslado necesita
  // motivo/dirección). useBorrador ya relee localStorage cuando `clave` cambia, así
  // que cambiar de modo automáticamente ofrece (o no) el borrador correcto.
  const borradorEstado: CartBorradorEstado = mode === 'traslado'
    ? { mode, cart, trasladoMotivo, trasladoOrigenId, trasladoDestinoId }
    : mode === 'ventaDirecta'
      ? { mode, cart, vtdUbicacionId, vtdPrecobrado }
      : { mode, channel, cart, discount, customer }
  const { borradorPendiente, descartar: descartarBorrador, limpiar: limpiarBorrador } = useBorrador(
    borradorKey(mode === 'traslado' ? 'traslado' : mode === 'ventaDirecta' ? 'venta-directa' : 'carrito', usuarioId),
    borradorEstado,
    // TAREA 12 (Tanda 3): en modo Supabase, stockTienda/stockAlmacen del carrito quedan
    // siempre en 0 (rowToProduct nunca los llena ahí — el stock real vive en un batch
    // aparte, ver Tanda 1) — persistirlos en el borrador guardaría un dato falso.
    { replacer: featureFlags.supabase ? stripStockFields : undefined },
  )
  // operationNumber solo avanza en newOperation() (checkout exitoso finalizado) — no en
  // suspender ni restaurar. Es la señal de "se envió con éxito, ya no ofrezcas este borrador".
  const prevOperationNumberRef = useRef(operationNumber)
  useEffect(() => {
    if (prevOperationNumberRef.current !== operationNumber) {
      prevOperationNumberRef.current = operationNumber
      limpiarBorrador()
    }
  }, [operationNumber, limpiarBorrador])
  const retomarBorrador = () => {
    if (!borradorPendiente) return
    const datos = borradorPendiente.datos
    if (datos.mode === 'traslado') loadTrasladoDraft(datos)
    else if (datos.mode === 'ventaDirecta') loadVtdDraft(datos)
    else loadSuspendedSale(datos)
    limpiarBorrador()
  }
  // Origin-toggle stock cache (item 5): per-productId, fetched/read once and kept for the
  // cart panel's lifetime so switching items or re-rendering doesn't refetch repeatedly.
  // Brief J: también alimenta el aviso de disponible en modo traslado, así que se
  // fetchea cuando cualquiera de los dos lo necesita, no solo channel==='retail'.
  // Brief S9: getStockBySucursalBatch (un solo pedido para todo el carrito, en vez de un
  // getStockByProduct por línea) trae también tiendaLibre/almacenLibre — necesarios para
  // que isLineBlocking distinga "no hay stock" de "no hay stock, pero la sucursal está en
  // modo libre y todavía no se inventaría".
  const [originStock, setOriginStock] = useState<Record<number, StockControlInfo>>({})
  // TAREA 1 (Tanda 4): antes solo se fetcheaba en retail-venta o traslado, dejando
  // mayoreo/institucional/corporativo sin selector de origen NI aviso de stock — el
  // origen quedaba fijo en 'Tienda' pase lo que pase. Ahora se fetchea en cualquier
  // canal, siempre que haya carrito (mode ya solo puede ser 'venta' o 'traslado').
  useEffect(() => {
    // Brief S11 Bloque C: un ítem personalizado no está en el catálogo — no tiene
    // sentido pedirle stock/control por sucursal a un producto que no existe ahí.
    const missing = cart.filter((item) => !item.isCustomItem && !(item.id in originStock))
    if (!missing.length) return
    if (!featureFlags.supabase) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mock mode reads stock straight off the already-loaded Product fields, no async fetch to defer to a callback
      setOriginStock((prev) => { const next = { ...prev }; missing.forEach((item) => { next[item.id] = { tienda: item.stockTienda, almacen: item.stockAlmacen, tiendaLibre: false, almacenLibre: false, tiendaVendible: item.stockTienda, almacenVendible: item.stockAlmacen, tiendaReservado: 0, almacenReservado: 0, tiendaMotivo: null, almacenMotivo: null } }); return next })
      return
    }
    void getStockBySucursalBatch(missing.map((item) => item.id)).then((batch) =>
      setOriginStock((prev) => {
        const next = { ...prev }
        missing.forEach((item) => { next[item.id] = batch.get(item.id) ?? { tienda: 0, almacen: 0, tiendaLibre: false, almacenLibre: false, tiendaVendible: 0, almacenVendible: 0, tiendaReservado: 0, almacenReservado: 0, tiendaMotivo: null, almacenMotivo: null } })
        return next
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, channel, mode])
  // TAREA 4 (Tanda 3): el caché de arriba se llenaba una vez y no se invalidaba nunca —
  // vendías 5 de 5 unidades, volvías a agregar el producto y seguía diciendo que había 5
  // (insufficientOrigin dejaba pasar una venta que la RPC iba a rechazar). Sin argumento
  // limpia todo, que es lo correcto tras un checkout multi-línea; con productId limpia
  // solo esa entrada.
  const invalidateOriginStock = (productId?: number) => {
    setOriginStock((prev) => {
      if (productId == null) return {}
      const next = { ...prev }
      delete next[productId]
      return next
    })
  }
  // TAREA 1 (Tanda 4): ya no está atado a channel === 'retail' — el selector de origen
  // (y por lo tanto esta validación) ahora existe en los cuatro canales.
  // Brief S2: usa el mismo predicado que CartItem/CartReview, que multiplica por
  // factorUnidadBase — comparar contra item.cantidad crudo dejaba pasar líneas en
  // presentación (ej. "3 × Caja(24)" = 72 uds. base) con el botón Cobrar habilitado.
  // Brief S9: "falta stock" (isLineUnderstocked) ya no es lo mismo que "esto bloquea la
  // venta" (isLineBlocking) — una sucursal en control LIBRE permite vender sin stock a
  // propósito (registrar_venta ya lo acepta; el navegador no tiene que frenar antes).
  const blockingItems = mode === 'venta' ? cart.filter((item) => isLineBlocking(item, originStock[item.id])) : []
  const insufficientOrigin = blockingItems.length > 0
  // Brief J: disponible en la sucursal ORIGEN del traslado (no el split Tienda/Almacén de
  // venta) — es aviso, nunca bloqueo, el faltante se resuelve en el AJUSTE de recepción.
  const trasladoDisponibleFor = (productId: number) => {
    const stock = originStock[productId]
    if (!stock) return 0
    return trasladoOrigenId === SUCURSAL_ALMACEN_ID ? stock.almacen : stock.tienda
  }
  // TAREA A: no line can be checked out at Bs 0 — adding an unpriced product to the cart is
  // fine, this only blocks at checkout time, mirroring insufficientOrigin's exact shape.
  const unpricedItems = cart.filter((item) => isLineUnpriced(item))
  const unpricedLine = unpricedItems.length > 0
  // Brief S11 Bloque C: un ítem personalizado no tiene producto_id ni presentación base —
  // registrar_venta no lo puede vender. Solo bloquea "Cobrar" (venta directa); Guardar
  // borrador/Cotización siguen habilitados, es exactamente el camino que sí lo soporta.
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [ticketOpen, setTicketOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [anticipoOpen, setAnticipoOpen] = useState(false)
  const customerLabel = customer ? customer.name : 'Cliente de mostrador'
  // TAREA 6 (Tanda 3): único mecanismo de venta suspendida (ver infrastructure/local/
  // suspendedSales.ts) — el legado `roari-suspended-sale` de una sola ranura se borró.
  const [hasSuspended, setHasSuspended] = useState(() => readSuspendedSales().length > 0)
  const suspend = () => {
    if (!cart.length) return
    // TAREA 4/12: persist the selected customer alongside the rest of the suspended sale
    // so restoring it later doesn't silently drop back to "Cliente de mostrador"; strip
    // stockTienda/stockAlmacen in Supabase mode (ver stripStockFields arriba).
    addSuspendedSale({
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      seller: sellerName || 'Usuario POS',
      channel,
      customer: customerLabel,
      cart,
      discount,
      total,
      customerId: customer?.id,
      customerName: customer?.name,
      customerDocument: customer?.documento,
    }, featureFlags.supabase ? stripStockFields : undefined)
    setHasSuspended(true)
    // Brief Caja-2 B3: marca la operación como cerrada por su cuenta (POST /end
    // reason:'suspendida') ANTES de clearOperation(), para que ese reset no la vuelva a
    // cerrar como 'cancelada'.
    notifyVentaSuspendida()
    // Brief S3: clearOperation (no clearCart) — suspender también tiene que soltar
    // cliente/canal/modo, o la próxima venta arranca pegada al cliente institucional
    // de la venta que se acaba de guardar para después.
    clearOperation()
    notify('Venta suspendida y guardada localmente')
  }
  // Restaura la más reciente (la lista está ordenada por unshift, la primera es la
  // última suspendida) — SuspendedSalesPage sigue siendo el lugar para elegir una
  // específica; este botón es el atajo rápido "seguir con lo último".
  const restore = () => {
    const [latest] = readSuspendedSales()
    if (!latest) { notify('No se pudo restaurar la venta'); return }
    loadSuspendedSale({
      channel: latest.channel as SalesChannel,
      cart: latest.cart,
      discount: latest.discount,
      customer: latest.customerId || latest.customerName ? { id: latest.customerId, name: latest.customerName ?? 'Cliente de mostrador', documento: latest.customerDocument } : null,
    })
    removeSuspendedSale(latest.id)
    setHasSuspended(readSuspendedSales().length > 0)
    notify('Venta suspendida restaurada')
  }
  const openDraft = () => {
    if (!cart.length) return
    const lines: WorkflowLine[] = cart.map((item) => ({
      id: crypto.randomUUID(),
      // Brief S11 Bloque C: un ítem personalizado no tiene productId real — crear_cotizacion
      // ya distingue por es_personalizado (isCustomItem), no por este campo, pero mandar un
      // productId inventado sería un dato falso que nadie necesita.
      productId: item.isCustomItem ? '' : String(item.id),
      name: item.nombre,
      sku: item.sku,
      quantity: item.cantidad,
      unitPriceCents: Math.round(item.precioAplicado * 100),
      discountBasisPoints: Math.round(item.descuento * 100),
      isCustomItem: item.isCustomItem,
      unitOfMeasure: item.isCustomItem ? item.unidadMedida : undefined,
      // TAREA 3 (Tanda 3): antes hardcodeado a 'Almacén', ignorando item.ubicacion —
      // se perdía el origen por línea, justo lo que el esquema soporta. Ídem
      // presentacionId/factorUnidadBase: sin propagarlos, "3 × Caja(24)" pasaba al
      // borrador como 3 unidades sueltas (el mismo bug que ya costó el descuadre de
      // registrar_venta facturando 72×50 en vez de 3×50).
      sourceLocation: item.isCustomItem ? undefined : item.ubicacion,
      presentacionId: item.presentacionId,
      factorUnidadBase: item.factorUnidadBase,
    }))
    onOpenDraftOrder({
      id: featureFlags.supabase ? '' : crypto.randomUUID(),
      number: '',
      // Brief S11 Bloque C1: el cliente ya seleccionado en el carrito viaja al borrador de
      // cotización — antes se perdía y había que volver a buscarlo. Sin cliente en el
      // carrito, el formulario abre vacío como siempre.
      customerId: customer?.id ?? '',
      customerName: customer?.name ?? '',
      channel: channel as QuoteDraft['channel'],
      status: 'draft',
      validUntil: sumarDiasIso(hoyLocal(), 15),
      terms: 'Contado',
      notes: '',
      generalDiscountCents: Math.round(discount * 100),
      createdAt: new Date().toISOString(),
      lines,
    })
  }
  // Brief J: cantidad viaja en unidad de PRESENTACIÓN, nunca en base — mandar base
  // cuando se eligió una caja de 24 multiplica el traslado por 24 (el mismo bug que
  // ya tuvimos en registrar_venta). Sin presentación activa, item.cantidad ya está
  // en unidad base, así que cantidadBase es lo correcto en ese caso.
  const [solicitando, setSolicitando] = useState(false)
  const solicitandoTraslado = useRef(false)
  const [trasladoCreado, setTrasladoCreado] = useState<TransferRecord | null>(null)
  const solicitarTraslado = async () => {
    if (!cart.length || solicitandoTraslado.current) return
    solicitandoTraslado.current = true
    setSolicitando(true)
    try {
      const creado = await transferService.create({
        motivo: trasladoMotivo,
        sucursalOrigenId: trasladoOrigenId,
        sucursalDestinoId: trasladoDestinoId,
        lines: cart.map((item) => ({
          productId: String(item.id),
          ...(item.presentacionId != null ? { presentacionId: item.presentacionId, cantidadPresentacion: item.cantidad } : { cantidadBase: item.cantidad }),
        })),
      })
      // Brief S3: clearOperation — un traslado creado no debería dejar el modo traslado
      // ni la dirección origen/destino pegados a la próxima operación.
      clearOperation()
      limpiarBorrador()
      notify('Solicitud de traslado creada')
      if (onTrasladoCreado) onTrasladoCreado(creado)
      else setTrasladoCreado(creado)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo crear la solicitud de traslado')
    } finally {
      solicitandoTraslado.current = false
      setSolicitando(false)
    }
  }
  // Brief S1: guardado explícito ("tipo Instagram"), cross-device vía borrador_operacion —
  // distinto del autosave silencioso de arriba (useBorrador) y de Suspender (que sí vacía
  // el carrito). No interrumpe la operación en curso: solo deja un checkpoint guardado.
  const [guardarBorradorOpen, setGuardarBorradorOpen] = useState(false)
  const [guardandoBorrador, setGuardandoBorrador] = useState(false)
  const [guardarBorradorError, setGuardarBorradorError] = useState('')
  const puedeGuardarBorrador = cart.length > 0 && (mode === 'venta' || mode === 'traslado' || mode === 'ventaDirecta')
  const guardarBorrador = async (titulo: string) => {
    setGuardandoBorrador(true)
    setGuardarBorradorError('')
    try {
      const contenido: BorradorContenido = mode === 'traslado'
        ? { tipo: 'TRASLADO', cart, trasladoMotivo, trasladoOrigenId, trasladoDestinoId }
        : mode === 'ventaDirecta'
          ? { tipo: 'VENTA_DIRECTA', cart, vtdUbicacionId, vtdPrecobrado }
          : { tipo: 'VENTA', channel, cart, discount, customer }
      await borradorOperacionService.save({ tipo: contenido.tipo, titulo: titulo || undefined, contenido })
      setGuardarBorradorOpen(false)
      notify('Borrador guardado — está en Borradores')
    } catch (error) {
      setGuardarBorradorError(error instanceof Error ? error.message : 'No se pudo guardar el borrador')
    } finally {
      setGuardandoBorrador(false)
    }
  }
  // Brief VTD 2.1/2.2: "Venta directa de almacén" — mismo carrito, cambia el destino
  // (abrir_venta) y qué se pide (ubicación de origen + modo de cobro). abrir_venta deja
  // la venta ABIERTA sin tocar Kardex; solo completar_venta (desde la bandeja) baja stock.
  const [vtdSubmitting, setVtdSubmitting] = useState(false)
  const vtdSubmittingRef = useRef(false)
  const [vtdError, setVtdError] = useState('')
  const [vtdRetailError, setVtdRetailError] = useState('')
  const [vtdPaymentOpen, setVtdPaymentOpen] = useState(false)
  const [vtdResult, setVtdResult] = useState<VentaDirectaRecord | null>(null)
  const vtdCashClosed = featureFlags.supabase && !sessionId
  const cobrarPedidoAlmacen = async (payments: SaleCheckoutPayment[]) => {
    if (!pedidoAlmacen || vtdUbicacionId == null || cart.length > 0 || vtdSubmitting || vtdSubmittingRef.current) return
    const razon = bloqueos(pedidoAlmacen.lineas)[0]
    if (razon) { setVtdError(razon); return }
    vtdSubmittingRef.current = true
    setVtdSubmitting(true)
    setVtdError('')
    try {
      const cobro = construirCobro(pedidoAlmacen.lineas)
      const r = await pedidoVendedorService.cobrarVtd({
        pedidoId: pedidoAlmacen.pedido.pedidoId, lineas: cobro.lineas, quitadas: cobro.quitadas, pagos: payments,
        sesionCajaId: sessionId ?? '', ubicacionId: vtdUbicacionId, clienteId: customer?.id,
      })
      const created = await ventaDirectaService.getById(r.ventaId)
      setVtdPaymentOpen(false)
      if (created) setVtdResult(created)
      clearOperation()
      limpiarBorrador()
      notify(r.reintento ? 'Este cobro ya estaba registrado. No se cobró dos veces.' : `${r.numero ?? 'VTD'} cobrada — envíala a Almacén Central`)
      if (payments.some((p) => p.method !== 'cash')) notify('Pago QR/transferencia pendiente de verificación del gerente')
    } catch (error) {
      setVtdError(error instanceof Error ? error.message : 'No se pudo cobrar la venta de almacén')
    } finally {
      vtdSubmittingRef.current = false
      setVtdSubmitting(false)
    }
  }
  const abrirVentaDirecta = async (payments?: SaleCheckoutPayment[]) => {
    if (pedidoAlmacen) { if (payments) await cobrarPedidoAlmacen(payments); return }
    // vtdSubmitting es estado de React: un doble clic/toque muy rápido invoca esta función
    // dos veces con el mismo valor de estado (no hay repintado entre medio), así que no
    // alcanza para bloquear la segunda llamada. El ref sí es síncrono entre llamadas.
    if (!cart.length || vtdUbicacionId == null || vtdSubmitting || vtdSubmittingRef.current) return
    vtdSubmittingRef.current = true
    setVtdSubmitting(true)
    setVtdError('')
    setVtdRetailError('')
    try {
      const created = await ventaDirectaService.abrir({
        lines: cart.map((item) => ({
          productId: String(item.id),
          presentacionId: item.presentacionId,
          cantidadPresentacion: item.cantidad,
          unitPriceCents: netUnitPriceCents(item),
          listPriceCents: Math.round(item.precioAplicado * 100),
        })),
        ubicacionId: vtdUbicacionId,
        cashSessionId: sessionId ?? '',
        payments,
        customerId: customer?.id,
        discountCents: Math.round(discount * 100),
        operationId,
      })
      setVtdPaymentOpen(false)
      setVtdResult(created)
      clearOperation()
      limpiarBorrador()
      notify(created.isRetry ? `Esta venta directa ya estaba abierta (${created.numero}). No se duplicó.` : `${created.numero} abierta — enviala a Almacén Central`)
      // El trigger de venta_pago deja QR/transferencia en PENDIENTE también por abrir_venta.
      if (payments?.some((p) => p.method === 'qr' || p.method === 'transfer')) notify('Pago QR/transferencia pendiente de verificación del gerente')
    } catch (error) {
      if (esErrorSoloRetail(error)) {
        setVtdPaymentOpen(false)
        setVtdRetailError(error instanceof Error ? error.message : 'La venta directa es solo para retail.')
      } else {
        setVtdError(error instanceof Error ? error.message : 'No se pudo abrir la venta directa')
      }
    } finally {
      vtdSubmittingRef.current = false
      setVtdSubmitting(false)
    }
  }
  /**
   * Brief Caja VTD tarea 3 — "Agregar VTD" desde el carrito de venta (modo 'venta', no
   * 'ventaDirecta': cobrar un VTD postcobrado es distinto de abrir uno nuevo). Las VTD
   * elegidas viven en su propio estado, no en el carrito de usePos — un VtdPorCobrar no
   * es un Product y forzarlo al mismo shape que CartItem contaminaría todo el motor de
   * carrito por un caso que ni siquiera comparte unidades/presentación/origen. Las referencias VTD se conservan en el cobro atómico combinado.
   */
  const almacen = useCajaAlmacen()
  const solicitarAlmacen = async () => {
    if (!cart.length || vtdUbicacionId === null || almacen.busy) return
    const nuevas = await almacen.createRequest({
      lineas: cart.map(item => ({ producto_id: Number(item.id), ...(item.presentacionId ? { presentacion_id: item.presentacionId, cantidad_presentacion: item.cantidad } : { cantidad_base: item.cantidad }), precio_unitario: netUnitPriceCents(item) / 100, precio_lista: item.precioAplicado })),
      ubicacion_id: vtdUbicacionId, cliente_id: customer?.id ? Number(customer.id) : null, descuento: Math.round(discount * 100) / 100,
    })
    if (!nuevas.length) return
    limpiarBorrador()
    // El QR que Almacén necesita se abre solo. Si no se puede leer, la solicitud ya quedó creada: no es un error.
    try {
      const venta = await ventaDirectaService.getById(String(nuevas[0]))
      if (!venta) throw new Error('VTD no encontrada')
      setVtdResult(venta)
      notify('Solicitud vinculada. Puedes agregar productos VTA y cobrar todo junto.')
    } catch {
      notify('Solicitud creada. Abre Ver QR para imprimir.')
    }
  }
  const [vtdCobroPickerOpen, setVtdCobroPickerOpen] = useState(false)
  const [vendedores, setVendedores] = useState<{id: string; nombre: string}[]>([])
  const [sellerError, setSellerError] = useState('')
  const [sellerRetry, setSellerRetry] = useState(0)
  useEffect(() => {
    if (!featureFlags.supabase) return
    let active = true
    void vendedoresCaja().then(data => { if (active) { setVendedores(data); setSellerError('') } }).catch(() => { if (active) setSellerError('No se pudieron consultar los vendedores.') })
    return () => { active = false }
  }, [sellerRetry])
  const verified = pedidoEnCarrito?.lineas.filter(l => l.verificada && !l.quitada) ?? []
  const pedidoBs = verified.reduce((sum,l) => sum+totalLineaCents(l),0)/100
  const pedidoBloqueo = pedidoEnCarrito ? bloqueos(pedidoEnCarrito.lineas)[0] : undefined
  const checkoutTotal = total + pedidoBs + vtdCobroSeleccionadas.reduce((sum,v) => sum+v.totalBs,0)
  const hasDocuments = !!pedidoEnCarrito || vtdCobroSeleccionadas.length > 0
  const hasCheckout = cart.length > 0 || verified.length > 0 || vtdCobroSeleccionadas.length > 0
  const customerMismatch = vtdCobroSeleccionadas.some(v => !!v.clienteId && v.clienteId !== customer?.id)
  const agregarVtdCobro = async (ventas: VtdPorCobrar[]) => {
    if (!(await almacen.link(ventas))) return
    setVtdCobroSeleccionadas(prev => [...prev, ...ventas.filter(v => !prev.some(p => p.ventaId === v.ventaId))])
    setVtdCobroPickerOpen(false)
  }
  const quitarVtdCobro = (ventaId: string) => { if (warehouseLocked) { notify('Resuelve el rechazo desde la operación con Almacén.'); return }; setVtdCobroSeleccionadas(prev => prev.filter(v => v.ventaId !== ventaId)) }
  // Un solo aviso para los motivos por línea (sin stock / sin precio), con salto a la primera.
  // Sin precio cuenta en todos los canales; sin stock solo donde bloquea el cobro (retail, documentos y mayoreo).
  const blockingCounts = channel === 'retail' || hasDocuments || channel === 'mayoreo'
  const fixLineItems = cart.filter((item) => unpricedItems.includes(item) || (blockingCounts && blockingItems.includes(item)))
  const goToFirstFixLine = () => {
    const first = fixLineItems[0]
    if (!first) return
    setSelectedLineId(first.id)
    requestAnimationFrame(() => document.querySelector('.cart-item-selected')?.scrollIntoView?.({ block: 'nearest' }))
  }
  const fixLinesButton = fixLineItems.length > 0 && <button type="button" className="cart-fix-lines" onClick={goToFirstFixLine}><span>{fixLineItems.length} {fixLineItems.length === 1 ? 'línea' : 'líneas'} para corregir</span><span>Ir a la primera →</span></button>
  const sellerLabel = pedidoEnCarrito?.pedido.vendedor ?? vendedores.find(v => v.id === vendedorId)?.nombre ?? (vendedorId ? 'Asignado' : 'Sin asignar')
  const modeLabel = mode === 'traslado' ? 'Traslado' : mode === 'ventaDirecta' ? 'Venta directa' : 'Venta'
  // Escritorio: control visible bajo el encabezado (con su atajo en el title). Celular: el menú «⋯» de siempre.
  const esCelular = useEsCelular()
  const lineActionsHelp = useId()
  const newSaleLayout = mode === 'venta' && (desktopLayout || esCelular)
  const cartUnits = cart.reduce((sum, item) => sum + item.cantidad, 0)
  const modeButtons = (conAtajo: boolean) => {
    const venta = <button type="button" data-pos-action="mode-venta" className={mode === 'venta' ? 'active' : ''} disabled={!!pedidoAlmacen} onClick={() => setMode('venta')} title={conAtajo ? 'Venta (Alt+V)' : 'Venta'}><ShoppingCart /><span>Venta</span></button>
    const traslado = <button type="button" data-pos-action="mode-traslado" className={mode === 'traslado' ? 'active' : ''} disabled={hasDocuments} onClick={() => setMode('traslado')} title={conAtajo ? 'Traslado (Alt+T)' : 'Traslado'}><Truck /><span>Traslado</span></button>
    const ventaDirecta = featureFlags.ventaDirectaAlmacen && <button type="button" data-pos-action="mode-venta-directa" className={mode === 'ventaDirecta' ? 'active' : ''} disabled={hasDocuments} onClick={() => setMode('ventaDirecta')} aria-label="Venta directa de almacén" title={conAtajo ? 'Venta directa (Alt+R)' : 'Venta directa de almacén'}><Warehouse /><span>Venta directa</span></button>
    // Escritorio: Venta · Venta directa · Traslado. Celular: el orden del menú de siempre.
    return conAtajo ? <>{venta}{ventaDirecta}{traslado}</> : <>{venta}{traslado}{ventaDirecta}</>
  }
  const ModeIcon = mode === 'traslado' ? Truck : mode === 'ventaDirecta' ? Warehouse : ShoppingCart
  const vendedorPicker = <details className="cart-seller-details">
          <summary title={sellerLabel}>{!desktopLayout && <>Vend.: </>}<strong>{sellerLabel}</strong></summary>
          <div className="cart-seller-field"><label>Venta realizada por{pedidoEnCarrito ? <strong>{pedidoEnCarrito.pedido.vendedor}</strong> : <select aria-label="Venta realizada por" disabled={warehousePaid} value={vendedorId ?? ''} onChange={e => setVendedorId(e.target.value || undefined)}><option value="">Sin vendedor asignado</option>{vendedores.map(v => <option key={v.id} value={v.id}>{v.nombre}</option>)}</select>}</label></div>
        </details>
  const botonSuspender = <button type="button" data-pos-action="suspend" disabled={warehouseLocked || !cart.length || hasDocuments}
    title={puedeGuardarBorrador && !warehousePaid ? 'Suspender · Mayús + clic para guardar borrador' : undefined}
    onClick={(event) => {
      if (event.shiftKey && puedeGuardarBorrador && !warehousePaid) setGuardarBorradorOpen(true)
      else suspend()
    }}>{desktopLayout && <CirclePause size={14} aria-hidden />} Suspender <kbd>F8</kbd></button>
  return <aside id={desktopLayout ? 'seller-sale-cart' : undefined} tabIndex={desktopLayout ? -1 : undefined}
    aria-label={desktopLayout ? 'Carrito' : undefined} data-mode={mode}
    className={`cart-panel ${mode !== 'traslado' ? 'cart-panel-light' : ''} ${creditorCustomer ? 'cart-acreedor' : ''}`}>
    <CajaAlmacenPanel notify={notify} onGoToCash={onGoToCash} />
    {borradorPendiente && !warehouseLocked && <BorradorBanner guardadoEn={borradorPendiente.guardadoEn} onRetomar={retomarBorrador} onDescartar={descartarBorrador} />}
    <div className="cart-header">
      {desktopLayout && <div className="seller-cart-mode" data-mode={mode}>
        <button type="button" className="seller-cart-mode-main" title="Cambiar entre Venta y VTD. Mayús + clic para Traslado"
          aria-label={`Modo actual: ${modeLabel}`}
          disabled={!!pedidoAlmacen || hasDocuments}
          onClick={(event) => {
            if (event.shiftKey) setMode(mode === 'traslado' ? 'venta' : 'traslado')
            else if (mode === 'venta' && featureFlags.ventaDirectaAlmacen) setMode('ventaDirecta')
            else if (mode !== 'venta') setMode('venta')
          }}><ModeIcon key={mode} aria-hidden /></button>
        <details className="seller-action-disclosure" onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        }}>
          <summary aria-label="Modos del carrito"><ChevronDown size={15} aria-hidden /></summary>
          <div className="seller-action-options" role="group" aria-label="Modo de operación" onClick={(event) => {
            if ((event.target as HTMLElement).closest('button:not(:disabled)')) {
              const menu = event.currentTarget.closest('details')
              if (menu) { menu.open = false; menu.querySelector('summary')?.focus() }
            }
          }}>{modeButtons(true)}</div>
        </details>
      </div>}
      <h2>{desktopLayout && mode === 'venta' ? 'Carrito' : modeLabel} <b>#{operationNumber}</b></h2>
      {mode === 'venta' && <span className="channel-badge" title={channelNames[channel]}>
        {desktopLayout ? `${fmtQty(cartUnits)} ${cartUnits === 1 ? 'unidad' : 'unidades'}` : channelNames[channel]}
      </span>}
      {mode === 'venta' && !desktopLayout && vendedorPicker}
      {esCelular && <details className="cart-operation-menu">
        <summary aria-label="Cambiar modo de operación" title="Cambiar modo de operación"><MoreHorizontal /></summary>
        <div className="modo-group" role="group" aria-label="Modo de operación" onClick={event => { if ((event.target as HTMLElement).closest('button:not(:disabled)')) event.currentTarget.closest('details')?.removeAttribute('open') }}>
          {modeButtons(false)}
        </div>
      </details>}
    </div>
    {!esCelular && !desktopLayout && <div className="modo-group modo-group-visible" role="group" aria-label="Modo de operación">{modeButtons(true)}</div>}
    {mode === 'traslado'
      ? <TrasladoTargetPicker origenId={trasladoOrigenId} destinoId={trasladoDestinoId} isAdmin={isAdmin} onInvertir={() => setTrasladoDireccion(trasladoDestinoId, trasladoOrigenId)} />
      : mode === 'ventaDirecta'
        ? <><VtdUbicacionPicker value={vtdUbicacionId} onChange={setVtdUbicacionId} />{pedidoAlmacen ? <p className="cash-closed-notice">Venta de almacén de {pedidoAlmacen.pedido.vendedor}: se cobra ahora y sale como VTD para que almacén entregue.</p> : almacen.managed ? <p className="cash-closed-notice">Solicita el material y continúa con la VTA en esta misma operación. Cobrarás todo junto.</p> : <div className="vtd-modo-cobro" role="group" aria-label="Modo de cobro"><button type="button" className={vtdPrecobrado ? 'active' : ''} onClick={() => setVtdPrecobrado(true)}>Cobrar ahora</button><button type="button" className={!vtdPrecobrado ? 'active' : ''} onClick={() => setVtdPrecobrado(false)}>Cobrar después en caja</button></div>}</>
        : <div className="cart-toolbar">
            {desktopLayout ? <>
              <div className="seller-cart-customer"><span>Cliente</span><CustomerPicker channel={channel} notify={notify} /></div>
              <div className="seller-cart-vendor"><span>Vendedor</span>{vendedorPicker}</div>
            </> : <CustomerPicker channel={channel} notify={notify} />}
            {desktopLayout && cart.length > 0 && <small className="seller-line-help" id={lineActionsHelp}>Alt + clic cambia origen. Ctrl + clic elimina.<br />Usa ← → sobre el botón para elegir.</small>}
            <details className="cart-add-menu">
              <summary>+ Agregar{pedidosVendedorEnEspera > 0 && showPedidoAction && <span className="cart-add-badge" aria-hidden="true">{pedidosVendedorEnEspera}</span>}</summary>
              <div className="cart-add-items" role="group" aria-label="Agregar a la venta" onClick={event => { if ((event.target as HTMLElement).closest('button:not(:disabled)')) event.currentTarget.closest('details')?.removeAttribute('open') }}>
                <button type="button" data-pos-action="custom-item" disabled={warehousePaid} onClick={() => setCustomItemOpen(true)} title="Agrega un producto que no está en el catálogo. No mueve inventario."><i className="cart-add-square cart-add-square-custom" aria-hidden="true" /><span>Ítem personalizado</span><kbd>F10</kbd></button>
                <button type="button" data-pos-action="agregar-vtd" disabled={!sessionId} onClick={() => setVtdCobroPickerOpen(true)} aria-label="Agregar VTD por cobrar" title="Selecciona una venta directa pendiente de pago y cóbrala junto a los productos de esta venta."><i className="cart-add-square cart-add-square-vtd" aria-hidden="true" /><span>VTD por cobrar</span><kbd>Alt+K</kbd></button>
                {showPedidoAction && <button type="button" data-pos-action="pedido-vendedor" disabled={!sessionId} onClick={() => onOpenPedidosVendedor?.()} aria-label={`${pedidoEnCarrito ? `Revisar pedido de vendedor ${pedidoEnCarrito.pedido.codigo}` : 'Pedido de vendedor'}${pedidosVendedorEnEspera > 0 ? `, ${pedidosVendedorEnEspera} en espera` : ''}`} title={pedidoEnCarrito ? `Revisa los productos de ${pedidoEnCarrito.pedido.codigo}.` : 'Abre un pedido de vendedor, verifica sus productos y añádelos al carrito para cobrarlos.'}><i className="cart-add-square cart-add-square-pedido" aria-hidden="true" /><span>{pedidoEnCarrito ? `Revisar ${pedidoEnCarrito.pedido.codigo}` : 'Pedido de vendedor'}</span>{pedidosVendedorEnEspera > 0 && <span className="cart-add-pill" aria-label={`${pedidosVendedorEnEspera} en espera`}>{pedidosVendedorEnEspera} en espera</span>}</button>}
              </div>
            </details>
          </div>}
    {mode === 'venta' && <>
      {customer && <SaldoBadge clienteId={customer.id} />}
      {creditorCustomer && <div className="credit-cart-notice" role="status"><HandCoins /><div><strong>Cliente con saldo a favor</strong><span>Confirmado: Bs {money(Math.abs(customerBalance!.saldoConfirmado))}</span><small>Disponible para esta venta: Bs {money(customerBalance!.disponible)}</small></div></div>}
      {sellerError && <small className="cart-seller-error" role="alert">{sellerError} <button type="button" onClick={() => setSellerRetry(n => n+1)}>Reintentar</button></small>}
    </>}
    {desktopLayout && mode === 'venta' && <div className="seller-cart-list-start">
      <button type="button" className="seller-cart-custom" aria-label="Agregar ítem personalizado"
        title="Agregar ítem personalizado (F10)" disabled={warehousePaid} onClick={() => setCustomItemOpen(true)}><Plus size={18} aria-hidden /></button>
    </div>}
    {mode !== 'venta' && <div className="cart-list-heading"><span>{mode === 'traslado' ? 'Detalle del traslado' : 'Detalle de la venta directa'}</span><b>{cart.reduce((sum, item) => sum + item.cantidad, 0)} artículos</b></div>}<div className="cart-list">{cart.length ? cart.map((item) => <CartItem item={item} key={item.id} sellerLayout={newSaleLayout} actionHelp={desktopLayout && mode === 'venta' ? lineActionsHelp : undefined} onEdit={(viaKeyboard) => { editViaKeyboard.current = viaKeyboard; setEditing(item) }} originStock={mode === 'venta' ? originStock[item.id] : undefined} onSetOrigin={mode === 'venta' ? (loc) => updateItem(item.id, { ubicacion: loc, origenManual: true }) : undefined} onRequestTransfer={mode === 'venta' && onRequestTransfer ? (shortfall) => onRequestTransfer({ productId: String(item.id), productName: item.nombre, productSku: item.sku, quantity: shortfall }) : undefined} trasladoDisponible={mode === 'traslado' ? trasladoDisponibleFor(item.id) : undefined} almacenDisponible={mode === 'ventaDirecta' && originStock[item.id] ? { vendible: originStock[item.id].almacenVendible, reservado: originStock[item.id].almacenReservado } : undefined} />) : !hasDocuments ? <div className="empty-cart"><div><ShoppingCart /></div><h3>Tu carrito está vacío</h3><p>Agrega productos del catálogo para comenzar {mode === 'traslado' ? 'un traslado' : mode === 'ventaDirecta' ? 'una venta directa' : 'una venta'}.</p></div> : null}
      {(mode === 'venta' || pedidoAlmacen) && pedidoEnCarrito && <section className="cart-pedido-group"><header><i className="cart-add-square cart-add-square-pedido" aria-hidden="true" /><strong>{pedidoEnCarrito.pedido.codigo}</strong><span>· {pedidoEnCarrito.pedido.vendedor} · {verified.length} de {pedidoEnCarrito.lineas.filter(l => !l.quitada).length} verificadas</span><button type="button" onClick={onOpenPedidosVendedor}>Revisar</button></header>{verified.map(l => <div className="checkout-pedido-line" key={l.key}><span><strong>{l.nombre}</strong><small>✓ Verificado · {l.cantidad} {l.presentacionNombre ?? l.unidadMedida ?? 'unidades'}</small></span><b>Bs {money(totalLineaCents(l)/100)}</b></div>)}{pedidoBloqueo && <p role="status">{pedidoBloqueo}</p>}</section>}
      {mode === 'venta' && vtdCobroSeleccionadas.map((v) => (
        <div className="cart-line vtd-cobro-line" key={v.ventaId}>
          <i className="cart-add-square cart-add-square-vtd" aria-hidden="true" />
          <span><strong>{v.numero ?? `#${v.ventaId}`}</strong> · {v.clienteNombre ?? 'Cliente de mostrador'}</span>
          <b>Bs {money(v.totalBs)}</b>
          <button type="button" aria-label={`Quitar ${v.numero}`} disabled={warehouseLocked} onClick={() => quitarVtdCobro(v.ventaId)}>×</button>
        </div>
      ))}
      {showUndoBar && <div className="cart-undo-bar" role="status"><span>Quitaste <strong>{lastRemoved.item.nombre}</strong></span><button type="button" onClick={() => undoLastRemove()}>Deshacer <kbd>Ctrl+Z</kbd></button></div>}
    </div>
    {customItemOpen && <SellerCustomItemDialog title="Agregar ítem personalizado" subtitle="Venta de mostrador · Sin movimiento de inventario"
      action="Agregar al carrito" onClose={() => setCustomItemOpen(false)} onConfirm={addCustomItem} />}
    {mode === 'traslado' ? (
      <div className="cart-summary cart-summary-traslado">
        <div><span>Líneas</span><strong>{cart.length}</strong></div>
        <div><span>Unidades base</span><strong>{fmtQty(cart.reduce((sum, item) => sum + item.cantidad * (item.factorUnidadBase ?? 1), 0))}</strong></div>
      </div>
    ) : (
      <div className="cart-summary">
        <div className="cart-summary-meta">
          <span className="cart-product-count">{cart.length} {cart.length === 1 ? 'producto' : 'productos'} · {fmtQty(cart.reduce((sum, item) => sum + item.cantidad, 0))} uds</span>
          <button
            type="button"
            className="cart-chrome-toggle"
            aria-pressed={chromeCollapsed}
            onClick={() => setChromeCollapsed((v) => !v)}
          >{breakdownCollapsed ? <>+ Descuento <kbd>F7</kbd></> : 'Ocultar descuento'}</button>
        </div>
        <div className="cart-summary-breakdown" hidden={breakdownCollapsed}>
          <div className="cart-summary-breakdown-inner">
            <div><span>Subtotal de mostrador</span><strong>Bs {money(subtotal)}</strong></div>{mode === 'venta' && hasDocuments && <div><span>Pedido / VTD</span><strong>Bs {money(checkoutTotal-total)}</strong></div>}
            <div className="discount-line"><label>Descuento</label><span>Bs <NumberField ariaLabel="Descuento general" min={0} max={subtotal} placeholder="0.00" value={discount} onCommit={setDiscount} /></span></div>
          </div>
        </div>
        <div className={`grand-total${desktopLayout ? ' seller-grand-total' : ''}`}>
          {desktopLayout && <dl className="seller-grand-total-breakdown">
            <div><dt>Subtotal</dt><dd>Bs {money(subtotal)}</dd></div>
            <div><dt>Descuento</dt><dd>Bs {money(discount)}</dd></div>
            {mode === 'venta' && hasDocuments && <div><dt>Pedido / VTD</dt><dd>Bs {money(checkoutTotal - total)}</dd></div>}
          </dl>}
          <span>Total</span>
          <strong>Bs {money(mode === 'venta' || pedidoAlmacen ? checkoutTotal : total)}</strong>
        </div>
      </div>
    )}
    <div className="cart-actions">{mode === 'venta' && !cart.length && !vtdCobroSeleccionadas.length && hasSuspended && <button className="restore-button" onClick={restore}><RotateCcw /> Restaurar venta suspendida</button>}
    {mode === 'traslado' ? (
      <button data-pos-action="solicitar-traslado" className="pay-button" disabled={!cart.length || solicitando} onClick={() => void solicitarTraslado()}><Truck /> {solicitando ? 'Solicitando…' : 'Solicitar traslado'}</button>
    ) : mode === 'ventaDirecta' ? (<>
      {vtdCashClosed && <button className="cash-closed-notice" onClick={onGoToCash}>Caja cerrada — abrí la caja para poder abrir una venta directa</button>}
      {vtdUbicacionId == null && <p className="cash-closed-notice">Elegí la ubicación de origen en Almacén Central.</p>}
      {vtdRetailError && <p className="cash-closed-notice">{vtdRetailError} <button type="button" className="vtd-retail-error-link" onClick={openDraft}>Crear cotización</button></p>}
      {vtdError && <p className="cash-closed-notice">{vtdError}</p>}
      {pedidoAlmacen && cart.length > 0 && <p className="cash-closed-notice">Quita los productos sueltos del carrito: la venta de almacén se cobra sola. Si falta algo, agrégalo en la revisión del pedido.</p>}
      {pedidoAlmacen && pedidoBloqueo && <p className="cash-closed-notice">{pedidoBloqueo}</p>}
      {pedidoAlmacen ? <button data-pos-action="cobrar-pedido-almacen" className="pay-button" disabled={vtdCashClosed || vtdUbicacionId == null || vtdSubmitting || !!pedidoBloqueo || cart.length > 0} onClick={() => setVtdPaymentOpen(true)}><Warehouse /> {vtdSubmitting ? 'Cobrando…' : 'Cobrar y mandar a almacén'} <span>Bs {money(pedidoBs)}</span></button> : <button data-pos-action="abrir-venta-directa" className="pay-button" disabled={!cart.length || vtdCashClosed || vtdUbicacionId == null || vtdSubmitting || almacen.busy} onClick={() => almacen.managed ? void solicitarAlmacen() : vtdPrecobrado ? setVtdPaymentOpen(true) : void abrirVentaDirecta()}><Warehouse /> {almacen.managed ? (almacen.busy ? 'Solicitando…' : 'Solicitar a Almacén') : vtdSubmitting ? 'Abriendo…' : vtdPrecobrado ? 'Cobrar y abrir' : 'Abrir venta directa'} <span>Bs {money(total)}</span></button>}
    </>) : (channel === 'retail' || hasDocuments) ? <>
      {cashClosed && <button className="cash-closed-notice" onClick={onGoToCash}>Caja cerrada — abrí la caja para poder cobrar</button>}
      {customerMismatch && <p className="cash-closed-notice">Selecciona el mismo cliente de la VTD para cobrar todo junto.</p>}
      {pedidoBloqueo && <p className="cash-closed-notice">{pedidoBloqueo}</p>}
      {fixLinesButton}
      <button data-pos-action="pay" className="pay-button" disabled={warehousePaid || almacen.busy || !hasCheckout || cashClosed || insufficientOrigin || unpricedLine || !!pedidoBloqueo || customerMismatch} onClick={() => setPaymentOpen(true)}><HandCoins /> {hasDocuments ? 'Cobrar todo' : 'Cobrar'} <kbd>F9</kbd></button>
    </> : <>
      {/* TAREA 3 (Tanda 3): "Cotización" y "Crear pedido" llamaban las dos a openDraft()
          sin ningún argumento que las diferenciara — hacían exactamente lo mismo. Ambas
          terminan abriendo el mismo editor de cotización (onOpenDraftOrder siempre navega
          a Cotizaciones), así que "Crear pedido" prometía algo que no hacía. Se decidió
          dejar un solo botón acá; convertir una cotización en pedido ya es un paso propio
          del editor de Cotizaciones (convertir_cotizacion_a_pedido). */}
      <button className="draft-button" disabled={!cart.length} onClick={openDraft}><FileText /> Crear cotización</button>{fixLinesButton}<button data-pos-action="pay" className="pay-button" disabled={!cart.length || (channel === 'mayoreo' && (unpricedLine || insufficientOrigin))} onClick={() => channel === 'mayoreo' ? setPaymentOpen(true) : setAnticipoOpen(true)}><HandCoins /> {channel === 'mayoreo' ? 'Cobrar' : 'Registrar anticipo'} <kbd>F9</kbd></button></>}
      {(puedeGuardarBorrador || (mode === 'venta' && (channel === 'retail' || hasDocuments))) && <div className="cart-secondary-row">
        {mode === 'venta' && (channel === 'retail' || hasDocuments) && <>
          {desktopLayout ? <div className="seller-suspend-group">
            {botonSuspender}
            <details className="seller-action-disclosure" onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
            }} onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.preventDefault()
                event.currentTarget.open = false
                event.currentTarget.querySelector('summary')?.focus()
              }
            }}>
              <summary aria-label="Más acciones de la venta"><ChevronDown size={15} aria-hidden /></summary>
              <div className="seller-action-options" onClick={(event) => {
                if ((event.target as HTMLElement).closest('button:not(:disabled)')) event.currentTarget.closest('details')?.removeAttribute('open')
              }}>
                {puedeGuardarBorrador && <button type="button" disabled={warehousePaid} onClick={() => setGuardarBorradorOpen(true)}><FileText size={15} aria-hidden /> Guardar borrador</button>}
                <button type="button" onClick={() => setReviewOpen(true)} disabled={warehouseLocked || !cart.length || hasDocuments}>Revisar venta</button>
              </div>
            </details>
          </div> : botonSuspender}
          <button type="button" onClick={() => setTicketOpen(true)} disabled={warehouseLocked || !cart.length || hasDocuments}>
            {desktopLayout && <Printer size={14} aria-hidden />} Ticket previo
          </button>
          {!desktopLayout && <button type="button" aria-label="Revisar venta" onClick={() => setReviewOpen(true)} disabled={warehouseLocked || !cart.length || hasDocuments}>Revisar</button>}
        </>}
        {puedeGuardarBorrador && (!desktopLayout || mode !== 'venta' || (channel !== 'retail' && !hasDocuments)) && <button type="button" aria-label="Guardar borrador"
          disabled={warehousePaid} title="Guarda un borrador sin interrumpir la operación en curso" onClick={() => setGuardarBorradorOpen(true)}>Guardar</button>}
      </div>}
    </div>
    {editing && <EditCartItemModal item={editing} canRemove={newSaleLayout && !warehousePaid} onClose={() => { setEditing(null); if (editViaKeyboard.current) { editViaKeyboard.current = false; requestAnimationFrame(focusPosSearch) } }} />}{paymentOpen && <PaymentModal onClose={() => setPaymentOpen(false)} onCheckoutSuccess={() => invalidateOriginStock()} />}{ticketOpen && <TicketPreviewModal onClose={() => setTicketOpen(false)} />}
    {vtdPaymentOpen && <VtdPaymentModal total={pedidoAlmacen ? pedidoBs : total} submitting={vtdSubmitting} error={vtdError} onClose={() => setVtdPaymentOpen(false)} onConfirm={(payments) => void abrirVentaDirecta(payments)} />}
    {vtdResult && <VtdTicketPreviewModal venta={vtdResult} onClose={() => setVtdResult(null)} />}
    {trasladoCreado && <Modal title="Solicitud de traslado creada" subtitle={trasladoCreado.numero} onClose={() => setTrasladoCreado(null)}>
      <div className="modal-body"><TrasladoQr id={trasladoCreado.id} numero={trasladoCreado.numero} /></div>
      <footer className="modal-actions"><button className="primary-button" onClick={() => setTrasladoCreado(null)}>Listo</button></footer>
    </Modal>}
    {vtdCobroPickerOpen && <CobrarVtdPickerModal yaSeleccionadas={vtdCobroSeleccionadas.map((v) => v.ventaId)} onClose={() => setVtdCobroPickerOpen(false)} onAdd={agregarVtdCobro} />}
    {guardarBorradorOpen && <GuardarBorradorModal submitting={guardandoBorrador} error={guardarBorradorError} onClose={() => setGuardarBorradorOpen(false)} onConfirm={(titulo) => void guardarBorrador(titulo)} />}
    {anticipoOpen && <AnticipoPago cliente={customer} onClose={() => setAnticipoOpen(false)} notify={notify} />}
    {reviewOpen && <CartReview items={cart} channel={channel} originStock={originStock} customer={customer} subtotal={subtotal} discount={discount} total={total} onClose={() => setReviewOpen(false)} onCheckout={() => { setReviewOpen(false); setPaymentOpen(true) }} />}
  </aside>
}
