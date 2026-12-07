import { FileText, HandCoins, PauseCircle, Plus, Printer, RotateCcw, Truck, Warehouse } from 'lucide-react'
import {
  Button, CartDocument, CartField, CartMessage, CartStack, CartTotals, FooterRow, Segmented, SplitButton, VentaView, inlineInputClass,
  type ButtonProps, type CartMode, type CartPanelProps, type MenuItem,
} from '../ui'
import { featureFlags } from '../config/featureFlags'
import { totalLineaCents } from '../domain/sales/pedidoCaja'
import type { PendingTransferRequest } from '../features/transfers/TransfersPage'
import { BorradorBanner } from './BorradorBanner'
import { CajaAlmacenPanel } from './CajaAlmacenPanel'
import { CustomerPicker } from './CustomerPicker'
import { LegacyBlock } from './LegacyBlock'
import { NumberField } from './NumberField'
import { SaldoBadge } from './SaldoBadge'
import { TrasladoTargetPicker } from './TrasladoTargetPicker'
import { VtdUbicacionPicker } from './VtdUbicacionPicker'
import { CartDialogs } from './sale/CartDialogs'
import { SaleKitLine } from './sale/SaleKitLine'
import { useSaleKitCatalog } from './sale/SaleKitCatalog'
import { toCartMode, toCents, toLineView, toPosMode } from './sale/saleKitMappers'
import { useCartOperation, type CartOperationProps } from './sale/useCartOperation'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtQty = (n: number) => n.toLocaleString('es-BO', { maximumFractionDigits: 2 })
const noop = () => {}

export interface DesktopSaleKitProps extends CartOperationProps {
  search: string
  setSearch: (search: string) => void
  category: string
  setCategory: (category: string) => void
  cashOpen: boolean
  onOpenCash: () => void
  onNew: () => void
  newBlocked: boolean
  onRegistrarPago: () => void
  onGoToCash: () => void
  onRequestTransfer?: (request: PendingTransferRequest) => void
}

