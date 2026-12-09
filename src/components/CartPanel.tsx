import { ChevronDown, CirclePause, FileText, HandCoins, MoreHorizontal, Plus, Printer, RotateCcw, ShoppingCart, Truck, Warehouse } from 'lucide-react'
import { useId, type MouseEvent } from 'react'
import { CajaAlmacenPanel } from './CajaAlmacenPanel'
import { BorradorBanner } from './BorradorBanner'
import { CartItem } from './CartItem'
import { VtdUbicacionPicker } from './VtdUbicacionPicker'
import { CustomerPicker } from './CustomerPicker'
import { SaldoBadge } from './SaldoBadge'
import { TrasladoTargetPicker } from './TrasladoTargetPicker'
import type { QuoteDraft, TransferRecord } from '../application/shared/models'
import type { PendingTransferRequest } from '../features/transfers/TransfersPage'
import { featureFlags } from '../config/featureFlags'
import { NumberField } from './NumberField'
import { totalLineaCents } from '../domain/sales/pedidoCaja'
import { useEsCelular } from '../mobile/useEsCelular'
import { useCartOperation } from './sale/useCartOperation'
import { CartDialogs } from './sale/CartDialogs'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const channelNames = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }
const fmtQty = (n: number) => n.toLocaleString('es-BO', { maximumFractionDigits: 2 })

