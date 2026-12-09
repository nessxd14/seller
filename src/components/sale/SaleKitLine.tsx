import { useEffect, useRef } from 'react'
import { CartLine, LineMeta, LineNote, SelectField } from '../../ui'
import type { CartItem } from '../../types'
import type { StockControlInfo } from '../../domain/sales/stockCheck'
import { textoEquivalencia } from '../../domain/pricing/precioPresentacion'
import { focusPosSearch } from '../../lib/focusPosSearch'
import { EditCartItemModal } from '../EditCartItemModal'
import { PrecioBajoAviso } from '../PrecioBajoAviso'
import { useCartLine, money, fmtQty } from './useCartLine'
import { toLineView } from './saleKitMappers'

export interface SaleKitLineProps {
  item: CartItem
  originStock?: StockControlInfo
  onSetOrigin?: (location: 'Tienda' | 'Almacén') => void
  onRequestTransfer?: (shortfall: number) => void
  trasladoDisponible?: number
  almacenDisponible?: { vendible: number; reservado: number }
  /** Venta retail con VTD por línea: la línea lleva el botón VTD. */
  vtdPorLinea?: boolean
}

/** Una línea del carrito del kit con las mismas reglas que la línea anterior (ver useCartLine). */
export function SaleKitLine({ item, originStock, onSetOrigin, onRequestTransfer, trasladoDisponible, almacenDisponible, vtdPorLinea }: SaleKitLineProps) {
  const {
    mode, removeItem, selectedLineId, lastAddAt, warehousePaid, editDialog, openEdit, closeEdit, select, presentations, factor, cantidadBase,
    onQuantityChange, channelListPrice, baseNombre, presentacionLinea, precioResuelto, isUnpriced, showInheritedBadge, isOverridden, editing, startEdit,
    insufficient, tiendaShortfall, reservado, reservadoVendible, reservadoMotivo, onPresentationChange, isCustom, isManual, hasStockInfoDot,
    unitLabel, presentationOptions, freeSaleLabel, priceInput,
  } = useCartLine(item, { originStock, onSetOrigin })
  const selected = selectedLineId === item.id
  const rowRef = useRef<HTMLLIElement>(null)
  useEffect(() => { if (selected) rowRef.current?.scrollIntoView?.({ block: 'nearest' }) }, [selected])
  const previous = useRef<{ addedAt: number | null; quantity: number } | null>(null)
  useEffect(() => {
    let animation: Animation | undefined
    const frame = requestAnimationFrame(() => {
      const last = previous.current
      previous.current = { addedAt: lastAddAt, quantity: item.cantidad }
      const wasAdded = lastAddAt != null && (!last || (lastAddAt !== last.addedAt && item.cantidad > last.quantity))
      if (!selected || !wasAdded || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      animation = rowRef.current?.animate?.([{ backgroundColor: '#dbe9ff' }, {}], { duration: 360, easing: 'ease-out' })
    })
    return () => { cancelAnimationFrame(frame); animation?.cancel() }
  }, [selected, item.cantidad, lastAddAt])

  const transfer = mode === 'traslado'
  const sale = mode === 'venta'
  const view = toLineView(item, mode, vtdPorLinea)
  const enAlmacen = item.ubicacion === 'Almacén'
  const almacenVacio = !!originStock && originStock.almacenVendible <= 0 && !originStock.almacenLibre
  const equivalence = factor !== 1 ? textoEquivalencia(item.cantidad, item.presentacionNombre, factor, baseNombre) : null

  const meta = transfer
    ? <LineMeta><span>{item.sku}</span>{equivalence && <span>{equivalence}</span>}</LineMeta>
    : isUnpriced
      ? <LineMeta><label>Precio c/u Bs {priceInput(true)}</label></LineMeta>
      : <LineMeta>
          <span>{unitLabel}</span>
          {isManual && <s>Bs {money(channelListPrice)}</s>}
          {editing ? priceInput(false) : <button type="button" data-line-action="price" aria-label={`Editar precio de ${item.nombre}`}
            title={isOverridden ? `Precio de lista: Bs ${money(channelListPrice)}` : undefined} onClick={() => { select(); startEdit() }}>Bs {money(item.precioAplicado)} c/u</button>}
          {item.descuento > 0 && <em>−{item.descuento} %</em>}
          {equivalence && !isCustom && <span>{equivalence}</span>}
          {isManual && <strong>Manual</strong>}
          {showInheritedBadge && <span title="Se usa el precio de mostrador.">Precio heredado</span>}
          {hasStockInfoDot && <span title={freeSaleLabel}>Venta libre</span>}
        </LineMeta>

  const noAlcanza = cantidadBase > (trasladoDisponible ?? 0)
  const extras = transfer
    ? <>
        {presentations.length > 1 && <SelectField aria-label={`Presentación ${item.nombre}`}
          value={String(item.presentacionId ?? presentations.find((p) => p.esBase)?.id ?? presentations[0]?.id)}
          options={presentations.map((p) => ({ value: String(p.id), label: p.nombre }))}
          onChange={(e) => { const chosen = presentations.find((p) => p.id === Number(e.target.value)); if (chosen) onPresentationChange(chosen) }} />}
        <LineNote tone={noAlcanza ? 'warn' : 'muted'}>{fmtQty(cantidadBase)} base · disponible {fmtQty(trasladoDisponible ?? 0)}</LineNote>
      </>
    : <>
        {vtdPorLinea && enAlmacen && !isCustom && originStock && cantidadBase > originStock.almacenVendible
          ? <LineNote tone="warn">Almacén registra {fmtQty(Math.max(0, originStock.almacenVendible))}. Lo confirma al preparar.</LineNote>
          : !isCustom && insufficient && (reservado > 0
          ? <LineNote tone="error">Quedan {fmtQty(reservadoVendible)} disponibles. Otras {fmtQty(reservado)} reservadas{reservadoMotivo ? ` para "${reservadoMotivo}"` : ''}.</LineNote>
          : <LineNote tone="error">Stock insuficiente en {item.ubicacion}.{tiendaShortfall > 0 && onRequestTransfer && <> <button type="button" onClick={() => onRequestTransfer(tiendaShortfall)}>Solicitar a almacén</button></>}</LineNote>)}
        {!isCustom && almacenDisponible && (cantidadBase > almacenDisponible.vendible
          ? <LineNote tone="warn">Almacén registra {fmtQty(almacenDisponible.vendible)}. Puede faltar.{almacenDisponible.reservado > 0 && ` (${fmtQty(almacenDisponible.reservado)} reservadas para pedidos)`}</LineNote>
          : <LineNote>Almacén: {fmtQty(almacenDisponible.vendible)}{factor !== 1 ? ` ${baseNombre}` : ''} disp.</LineNote>)}
        {!isCustom && !isUnpriced && <PrecioBajoAviso precio={item.precioAplicado} sugerido={precioResuelto} presentacionNombre={presentacionLinea?.nombre} factor={presentacionLinea?.factorUnidadBase ?? 1} baseNombre={baseNombre} />}
      </>

  return <>
    <CartLine line={view} transfer={transfer} selected={selected} onSelect={select} rowRef={rowRef}
      meta={meta} extras={extras} editableQuantity onKeyboardDone={focusPosSearch} onEdit={openEdit}
      moveLabel={sale && !vtdPorLinea ? 'Cambiar origen' : undefined} amountLabel={isUnpriced ? '—' : undefined}
      vtdToggle={vtdPorLinea && !isCustom ? {
        active: enAlmacen,
        disabled: !enAlmacen && almacenVacio,
        title: enAlmacen ? 'Sale de almacén (VTD). Toca para venderlo de tienda' : almacenVacio ? 'Almacén no tiene este producto' : 'Pedir a almacén (VTD)',
        onToggle: () => { select(); onSetOrigin?.(enAlmacen ? 'Tienda' : 'Almacén') },
      } : undefined}
      onQuantity={(_key, next) => { if (next <= 0) removeItem(item.id); else onQuantityChange(next) }}
      onLineAction={(_key, action) => {
        if (action === 'remove') removeItem(item.id)
        else if (action === 'edit') openEdit(false)
        else { select(); onSetOrigin?.(item.ubicacion === 'Tienda' ? 'Almacén' : 'Tienda') }
      }} />
    {/* El diálogo se monta fuera de la lista (es un portal). */}
    {editDialog && <EditCartItemModal item={item} presentations={sale ? presentationOptions : undefined} vtd={vtdPorLinea}
      stock={originStock ? { tienda: Math.max(0, originStock.tiendaVendible), almacen: Math.max(0, originStock.almacenVendible) } : undefined}
      currentPresentationId={presentacionLinea?.id} withSin={sale} canRemove={sale && !warehousePaid} onClose={closeEdit} />}
  </>
}