/** Venta de escritorio con el kit de interfaz. Las reglas viven en useCartOperation, useCartLine y useCatalog. */
export function DesktopSaleKit(props: DesktopSaleKitProps) {
  const { search, setSearch, category, setCategory, cashOpen, onOpenCash, onNew, newBlocked, onRegistrarPago, onGoToCash, onRequestTransfer, notify } = props
  const op = useCartOperation(props)
  const catalog = useSaleKitCatalog(search, setSearch, category, setCategory)
  const {
    warehouseLocked, warehousePaid, pedidoEnCarrito, vtdCobroSeleccionadas, vendedorId, setVendedorId, channel, cart, subtotal, total, discount, setDiscount,
    operationNumber, updateItem, customer, mode, setMode, trasladoOrigenId, trasladoDestinoId, setTrasladoDireccion, vtdUbicacionId, setVtdUbicacionId,
    vtdPrecobrado, setVtdPrecobrado, lastRemoved, undoLastRemove, sessionId, pedidoAlmacen, customerBalance, creditorCustomer, cashClosed, setCustomItemOpen,
    showPedidoAction, showUndoBar, isAdmin, borradorPendiente, descartarBorrador, retomarBorrador, originStock, insufficientOrigin, trasladoDisponibleFor,
    unpricedLine, setPaymentOpen, setTicketOpen, setReviewOpen, setAnticipoOpen, hasSuspended, suspend, restore, openDraft, solicitando, solicitarTraslado,
    setGuardarBorradorOpen, puedeGuardarBorrador, vtdSubmitting, vtdError, vtdRetailError, setVtdPaymentOpen, vtdCashClosed, abrirVentaDirecta, almacen,
    solicitarAlmacen, setVtdCobroPickerOpen, vendedores, sellerError, setSellerRetry, verified, pedidoBs, pedidoBloqueo, checkoutTotal, hasDocuments,
    hasCheckout, customerMismatch, quitarVtdCobro, fixLineItems, goToFirstFixLine, onOpenPedidosVendedor, pedidosVendedorEnEspera,
  } = op
  const cartMode = toCartMode(mode)
  const sale = mode === 'venta'
  const retailLike = channel === 'retail' || hasDocuments

  const changeMode = (next: CartMode) => {
    if (next === 'vtd' && !featureFlags.ventaDirectaAlmacen) return
    setMode(toPosMode(next))
  }

  const documentItems: MenuItem[] = !sale ? [] : [
    { key: 'vtd-cobro', label: 'Agregar VTD por cobrar', icon: Warehouse, disabled: !sessionId, data: { 'data-pos-action': 'agregar-vtd' }, onSelect: () => setVtdCobroPickerOpen(true) },
    ...(showPedidoAction ? [{
      key: 'pedido', label: `${pedidoEnCarrito ? `Revisar ${pedidoEnCarrito.pedido.codigo}` : 'Pedido de vendedor'}${pedidosVendedorEnEspera > 0 ? ` · ${pedidosVendedorEnEspera} en espera` : ''}`, icon: FileText,
      disabled: !sessionId, data: { 'data-pos-action': 'pedido-vendedor' }, onSelect: () => onOpenPedidosVendedor?.(),
    } satisfies MenuItem] : []),
  ]

  const hayAlmacen = Boolean(almacen.record?.operacion || almacen.error || almacen.enEspera > 0)
  const beforeHead = <>
    {hayAlmacen && <LegacyBlock bare><CajaAlmacenPanel notify={notify} onGoToCash={onGoToCash} /></LegacyBlock>}
    {borradorPendiente && !warehouseLocked && <LegacyBlock bare><BorradorBanner guardadoEn={borradorPendiente.guardadoEn} onRetomar={retomarBorrador} onDescartar={descartarBorrador} /></LegacyBlock>}
  </>

  const settings = mode === 'traslado'
    ? <LegacyBlock bare><TrasladoTargetPicker origenId={trasladoOrigenId} destinoId={trasladoDestinoId} isAdmin={isAdmin} onInvertir={() => setTrasladoDireccion(trasladoDestinoId, trasladoOrigenId)} /></LegacyBlock>
    : mode === 'ventaDirecta'
      ? <>
          <LegacyBlock bare><VtdUbicacionPicker value={vtdUbicacionId} onChange={setVtdUbicacionId} /></LegacyBlock>
          <CartStack>
            {pedidoAlmacen
              ? <CartMessage>Venta de almacén de {pedidoAlmacen.pedido.vendedor}: se cobra ahora y sale como VTD para que almacén entregue.</CartMessage>
              : almacen.managed
                ? <CartMessage>Solicita el material y continúa con la VTA en esta misma operación. Cobrarás todo junto.</CartMessage>
                : <Segmented size="sm" label="Modo de cobro" value={vtdPrecobrado ? 'ahora' : 'despues'} onChange={(key) => setVtdPrecobrado(key === 'ahora')}
                    items={[{ key: 'ahora', label: 'Cobrar ahora' }, { key: 'despues', label: 'Cobrar después en caja' }]} />}
          </CartStack>
        </>
      : undefined

  const afterSettings = sale && <>
    {customer && <LegacyBlock bare><SaldoBadge clienteId={customer.id} /></LegacyBlock>}
    {(creditorCustomer || sellerError || (showPedidoAction && pedidosVendedorEnEspera > 0)) && <CartStack>
      {creditorCustomer && <CartMessage tone="ok" role="status">Cliente con saldo a favor. Confirmado: Bs {money(Math.abs(customerBalance!.saldoConfirmado))} · disponible para esta venta: Bs {money(customerBalance!.disponible)}</CartMessage>}
      {sellerError && <CartMessage tone="error" role="alert">{sellerError} <button type="button" onClick={() => setSellerRetry((n) => n + 1)}>Reintentar</button></CartMessage>}
      {showPedidoAction && pedidosVendedorEnEspera > 0 && <Button size="sm" variant="soft" icon={FileText} disabled={!sessionId} onClick={() => onOpenPedidosVendedor?.()}>
        {pedidosVendedorEnEspera} {pedidosVendedorEnEspera === 1 ? 'pedido de vendedor en espera' : 'pedidos de vendedor en espera'}
      </Button>}
    </CartStack>}
  </>

  const verPedido = (sale || pedidoAlmacen) && pedidoEnCarrito
  const afterLines = <CartStack>
    {verPedido && <>
      <CartDocument title={pedidoEnCarrito.pedido.codigo}
        detail={`${pedidoEnCarrito.pedido.vendedor} · ${verified.length} de ${pedidoEnCarrito.lineas.filter((l) => !l.quitada).length} verificadas`}
        amount={toCents(pedidoBs)} action={<Button size="sm" onClick={() => onOpenPedidosVendedor?.()}>Revisar</Button>} />
      {verified.map((l) => <CartDocument key={l.key} title={l.nombre} detail={`✓ Verificado · ${l.cantidad} ${l.presentacionNombre ?? l.unidadMedida ?? 'unidades'}`} amount={totalLineaCents(l)} />)}
      {pedidoBloqueo && <CartMessage role="status">{pedidoBloqueo}</CartMessage>}
    </>}
    {sale && vtdCobroSeleccionadas.map((v) => <CartDocument key={v.ventaId} title={v.numero ?? `#${v.ventaId}`} detail={v.clienteNombre ?? 'Cliente de mostrador'} amount={toCents(v.totalBs)}
      action={<Button size="sm" aria-label={`Quitar ${v.numero}`} disabled={warehouseLocked} onClick={() => quitarVtdCobro(v.ventaId)}>×</Button>} />)}
    {showUndoBar && lastRemoved && <CartMessage role="status">Quitaste <strong>{lastRemoved.item.nombre}</strong> · <button type="button" onClick={() => undoLastRemove()}>Deshacer (Ctrl+Z)</button></CartMessage>}
  </CartStack>

  const tools = sale
    ? <CartStack><Button size="sm" variant="ghost" icon={Plus} data-pos-action="custom-item" aria-label="Agregar ítem personalizado" title="Agregar ítem personalizado (F10)" disabled={warehousePaid} onClick={() => setCustomItemOpen(true)}>Ítem personalizado</Button></CartStack>
    : null

  const fixLines = fixLineItems.length > 0 && <FooterRow><Button variant="soft" onClick={goToFirstFixLine}>
    {fixLineItems.length} {fixLineItems.length === 1 ? 'línea' : 'líneas'} para corregir · Ir a la primera →
  </Button></FooterRow>

  const notice = (text: string) => <FooterRow><CartMessage tone="warn" role="status">{text}</CartMessage></FooterRow>

  const suspendMain = {
    icon: PauseCircle, kbd: 'F8', children: 'Suspender', disabled: warehouseLocked || !cart.length || hasDocuments,
    title: puedeGuardarBorrador && !warehousePaid ? 'Suspender · Mayús + clic para guardar borrador' : undefined,
    'data-pos-action': 'suspend',
    onClick: (event: { shiftKey: boolean }) => { if (event.shiftKey && puedeGuardarBorrador && !warehousePaid) setGuardarBorradorOpen(true); else suspend() },
  } as ButtonProps

  const footer = <>
    {sale && !cart.length && !vtdCobroSeleccionadas.length && hasSuspended && <FooterRow><Button icon={RotateCcw} onClick={restore}>Restaurar venta suspendida</Button></FooterRow>}
    {mode === 'traslado' ? (
      <FooterRow><Button size="xl" variant="transferSolid" icon={Truck} data-pos-action="solicitar-traslado" disabled={!cart.length || solicitando} onClick={() => void solicitarTraslado()}>{solicitando ? 'Solicitando…' : 'Solicitar traslado'}</Button></FooterRow>
    ) : mode === 'ventaDirecta' ? <>
      {vtdCashClosed && <FooterRow><Button variant="soft" onClick={onGoToCash}>Caja cerrada — abrí la caja</Button></FooterRow>}
      {vtdUbicacionId == null && notice('Elegí la ubicación de origen en Almacén Central.')}
      {vtdRetailError && <FooterRow><CartMessage tone="warn">{vtdRetailError} <button type="button" onClick={openDraft}>Crear cotización</button></CartMessage></FooterRow>}
      {vtdError && notice(vtdError)}
      {pedidoAlmacen && cart.length > 0 && notice('Quita los productos sueltos del carrito: la venta de almacén se cobra sola. Si falta algo, agrégalo en la revisión del pedido.')}
      {pedidoAlmacen && pedidoBloqueo && notice(pedidoBloqueo)}
      <FooterRow>
        {pedidoAlmacen
          ? <Button size="xl" spread variant="vtdSolid" icon={Warehouse} data-pos-action="cobrar-pedido-almacen" disabled={vtdCashClosed || vtdUbicacionId == null || vtdSubmitting || !!pedidoBloqueo || cart.length > 0} onClick={() => setVtdPaymentOpen(true)} trailing={<strong className="sx-num">Bs {money(pedidoBs)}</strong>}>
              {vtdSubmitting ? 'Cobrando…' : 'Cobrar y mandar a almacén'}
            </Button>
          : <Button size="xl" spread variant="vtdSolid" icon={Warehouse} data-pos-action="abrir-venta-directa" disabled={!cart.length || vtdCashClosed || vtdUbicacionId == null || vtdSubmitting || almacen.busy} onClick={() => { if (almacen.managed) void solicitarAlmacen(); else if (vtdPrecobrado) setVtdPaymentOpen(true); else void abrirVentaDirecta() }} trailing={<strong className="sx-num">Bs {money(total)}</strong>}>
              {almacen.managed ? (almacen.busy ? 'Solicitando…' : 'Solicitar a Almacén') : vtdSubmitting ? 'Abriendo…' : vtdPrecobrado ? 'Cobrar y abrir' : 'Abrir venta directa'}
            </Button>}
      </FooterRow>
    </> : retailLike ? <>
      {cashClosed && <FooterRow><Button variant="soft" onClick={onGoToCash}>Caja cerrada — abrí la caja para poder cobrar</Button></FooterRow>}
      {customerMismatch && notice('Selecciona el mismo cliente de la VTD para cobrar todo junto.')}
      {pedidoBloqueo && notice(pedidoBloqueo)}
      {fixLines}
      <FooterRow><Button size="xl" spread variant="primary" icon={HandCoins} kbd="F9" data-pos-action="pay" disabled={warehousePaid || almacen.busy || !hasCheckout || cashClosed || insufficientOrigin || unpricedLine || !!pedidoBloqueo || customerMismatch} onClick={() => setPaymentOpen(true)}>{hasDocuments ? 'Cobrar todo' : 'Cobrar'}</Button></FooterRow>
      <SplitButton main={suspendMain} menuLabel="Más acciones de la venta" triggerDisabled={!puedeGuardarBorrador && !cart.length} items={[
        ...(puedeGuardarBorrador ? [{ key: 'draft', label: 'Guardar borrador', icon: FileText, disabled: warehousePaid, onSelect: () => setGuardarBorradorOpen(true) }] : []),
        { key: 'review', label: 'Revisar venta', disabled: warehouseLocked || !cart.length || hasDocuments, onSelect: () => setReviewOpen(true) },
      ]} />
      <Button icon={Printer} disabled={warehouseLocked || !cart.length || hasDocuments} onClick={() => setTicketOpen(true)}>Ticket previo</Button>
    </> : <>
      <FooterRow><Button icon={FileText} disabled={!cart.length} onClick={openDraft}>Crear cotización</Button></FooterRow>
      {fixLines}
      <FooterRow><Button size="xl" spread variant="primary" icon={HandCoins} kbd="F9" data-pos-action="pay" disabled={!cart.length || (channel === 'mayoreo' && (unpricedLine || insufficientOrigin))} onClick={() => { if (channel === 'mayoreo') setPaymentOpen(true); else setAnticipoOpen(true) }}>{channel === 'mayoreo' ? 'Cobrar' : 'Registrar anticipo'}</Button></FooterRow>
    </>}
    {puedeGuardarBorrador && (!sale || !retailLike) && <FooterRow><Button disabled={warehousePaid} title="Guarda un borrador sin interrumpir la operación en curso" onClick={() => setGuardarBorradorOpen(true)}>Guardar borrador</Button></FooterRow>}
  </>

  const itemById = new Map(cart.map((item) => [String(item.id), item]))
  const cartProps: CartPanelProps = {
    id: 'seller-sale-cart',
    grow: true,
    mode: cartMode,
    title: <>{sale ? 'Carrito' : mode === 'traslado' ? 'Traslado' : 'Venta directa'} #{operationNumber}</>,
    onModeChange: changeMode,
    modes: featureFlags.ventaDirectaAlmacen ? ['sale', 'vtd', 'transfer'] : ['sale', 'transfer'],
    disabledModes: { sale: !!pedidoAlmacen, vtd: hasDocuments, transfer: hasDocuments },
    modeData: { sale: { 'data-pos-action': 'mode-venta' }, vtd: { 'data-pos-action': 'mode-venta-directa' }, transfer: { 'data-pos-action': 'mode-traslado' } },
    modeExtraItems: documentItems,
    beforeHead,
    settings,
    afterSettings,
    customerControl: <LegacyBlock bare><CustomerPicker channel={channel} notify={notify} /></LegacyBlock>,
    sellers: pedidoEnCarrito
      ? [{ value: '', label: pedidoEnCarrito.pedido.vendedor }]
      : [{ value: '', label: 'Sin asignar' }, ...vendedores.map((v) => ({ value: v.id, label: v.nombre }))],
    seller: pedidoEnCarrito ? '' : vendedorId ?? '',
    sellerDisabled: warehousePaid || !!pedidoEnCarrito,
    onSeller: (value) => setVendedorId(value || undefined),
    lines: cart.map((item) => toLineView(item, mode)),
    renderLine: (line) => {
      const item = itemById.get(line.key)!
      return <SaleKitLine item={item}
        originStock={sale ? originStock[item.id] : undefined}
        onSetOrigin={sale ? (ubicacion) => updateItem(item.id, { ubicacion, origenManual: true }) : undefined}
        onRequestTransfer={sale && onRequestTransfer ? (quantity) => onRequestTransfer({ productId: String(item.id), productName: item.nombre, productSku: item.sku, quantity }) : undefined}
        trasladoDisponible={mode === 'traslado' ? trasladoDisponibleFor(item.id) : undefined}
        almacenDisponible={mode === 'ventaDirecta' && originStock[item.id] ? { vendible: originStock[item.id].almacenVendible, reservado: originStock[item.id].almacenReservado } : undefined} />
    },
    hideEmpty: hasDocuments,
    afterLines,
    tools,
    discountControl: <CartField label="Descuento Bs (F7)"><NumberField className={inlineInputClass} ariaLabel="Descuento general" min={0} max={subtotal} placeholder="0.00" value={discount} onCommit={setDiscount} /></CartField>,
    summary: {
      subtotal: toCents(subtotal),
      discount: toCents(discount),
      total: toCents(sale || pedidoAlmacen ? checkoutTotal : total),
      totalLabel: 'Total',
      extraRows: sale && hasDocuments ? [{ label: 'Pedido / VTD', amount: toCents(checkoutTotal - total) }] : undefined,
    },
    summaryContent: mode === 'traslado'
      ? <CartTotals rows={[{ label: 'Líneas', value: String(cart.length) }, { label: 'Unidades base', value: fmtQty(cart.reduce((sum, item) => sum + item.cantidad * (item.factorUnidadBase ?? 1), 0)) }]} />
      : undefined,
    footer,
    // Las acciones del pie las arma `footer`; estas props de la vista quedan sin uso.
    onQuantity: noop, onLineAction: noop, onCustomer: noop, checkoutLabel: '', onCheckout: noop, onSuspend: noop,
    onSaveDraft: noop, onRetakeDraft: noop, draftsCount: 0, onPreview: noop, suspendedCount: 0, onRestoreSuspended: noop,
  }

  return <>
    <VentaView shiftLabel="Caja abierta" cashOpen={cashOpen} onOpenCash={onOpenCash} onNewSale={onNew} newSaleDisabled={newBlocked}
      onRegisterPayment={onRegistrarPago} catalog={catalog.props} cart={cartProps} searchRef={catalog.searchRef} />
    {catalog.viewer}
    <CartDialogs op={op} />
  </>
}
