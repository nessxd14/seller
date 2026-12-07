import { useEffect, useRef, useState } from 'react'
import { usePos } from '../../context/PosContext'
import type { CartItem as CartItemType, SalesChannel } from '../../types'
import { ventaLineTotalCents } from '../../domain/sales/ventaPricing'
import { getPrice } from '../../data/products'
import { listPresentations } from '../../infrastructure/services'
import { isLineBlocking, isLineUnderstocked } from '../../domain/sales/stockCheck'
import type { StockControlInfo } from '../../domain/sales/stockCheck'
import { isLineUnpriced } from '../../domain/sales/priceCheck'
import { focusPosSearch } from '../../lib/focusPosSearch'
import { cambioPresentacionVenta, nombreUnidadBase, precioSugerido } from '../../domain/pricing/precioPresentacion'
import { opcionesDelLado, presentacionInicial, presentacionVendeEnLado } from '../../domain/pricing/presentacionesPorLado'

export const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const fmtQty = (n: number) => n.toLocaleString('es-BO')

interface Presentation { id: number; nombre: string; factorUnidadBase: number; esBase: boolean; precios: Record<SalesChannel, number | null>; tienePrecioPropio: boolean; vendeTienda?: boolean; vendeAlmacen?: boolean }

// TAREA 2: preciosHeredados only carries keys for the non-retail channels — retail is always
// the fallback source, never a fallback target, so it can never be "inherited".
const heredadoKeyForChannel = (channel: SalesChannel): 'mayoreo' | 'institucional' | 'corporativo' | null =>
  channel === 'mayoreo' || channel === 'institucional' || channel === 'corporativo' ? channel : null

export interface CartLineOptions {
  originStock?: StockControlInfo
  onSetOrigin?: (location: 'Tienda' | 'Almacén') => void
}

/** Reglas de una línea del carrito: presentaciones, precio y stock. Las comparten la línea anterior y la del kit. */
export function useCartLine(item: CartItemType, { originStock, onSetOrigin }: CartLineOptions) {
  const { channel, mode, updateQuantity, updateItem, removeItem, selectedLineId, setSelectedLineId, lastAddAt, warehousePaid } = usePos()
  const [editDialog, setEditDialog] = useState<{ viaKeyboard: boolean } | null>(null)
  const openEdit = (viaKeyboard: boolean) => setEditDialog({ viaKeyboard })
  const closeEdit = () => {
    setEditDialog(null)
    if (editDialog?.viaKeyboard) requestAnimationFrame(focusPosSearch)
  }
  const lineTotal = ventaLineTotalCents(item) / 100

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

  const isCustom = Boolean(item.isCustomItem)
  const isManual = !isCustom && !isUnpriced && (item.precioModificado || isOverridden)
  const hasStockInfoDot = !isCustom && understocked && !insufficient
  const hasErrorState = isUnpriced || (!isCustom && insufficient)
  const unitLabel = isCustom ? (item.unidadMedida ?? 'UNIDAD') : (item.presentacionNombre ?? presentacionLinea?.nombre ?? 'Unidad')
  const presentationOptions = isCustom ? [] : opcionesDelLado(presentations, item.presentacionId ?? presentations.find((p) => p.esBase)?.id, 'tienda')
  const showPresentationSelect = presentationOptions.length > 1
  const freeSaleLabel = `Sin inventariar en ${item.ubicacion} (venta libre)`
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

  return { channel, mode, updateQuantity, updateItem, removeItem, selectedLineId, setSelectedLineId, lastAddAt, warehousePaid, editDialog, setEditDialog, openEdit, closeEdit, lineTotal, select, presentations, setPresentations, factor, cantidadBase, onQuantityChange, channelListPrice, baseNombre, presentacionLinea, precioResuelto, heredadoKey, isHeredado, priceMatchesSuggestion, isUnpriced, showInheritedBadge, isOverridden, editing, setEditing, draftValue, setDraftValue, skipBlurCommit, startEdit, exitWithKeyboard, commit, cancelEdit, tiendaAvailable, understocked, insufficient, tiendaShortfall, reservado, reservadoVendible, reservadoMotivo, onPresentationChange, aplicadoInicial, isCustom, isManual, hasStockInfoDot, hasErrorState, unitLabel, presentationOptions, showPresentationSelect, freeSaleLabel, commitDirect, priceInput }
}
