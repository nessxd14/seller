import { FilePenLine, Info, Minus, Plus, Trash2, Warehouse } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { usePos } from '../context/PosContext'
import type { CartItem as CartItemType, SalesChannel } from '../types'
import { ProductVisual } from './ProductVisual'
import { SellerLineAction } from './SellerLineAction'
import { EditCartItemModal } from './EditCartItemModal'
import { ventaLineTotalCents } from '../domain/sales/ventaPricing'
import { getPrice } from '../data/products'
import { listPresentations } from '../infrastructure/services'
import { isLineBlocking, isLineUnderstocked, type StockControlInfo } from '../domain/sales/stockCheck'
import { isLineUnpriced } from '../domain/sales/priceCheck'
import { OriginPin, buildOriginOptions } from './OriginPin'
import { NumberField } from './NumberField'
import { focusPosSearch } from '../lib/focusPosSearch'
import { cambioPresentacionVenta, nombreUnidadBase, precioSugerido, textoEquivalencia } from '../domain/pricing/precioPresentacion'
import { PrecioBajoAviso } from './PrecioBajoAviso'
import { opcionesDelLado, presentacionInicial, presentacionVendeEnLado } from '../domain/pricing/presentacionesPorLado'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtQty = (n: number) => n.toLocaleString('es-BO')

interface Presentation { id: number; nombre: string; factorUnidadBase: number; esBase: boolean; precios: Record<SalesChannel, number | null>; tienePrecioPropio: boolean; vendeTienda?: boolean; vendeAlmacen?: boolean }

// TAREA 2: preciosHeredados only carries keys for the non-retail channels — retail is always
// the fallback source, never a fallback target, so it can never be "inherited".
const heredadoKeyForChannel = (channel: SalesChannel): 'mayoreo' | 'institucional' | 'corporativo' | null =>
  channel === 'mayoreo' || channel === 'institucional' || channel === 'corporativo' ? channel : null

/**
 * TAREA D (Tanda 5): el único campo de cantidad que quedó fuera del NumberField de la
 * Tanda 4 — no era un input, era un <strong> entre los botones +/-. Mismo patrón que el
 * editor de precio en línea: el número es un botón; al hacer clic se vuelve NumberField
 * con foco y texto seleccionado (para escribir de cero sin borrar primero); confirma con
 * Enter o blur, revierte con Escape — nunca borra la línea. +/- se quedan: para 1-2
 * unidades siguen siendo más rápidos que abrir el campo.
 */
function QtyControl({ quantity, onChange }: { quantity: number; onChange: (next: number) => void }) {
  const [editing, setEditing] = useState(false)
  // Enter/Escape en el editor devuelven el foco al buscador (flujo solo teclado); un blur
  // por clic en otro lado no lo toca.
  const onEditorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (editing && (event.key === 'Enter' || event.key === 'Escape') && event.target instanceof HTMLInputElement) focusPosSearch()
  }
  return <div className="qty-control" onKeyDown={onEditorKeyDown}>
    <button type="button" aria-label="Disminuir cantidad" disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}><Minus /></button>
    {editing
      ? <NumberField
          className="qty-value-input"
          ariaLabel="Cantidad"
          autoFocus
          selectOnFocus
          min={1}
          allowDecimals={false}
          value={quantity}
          onCommit={(next) => { onChange(next); setEditing(false) }}
        />
      : <button type="button" className="qty-value" data-line-action="qty" aria-label={`Editar cantidad: ${quantity}`} onClick={() => setEditing(true)}>{quantity}</button>}
    <button type="button" aria-label="Aumentar cantidad" onClick={() => onChange(quantity + 1)}><Plus /></button>
  </div>
}

