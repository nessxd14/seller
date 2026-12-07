import { FilePenLine, Info, Minus, Plus, Trash2, Warehouse } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { CartItem as CartItemType } from '../types'
import { ProductVisual } from './ProductVisual'
import { SellerLineAction } from './SellerLineAction'
import { EditCartItemModal } from './EditCartItemModal'
import { type StockControlInfo } from '../domain/sales/stockCheck'
import { OriginPin, buildOriginOptions } from './OriginPin'
import { NumberField } from './NumberField'
import { focusPosSearch } from '../lib/focusPosSearch'
import { textoEquivalencia } from '../domain/pricing/precioPresentacion'
import { PrecioBajoAviso } from './PrecioBajoAviso'
import { useCartLine, money, fmtQty } from './sale/useCartLine'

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
  const { mode, removeItem, selectedLineId, lastAddAt, warehousePaid, editDialog, openEdit, closeEdit, lineTotal, select, presentations, factor, cantidadBase, onQuantityChange, channelListPrice, baseNombre, presentacionLinea, precioResuelto, isUnpriced, showInheritedBadge, isOverridden, editing, startEdit, insufficient, tiendaShortfall, reservado, reservadoVendible, reservadoMotivo, onPresentationChange, isCustom, isManual, hasStockInfoDot, hasErrorState, unitLabel, presentationOptions, showPresentationSelect, freeSaleLabel, priceInput } = useCartLine(item, { originStock, onSetOrigin })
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

  // Un clic en la línea la selecciona, salvo sobre sus controles (cantidad, botones, campos).
  const selectFromRow = (event: MouseEvent<HTMLElement>) => { if (!(event.target as HTMLElement).closest('.qty-control, button, input, select, a')) select() }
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
