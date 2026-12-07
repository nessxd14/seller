import type { CartLineView, CartMode, CatalogProduct, LineOrigin, StockFilter } from '../../ui'
import type { PosMode } from '../../context/PosContext'
import type { CartItem, Product, SalesChannel } from '../../types'
import { getPrice } from '../../data/products'
import { isLineUnpriced } from '../../domain/sales/priceCheck'
import { ventaLineTotalCents } from '../../domain/sales/ventaPricing'
import type { EstadoStock } from '../../domain/sales/stockIndicator'

const CART_MODE: Record<PosMode, CartMode> = { venta: 'sale', ventaDirecta: 'vtd', traslado: 'transfer' }
const POS_MODE: Record<CartMode, PosMode> = { sale: 'venta', vtd: 'ventaDirecta', transfer: 'traslado' }

export const toCartMode = (mode: PosMode): CartMode => CART_MODE[mode]
export const toPosMode = (mode: CartMode): PosMode => POS_MODE[mode]

export const toCents = (amount: number) => Math.round(amount * 100)

export function lineOrigin(item: CartItem, mode: PosMode): LineOrigin {
  if (mode === 'traslado') return 'transfer'
  if (mode === 'ventaDirecta') return 'warehouse'
  return item.ubicacion === 'Almacén' ? 'warehouse' : 'shop'
}

export function toLineView(item: CartItem, mode: PosMode): CartLineView {
  const custom = Boolean(item.isCustomItem)
  return {
    key: String(item.id),
    name: item.nombre,
    detail: item.sku,
    quantity: item.cantidad,
    amount: isLineUnpriced(item) ? 0 : ventaLineTotalCents(item),
    origin: lineOrigin(item, mode),
    custom,
    // En una venta de mostrador la línea que sale de Almacén se rotula por origen; no es una VTD.
    originLabel: mode === 'venta' && !custom && item.ubicacion === 'Almacén' ? 'Almacén' : undefined,
    canMove: mode === 'venta' && !custom,
  }
}

export interface CatalogContext {
  mode: PosMode
  channel: SalesChannel
  /** Cantidades vendibles; `null` mientras se consultan. */
  stock: { tienda: number; almacen: number } | null
  inCart?: number
  /** Sucursal de origen del traslado. */
  trasladoDesdeAlmacen?: boolean
}

export function toCatalogProduct(product: Product, { mode, channel, stock, inCart, trasladoDesdeAlmacen }: CatalogContext): CatalogProduct {
  const price = getPrice(product, channel)
  const shop = Math.max(stock?.tienda ?? 0, 0)
  const warehouse = Math.max(stock?.almacen ?? 0, 0)
  const priceNote = isLineUnpriced({ precioAplicado: price })
    ? 'Sin precio'
    : channel !== 'retail' && product.preciosHeredados?.[channel] ? 'Precio heredado' : undefined
  return {
    id: String(product.id),
    name: product.nombre,
    detail: product.descripcion,
    sku: product.sku,
    imageUrl: product.imagenMiniaturaUrl ?? product.imagenUrl,
    price: toCents(price),
    priceNote,
    shopStock: shop,
    warehouseStock: warehouse,
    stockPending: stock === null,
    inCart,
    // El stock solo informa: agregar nunca se bloquea desde el catálogo (igual que antes).
    canAddShop: mode === 'venta',
    canAddVtd: mode === 'ventaDirecta',
    originStockLabel: mode === 'traslado'
      ? stock === null ? 'Consultando origen…' : `${trasladoDesdeAlmacen ? warehouse : shop} en origen`
      : undefined,
  }
}

export function matchesStockFilter(estado: EstadoStock | null, filter: StockFilter): boolean {
  if (!filter) return true
  if (filter === 'shop') return estado === 'ambos' || estado === 'tienda'
  if (filter === 'warehouse') return estado === 'almacen'
  return estado === 'agotado'
}