export function CartItem({ item, originStock, onSetOrigin, onRequestTransfer, trasladoDisponible, almacenDisponible, sellerLayout = false, actionHelp }: { sellerLayout?: boolean; actionHelp?: string; item: CartItemType; originStock?: StockControlInfo; onSetOrigin?: (location: 'Tienda' | 'Almacén') => void; onRequestTransfer?: (shortfall: number) => void; trasladoDisponible?: number; almacenDisponible?: { vendible: number; reservado: number } }) {
  const { channel, mode, updateQuantity, updateItem, removeItem, selectedLineId, setSelectedLineId, lastAddAt, warehousePaid } = usePos()
  const [editDialog, setEditDialog] = useState<{ viaKeyboard: boolean } | null>(null)
  const openEdit = (viaKeyboard: boolean) => setEditDialog({ viaKeyboard })
  const closeEdit = () => {
    setEditDialog(null)
    if (editDialog?.viaKeyboard) requestAnimationFrame(focusPosSearch)
  }
  const lineTotal = ventaLineTotalCents(item) / 100

  // Brief hotkeys — Tarea 3b: línea seleccionada del carrito. Un clic en la línea la
  // selecciona; ↑/↓/+/-/Supr (en PosPage.tsx) operan sobre lo que esté seleccionado acá.
  const articleRef = useRef<HTMLElement>(null)
  const isSelected = selectedLineId === item.id
  useEffect(() => {
    if (!isSelected) return
    const row = articleRef.current
    if (!sellerLayout) { row?.scrollIntoView?.({ block: 'nearest' }); return }
    const list = row?.closest<HTMLElement>('.cart-list')
    if (!row || !list) return
    const viewport = list.getBoundingClientRect()
    const bounds = row.getBoundingClientRect()
    if (bounds.top < viewport.top) list.scrollTop += bounds.top - viewport.top
    else if (bounds.bottom > viewport.bottom) list.scrollTop += bounds.bottom - viewport.bottom
  }, [isSelected, sellerLayout])
  const previous = useRef<{ addedAt: number | null; quantity: number } | null>(null)
  useEffect(() => {
    if (!sellerLayout) return
    let animation: Animation | undefined
    const frame = requestAnimationFrame(() => {
      const last = previous.current
      previous.current = { addedAt: lastAddAt, quantity: item.cantidad }
      const wasAdded = lastAddAt != null && (!last || (lastAddAt !== last.addedAt && item.cantidad > last.quantity))
      if (!isSelected || !wasAdded || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      animation = articleRef.current?.animate?.(
        [{ backgroundColor: '#edf4ff' }, { backgroundColor: 'var(--seller-line-bg)' }],
        { duration: 360, easing: 'ease-out' },
      )
    })
    return () => { cancelAnimationFrame(frame); animation?.cancel() }
  }, [isSelected, item.cantidad, lastAddAt, sellerLayout])
  const select = () => setSelectedLineId(item.id)

  // TAREA 3.2: presentations are loaded per product, on demand, when the line first mounts —
  // never in bulk (the `presentacion` table has 1000+ rows and PostgREST truncates past 1000).
  // item.id is the product id (see PosContext.addProduct), so this fires once per distinct
  // product added to the cart, not on every re-render.
  const [presentations, setPresentations] = useState<Presentation[]>([])
  useEffect(() => {
    // Brief S11 Bloque C: un ítem personalizado no tiene producto de catálogo — no hay
    // presentaciones que pedirle.
    if (item.isCustomItem) return
    let cancelled = false
    void listPresentations(item.id).then((list) => { if (!cancelled) setPresentations(list) }).catch(() => {})
    return () => { cancelled = true }
  }, [item.id, item.isCustomItem])

  const factor = item.factorUnidadBase ?? 1
  // Base-unit quantity — the ONLY thing ever compared against stock (loose units, always).
  const cantidadBase = item.cantidad * factor
  const onQuantityChange = (next: number) => updateQuantity(item.id, next)

  // Suggested price for the currently active channel + presentation combo — recomputed live,
  // never stored separately, since CartItem (unlike DraftOrderEditor's WorkflowLine) always
  // carries the full Product with it, so the per-base-unit list price is always one call away.
  const channelListPrice = precioSugerido({ factorUnidadBase: factor, precios: item.presentacionId ? item.preciosPresentacion : undefined }, channel, getPrice(item, channel)) ?? 0
  const baseNombre = nombreUnidadBase(presentations)
  // Aviso de precio bajo: contra el precio resuelto de la presentación de la línea (la base si no hay otra).
  const presentacionLinea = presentations.find((p) => p.id === item.presentacionId) ?? presentations.find((p) => p.esBase)
  const precioResuelto = presentacionLinea?.precios[channel] ?? null
  const heredadoKey = heredadoKeyForChannel(channel)
  const isHeredado = heredadoKey ? Boolean(item.preciosHeredados?.[heredadoKey]) : false
  // A price can be BOTH inherited AND user-overridden if the seller edits it manually — once
  // that happens it's no longer "not negotiated," so the inherited badge only shows while the
  // applied price still equals the untouched suggested value.
  const priceMatchesSuggestion = Math.abs(item.precioAplicado - channelListPrice) < 0.005
  // TAREA A / three-state badges: "heredado" is a lie when there's nothing to inherit —
  // retail itself being 0/NULL means the line has NO price anywhere, not a borrowed one.
  // That state gets its own "sin precio" badge instead, and the two are mutually exclusive.
  const isUnpriced = isLineUnpriced(item)
  const showInheritedBadge = isHeredado && priceMatchesSuggestion && !isUnpriced
  const isOverridden = !priceMatchesSuggestion

  const [editing, setEditing] = useState(false)
  const [draftValue, setDraftValue] = useState('')
  // Enter/Escape devuelven el foco al buscador; ese blur sintético no debe volver a
  // confirmar el precio (rompería Escape), por eso el flag.
  const skipBlurCommit = useRef(false)
  const startEdit = () => { skipBlurCommit.current = false; setDraftValue(String(item.precioAplicado)); setEditing(true) }
  const exitWithKeyboard = (apply: () => void) => { skipBlurCommit.current = true; apply(); focusPosSearch() }
  const commit = () => {
    const parsed = Number(draftValue)
    // TAREA B: committing via the inline editor IS the definition of "manually modified" —
    // set precioModificado unconditionally so PosContext's channel-switch recompute leaves
    // this line alone from now on, regardless of whether the new value actually differs.
    updateItem(item.id, { precioAplicado: Number.isFinite(parsed) ? Math.max(0, parsed) : item.precioAplicado, precioModificado: true })
    setEditing(false)
  }
  const cancelEdit = () => setEditing(false)

  const tiendaAvailable = originStock?.tienda ?? 0
  // Brief S9: "falta stock" (understocked) ya no es lo mismo que "esto bloquea la venta"
  // (blocking) — en una sucursal en control LIBRE faltar stock es lo esperado hasta que
  // se inventaríe, no un error. El aviso se queda visible en los dos casos, pero con tono
  // distinto: rojo y bloqueante cuando `blocking`, gris e informativo cuando no.
  const understocked = onSetOrigin ? isLineUnderstocked(item, originStock) : false
  const insufficient = onSetOrigin ? isLineBlocking(item, originStock) : false
  // Item 1.2: only offer "Solicitar a almacén" when the shortfall is specifically against
  // Tienda's own stock (the case a transfer from Almacén can actually fix) — an Almacén-origin
  // shortfall is a different problem (no stock anywhere) that a Tienda-bound transfer can't solve.
  const tiendaShortfall = item.ubicacion === 'Tienda' && originStock ? Math.max(0, cantidadBase - tiendaAvailable) : 0
  // Brief S10: "el mensaje es la mitad del trabajo" — nunca "sin stock" a secas cuando la
  // causa real es una reserva de otro pedido.
  const reservado = originStock ? (item.ubicacion === 'Tienda' ? originStock.tiendaReservado : originStock.almacenReservado) : 0
  const reservadoVendible = originStock ? (item.ubicacion === 'Tienda' ? originStock.tiendaVendible : originStock.almacenVendible) : 0
  const reservadoMotivo = originStock ? (item.ubicacion === 'Tienda' ? originStock.tiendaMotivo : originStock.almacenMotivo) : null

  const onPresentationChange = (chosen: Presentation) => {
    updateItem(item.id, cambioPresentacionVenta(chosen, channel, getPrice(item, channel)))
  }

  // Venta en tienda: si la presentación base no se vende en tienda, la línea nueva arranca en la
  // primera habilitada (la de menor factor). Solo toca líneas sin presentación elegida; una línea con
  // presentación explícita (aunque luego se haya deshabilitado) se queda como está.
  const aplicadoInicial = useRef(false)
  useEffect(() => {
    if (mode === 'traslado' || item.isCustomItem || aplicadoInicial.current || !presentations.length) return
    aplicadoInicial.current = true
    const base = presentations.find((p) => p.esBase)
    if (item.presentacionId != null || !base || presentacionVendeEnLado(base, 'tienda')) return
    const inicial = presentacionInicial(presentations, 'tienda')
    if (inicial) onPresentationChange(inicial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentations, mode])

  // Brief J — modo traslado: mismo motor (mismo item, misma cantidad, misma
  // presentación), pero sin precios y con el disponible de la sucursal origen del
  // traslado en vez del split Tienda/Almacén de venta. Rama separada del return de
  // venta de abajo para no arriesgar ese camino — nada de esto lo toca.
  if (mode === 'traslado') {
    const disponible = trasladoDisponible ?? 0
    const noAlcanza = cantidadBase > disponible
    return <article ref={articleRef} className={`cart-item ${isSelected ? 'cart-item-selected' : ''}`} onClick={select}><ProductVisual type={item.imagen} color={item.color} small imagenUrl={item.imagenUrl} miniaturaUrl={item.imagenMiniaturaUrl} /><div className="cart-item-main">
      <div className="cart-title"><div><h4 title={item.nombre}>{item.nombre}</h4><span className="cart-item-sku">{item.sku}</span></div>
        <button onClick={() => removeItem(item.id)} aria-label={`Eliminar ${item.nombre}`}><Trash2 /></button>
      </div>
      <div className="cart-line-controls">
        <QtyControl quantity={item.cantidad} onChange={onQuantityChange} />
        {presentations.length > 1
          ? <select aria-label={`Presentación ${item.nombre}`} className="cart-presentacion-select" value={item.presentacionId ?? presentations.find((p) => p.esBase)?.id ?? presentations[0]?.id} onChange={(e) => { const chosen = presentations.find((p) => p.id === Number(e.target.value)); if (chosen) onPresentationChange(chosen) }}>
              {presentations.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          : <span className="cart-unidad-plain">{presentations[0]?.nombre ?? 'Unidad'}</span>}
        {factor !== 1 && <small className="line-equivalence">{textoEquivalencia(item.cantidad, item.presentacionNombre, factor, baseNombre)}</small>}
      </div>
      <small className={`cart-disponible ${noAlcanza ? 'cart-disponible-warn' : ''}`}>{fmtQty(cantidadBase)} base · disponible {fmtQty(disponible)}</small>
    </div></article>
  }

  const isCustom = Boolean(item.isCustomItem)
  const isManual = !isCustom && !isUnpriced && (item.precioModificado || isOverridden)
  const hasStockInfoDot = !isCustom && understocked && !insufficient
  const hasErrorState = isUnpriced || (!isCustom && insufficient)
  const unitLabel = isCustom ? (item.unidadMedida ?? 'UNIDAD') : (item.presentacionNombre ?? presentacionLinea?.nombre ?? 'Unidad')
  const presentationOptions = isCustom ? [] : opcionesDelLado(presentations, item.presentacionId ?? presentations.find((p) => p.esBase)?.id, 'tienda')
  const showPresentationSelect = presentationOptions.length > 1
  const freeSaleLabel = `Sin inventariar en ${item.ubicacion} (venta libre)`
  // Un clic en la línea la selecciona, salvo sobre sus controles (cantidad, botones, campos).
  const selectFromRow = (event: MouseEvent<HTMLElement>) => { if (!(event.target as HTMLElement).closest('.qty-control, button, input, select, a')) select() }
  // Línea sin precio: el campo se muestra directo, sin tener que seleccionarla. Solo confirma un precio > 0.
  const commitDirect = () => { if (Number(draftValue) > 0) commit(); else setDraftValue('') }
  const priceInput = (direct: boolean) => <input
    className="price-inline-input"
    aria-label={`Precio unitario ${item.nombre}`}
    type="number"
    step="0.01"
    min="0"
    placeholder={direct ? '0,00' : undefined}
    autoFocus={!direct}
    data-line-action={direct ? 'price' : undefined}
    value={draftValue}
    onClick={direct ? (e) => e.currentTarget.focus() : undefined}
    onChange={(e) => setDraftValue(e.target.value)}
    onFocus={(e) => e.currentTarget.select()}
    onBlur={() => { if (skipBlurCommit.current) { skipBlurCommit.current = false; return } if (direct) commitDirect(); else commit() }}
    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); exitWithKeyboard(direct ? commitDirect : commit) } else if (e.key === 'Escape') { e.preventDefault(); exitWithKeyboard(direct ? () => setDraftValue('') : cancelEdit) } }}
  />

  const presentationSelect = <select aria-label={`Presentación ${item.nombre}`} className="cart-presentacion-select"
    value={item.presentacionId ?? presentations.find((p) => p.esBase)?.id ?? presentations[0]?.id ?? ''}
    onChange={(e) => { const chosen = presentations.find((p) => p.id === Number(e.target.value)); if (chosen) onPresentationChange(chosen) }}>
    {presentationOptions.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
  </select>
  const priceButton = <button type="button" data-line-action="price"
    className={`price-inline-display ${isOverridden ? 'price-overridden' : ''}`}
    onClick={() => { if (sellerLayout) select(); startEdit() }}
    title={isOverridden ? `Precio de lista: Bs ${money(channelListPrice)}` : undefined}
    aria-label={sellerLayout ? `Editar precio de ${item.nombre}` : undefined}>
    Bs {money(item.precioAplicado)} c/u{!sellerLayout && <kbd>F4</kbd>}
  </button>
  const lineText = <div className="cart-line-text">
    <h4 className="cart-line-name" title={item.nombre}>{isCustom && !sellerLayout && <span className="custom-item-square" aria-hidden="true" />}{item.nombre}</h4>
    {isUnpriced ? <div className="cart-line-meta cart-line-meta-unpriced"><label><span>Precio c/u Bs</span>{priceInput(true)}</label></div>
      : <div className="cart-line-meta">
        {sellerLayout && <span>{unitLabel} <span aria-hidden="true">·</span></span>}
        {isManual && <s className="cart-list-price">Bs {money(channelListPrice)}</s>}
        {sellerLayout ? editing ? priceInput(false) : priceButton : <span>Bs {money(item.precioAplicado)} c/u</span>}
        {item.descuento > 0 && <em>−{item.descuento} %</em>}
        {!sellerLayout && <><span aria-hidden="true">·</span><span>{unitLabel}</span></>}
        {!isCustom && factor !== 1 && <span className="line-equivalence">{textoEquivalencia(item.cantidad, item.presentacionNombre, factor, baseNombre)}</span>}
        {isManual && <small className="cart-manual-price">Manual</small>}
        {showInheritedBadge && <span className="price-heredado-icon" title="Se usa el precio de mostrador."><Info aria-label="Precio heredado, no negociado" /></span>}
        {!sellerLayout && isCustom && <><span aria-hidden="true">·</span><span>no mueve inventario</span></>}
        {hasStockInfoDot && <span className="line-stock-dot" role="img" title={freeSaleLabel} aria-label={freeSaleLabel} />}
      </div>}
    {isCustom && sellerLayout && <span className="seller-line-badge" data-tone="custom"><FilePenLine size={12} aria-hidden /> Personalizado · sin inventario</span>}
    {sellerLayout && !isCustom && item.ubicacion === 'Almacén' && <span className="seller-line-badge"><Warehouse size={12} aria-hidden /> Almacén</span>}
  </div>

  return <><article ref={articleRef} className={`${sellerLayout ? 'seller-sale-line' : 'cart-item cart-item-light'} ${isSelected ? 'cart-item-selected' : ''} ${hasErrorState ? 'cart-item-error' : ''}`} onClick={selectFromRow}>
    <div className="cart-line-row">
      {lineText}
      {!sellerLayout && <QtyControl quantity={item.cantidad} onChange={onQuantityChange} />}
      <strong className="line-total">{isUnpriced ? '—' : `Bs ${money(lineTotal)}`}</strong>
    </div>
    {sellerLayout ? <div className="seller-sale-line-controls">
      <QtyControl quantity={item.cantidad} onChange={onQuantityChange} />
      <SellerLineAction nombre={item.nombre} ayuda={actionHelp} onEdit={openEdit}
        onOrigin={!isCustom && onSetOrigin ? () => { select(); onSetOrigin(item.ubicacion === 'Tienda' ? 'Almacén' : 'Tienda') } : undefined}
        onRemove={() => removeItem(item.id)} />
    </div> : isSelected && <div className="cart-line-tools">
      {showPresentationSelect && presentationSelect}
      {!isUnpriced && (editing ? priceInput(false) : priceButton)}
      {!isCustom && onSetOrigin && <OriginPin value={item.ubicacion} options={buildOriginOptions(originStock)} onChange={onSetOrigin} ariaLabel={`Origen ${item.nombre}`} />}
      <button type="button" className="cart-line-edit" data-line-action="edit" onClick={(e) => openEdit(e.detail === 0)} aria-label={`Editar ${item.nombre}`}>Editar</button>
      <button type="button" className="cart-remove-item" onClick={() => removeItem(item.id)} aria-label={`Eliminar ${item.nombre}`}><Trash2 /></button>
    </div>}
    {/* Brief S10: si el bloqueo es por reserva, decirlo y nombrar el pedido — "sin stock" a
        secas con la mercadería en la mano frente al cliente parece un sistema roto. Brief S11:
        un ítem personalizado no tiene stock que validar. */}
    {!isCustom && insufficient && reservado > 0 && <small className="line-stock-error line-stock-error-compact"><span>Quedan {fmtQty(reservadoVendible)} disponibles. Otras {fmtQty(reservado)} reservadas{reservadoMotivo ? ` para "${reservadoMotivo}"` : ''}.</span></small>}
    {!isCustom && insufficient && reservado === 0 && <small className="line-stock-error line-stock-error-compact"><span>Stock insuficiente en {item.ubicacion}.</span>{tiendaShortfall > 0 && onRequestTransfer && <button type="button" className="request-transfer-link" onClick={() => onRequestTransfer(tiendaShortfall)}>Solicitar a almacén</button>}</small>}
    {/* Venta directa: solo informativo. Sin clase de error ni efecto en el botón de solicitar: el conteo de Almacén se está rehaciendo y no es confiable todavía. */}
    {!isCustom && almacenDisponible && (cantidadBase > almacenDisponible.vendible
      ? <small className="cart-almacen-disp cart-almacen-disp-aviso">Almacén registra {fmtQty(almacenDisponible.vendible)}. Puede faltar.{almacenDisponible.reservado > 0 && ` (${fmtQty(almacenDisponible.reservado)} reservadas para pedidos)`}</small>
      : <small className="cart-almacen-disp">Almacén: {fmtQty(almacenDisponible.vendible)}{factor !== 1 ? ` ${baseNombre}` : ''} disp.</small>)}
    {!isCustom && !isUnpriced && <PrecioBajoAviso precio={item.precioAplicado} sugerido={precioResuelto} presentacionNombre={presentacionLinea?.nombre} factor={presentacionLinea?.factorUnidadBase ?? 1} baseNombre={baseNombre} />}
  </article>
    {editDialog && <EditCartItemModal item={item} presentations={sellerLayout ? presentationOptions : undefined}
      currentPresentationId={presentacionLinea?.id} withSin={sellerLayout} canRemove={sellerLayout && !warehousePaid} onClose={closeEdit} />}
  </>
}