export function CartPanel(props: { desktopLayout?: boolean; notify: (message: string) => void; onOpenDraftOrder: (draft: QuoteDraft) => void; onGoToCash: () => void; sellerName?: string; onRequestTransfer?: (request: PendingTransferRequest) => void; pedidosVendedorEnEspera?: number; onOpenPedidosVendedor?: () => void; /** Solo la versión celular lo pasa: muestra su ticket térmico con QR en lugar de la ventana del QR. Sin él, todo igual que siempre. */ onTrasladoCreado?: (traslado: TransferRecord) => void }) {
  const { notify, onGoToCash, onRequestTransfer, desktopLayout = false } = props
  const op = useCartOperation(props)
  const { warehouseLocked, warehousePaid, pedidoEnCarrito, vtdCobroSeleccionadas, vendedorId, setVendedorId, channel, cart, subtotal, total, discount, setDiscount, operationNumber, updateItem, customer, mode, setMode, trasladoOrigenId, trasladoDestinoId, setTrasladoDireccion, vtdUbicacionId, setVtdUbicacionId, vtdPrecobrado, setVtdPrecobrado, lastRemoved, undoLastRemove, sessionId, pedidoAlmacen, customerBalance, creditorCustomer, cashClosed, setCustomItemOpen, chromeCollapsed, setChromeCollapsed, showPedidoAction, breakdownCollapsed, showUndoBar, isAdmin, borradorPendiente, descartarBorrador, retomarBorrador, originStock, insufficientOrigin, trasladoDisponibleFor, unpricedLine, setPaymentOpen, setTicketOpen, setReviewOpen, setAnticipoOpen, hasSuspended, suspend, restore, openDraft, solicitando, solicitarTraslado, setGuardarBorradorOpen, puedeGuardarBorrador, vtdSubmitting, vtdError, vtdRetailError, setVtdPaymentOpen, vtdCashClosed, abrirVentaDirecta, almacen, solicitarAlmacen, setVtdCobroPickerOpen, vendedores, sellerError, setSellerRetry, verified, pedidoBs, pedidoBloqueo, checkoutTotal, hasDocuments, hasCheckout, customerMismatch, quitarVtdCobro, fixLineItems, goToFirstFixLine, sellerLabel, modeLabel, onOpenPedidosVendedor, pedidosVendedorEnEspera } = op
  const fixLinesButton = fixLineItems.length > 0 && <button type="button" className="cart-fix-lines" onClick={goToFirstFixLine}><span>{fixLineItems.length} {fixLineItems.length === 1 ? 'línea' : 'líneas'} para corregir</span><span>Ir a la primera →</span></button>
  // Escritorio: control visible bajo el encabezado (con su atajo en el title). Celular: el menú «⋯» de siempre.
  const esCelular = useEsCelular()
  const lineActionsHelp = useId()
  const newSaleLayout = mode === 'venta' && (desktopLayout || esCelular)
  const cartUnits = cart.reduce((sum, item) => sum + item.cantidad, 0)
  const pedidosBadge = mode === 'venta' && showPedidoAction && pedidosVendedorEnEspera > 0
    ? <span className="cart-actions-badge" aria-hidden="true">{pedidosVendedorEnEspera}</span>
    : null
  const cartActionsLabel = pedidosBadge ? `Acciones del carrito, ${pedidosVendedorEnEspera} pedidos en espera` : 'Acciones del carrito'
  const documentActions = mode === 'venta' && <div className="cart-document-actions" role="group" aria-label="Documentos para cobrar">
    <button type="button" data-pos-action="agregar-vtd" disabled={!sessionId} onClick={() => setVtdCobroPickerOpen(true)}
      aria-label="Agregar VTD por cobrar" title="Selecciona una venta directa pendiente de pago y cóbrala junto a los productos de esta venta.">
      <i className="cart-add-square cart-add-square-vtd" aria-hidden="true" /><span>VTD por cobrar</span><kbd>Alt+K</kbd>
    </button>
    {showPedidoAction && <button type="button" data-pos-action="pedido-vendedor" disabled={!sessionId} onClick={() => onOpenPedidosVendedor?.()}
      aria-label={`${pedidoEnCarrito ? `Revisar pedido de vendedor ${pedidoEnCarrito.pedido.codigo}` : 'Pedido de vendedor'}${pedidosVendedorEnEspera > 0 ? `, ${pedidosVendedorEnEspera} en espera` : ''}`}>
      <i className="cart-add-square cart-add-square-pedido" aria-hidden="true" /><span>{pedidoEnCarrito ? `Revisar ${pedidoEnCarrito.pedido.codigo}` : 'Pedido de vendedor'}</span>
      {pedidosVendedorEnEspera > 0 && <small>{pedidosVendedorEnEspera} en espera</small>}
    </button>}
  </div>
  const closeCartMenu = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element) || !event.target.closest('button:not(:disabled)')) return
    const menu = event.currentTarget.closest('details')
    if (menu?.open) { menu.open = false; menu.querySelector('summary')?.focus() }
  }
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
          <summary aria-label={cartActionsLabel}><ChevronDown size={15} aria-hidden />{pedidosBadge}</summary>
          <div className="seller-action-options" onClick={closeCartMenu}>
            <div className="cart-mode-options" role="group" aria-label="Modo de operación">{modeButtons(true)}</div>
            {documentActions}
          </div>
        </details>
      </div>}
      <h2>{desktopLayout && mode === 'venta' ? 'Carrito' : modeLabel} <b>#{operationNumber}</b></h2>
      {mode === 'venta' && <span className="channel-badge" title={channelNames[channel]}>
        {desktopLayout ? `${fmtQty(cartUnits)} ${cartUnits === 1 ? 'unidad' : 'unidades'}` : channelNames[channel]}
      </span>}
      {mode === 'venta' && !desktopLayout && vendedorPicker}
      {!desktopLayout && (esCelular || mode === 'venta') && <details className="cart-operation-menu">
        <summary aria-label={cartActionsLabel}><MoreHorizontal aria-hidden />{pedidosBadge}</summary>
        <div className="modo-group" onClick={closeCartMenu}>
          {esCelular && <div className="cart-mode-options" role="group" aria-label="Modo de operación">{modeButtons(false)}</div>}
          {documentActions}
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
            {desktopLayout && cart.length > 0 && <small className="seller-line-help" id={lineActionsHelp}>Alt + clic cambia origen. Ctrl + clic elimina. Usa ← → sobre el botón para elegir.</small>}
          </div>}
    {mode === 'venta' && <>
      {customer && <SaldoBadge clienteId={customer.id} />}
      {creditorCustomer && <div className="credit-cart-notice" role="status"><HandCoins /><div><strong>Cliente con saldo a favor</strong><span>Confirmado: Bs {money(Math.abs(customerBalance!.saldoConfirmado))}</span><small>Disponible para esta venta: Bs {money(customerBalance!.disponible)}</small></div></div>}
      {sellerError && <small className="cart-seller-error" role="alert">{sellerError} <button type="button" onClick={() => setSellerRetry(n => n+1)}>Reintentar</button></small>}
    </>}
    {mode === 'venta' && <div className="seller-cart-list-start">
      <button type="button" className="seller-cart-custom" data-pos-action="custom-item" aria-label="Agregar ítem personalizado"
        title="Agregar ítem personalizado (F10)" disabled={warehousePaid} onClick={() => setCustomItemOpen(true)}><Plus size={18} aria-hidden /></button>
    </div>}
    {mode !== 'venta' && <div className="cart-list-heading">
      <span>{mode === 'traslado' ? 'Detalle del traslado' : 'Detalle de la venta directa'}</span><b>{cartUnits} artículos</b>
    </div>}
    <div className="cart-list">
      {cart.length ? cart.map((item) => <CartItem key={item.id} item={item}
        sellerLayout={newSaleLayout} actionHelp={desktopLayout && mode === 'venta' ? lineActionsHelp : undefined}
        originStock={mode === 'venta' ? originStock[item.id] : undefined}
        onSetOrigin={mode === 'venta' ? (loc) => updateItem(item.id, { ubicacion: loc, origenManual: true }) : undefined}
        onRequestTransfer={mode === 'venta' && onRequestTransfer ? (shortfall) => onRequestTransfer({ productId: String(item.id), productName: item.nombre, productSku: item.sku, quantity: shortfall }) : undefined}
        trasladoDisponible={mode === 'traslado' ? trasladoDisponibleFor(item.id) : undefined}
        almacenDisponible={mode === 'ventaDirecta' && originStock[item.id] ? { vendible: originStock[item.id].almacenVendible, reservado: originStock[item.id].almacenReservado } : undefined}
      />) : !hasDocuments && <div className="empty-cart">
        <div><ShoppingCart /></div><h3>Tu carrito está vacío</h3>
        <p>Agrega productos del catálogo para comenzar {mode === 'traslado' ? 'un traslado' : mode === 'ventaDirecta' ? 'una venta directa' : 'una venta'}.</p>
      </div>}
      {(mode === 'venta' || pedidoAlmacen) && pedidoEnCarrito && <section className="cart-pedido-group"><header><i className="cart-add-square cart-add-square-pedido" aria-hidden="true" /><strong>{pedidoEnCarrito.pedido.codigo}</strong><span>· {pedidoEnCarrito.pedido.vendedor} · {verified.length} de {pedidoEnCarrito.lineas.filter(l => !l.quitada).length} verificadas</span><button type="button" onClick={onOpenPedidosVendedor}>Revisar</button></header>{verified.map(l => <div className="checkout-pedido-line" key={l.key}><span><strong>{l.nombre}</strong><small>✓ Verificado · {l.cantidad} {l.presentacionNombre ?? l.unidadMedida ?? 'unidades'}</small></span><b>Bs {money(totalLineaCents(l)/100)}</b></div>)}{pedidoBloqueo && <p role="status">{pedidoBloqueo}</p>}</section>}
      {mode === 'venta' && vtdCobroSeleccionadas.map((v) => (
        <div className="cart-line vtd-cobro-line" key={v.ventaId}>
          <i className="cart-add-square cart-add-square-vtd" aria-hidden="true" />
          <span><strong>{v.numero ?? `#${v.ventaId}`}</strong> · {v.clienteNombre ?? 'Cliente de mostrador'}</span>
          <b>Bs {money(v.totalBs)}</b>
          <button type="button" aria-label={`Quitar ${v.numero}`} disabled={warehouseLocked} onClick={() => quitarVtdCobro(v.ventaId)}>×</button>
        </div>
      ))}
      {showUndoBar && lastRemoved && <div className="cart-undo-bar" role="status"><span>Quitaste <strong>{lastRemoved.item.nombre}</strong></span><button type="button" onClick={() => undoLastRemove()}>Deshacer <kbd>Ctrl+Z</kbd></button></div>}
    </div>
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
    <div className="cart-actions">{mode === 'venta' && !cart.length && !vtdCobroSeleccionadas.length && hasSuspended && <button className="restore-button" onClick={() => restore()}><RotateCcw /> Restaurar venta suspendida</button>}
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
    <CartDialogs op={op} />
  </aside>
}
