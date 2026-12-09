/**
 * Modelo de vista de Venta. Son datos YA calculados: la vista no decide stock, precios ni
 * permisos, solo los muestra. Quien la usa (PosPage/DesktopSale) arma estos objetos desde
 * PosContext, el catálogo y la sesión de caja.
 *
 * Montos en centavos.
 */
export type PriceChannel = 'retail' | 'mayoreo' | 'institucional' | 'corporativo'
export type CartMode = 'sale' | 'vtd' | 'transfer'
export type CatalogTab = 'all' | 'frequent'
export type StockFilter = '' | 'shop' | 'warehouse' | 'none'
/** De dónde sale la línea: Tienda (venta normal), Almacén (VTD) o un traslado. */
export type LineOrigin = 'shop' | 'warehouse' | 'transfer'

export interface CatalogProduct {
  id: string
  name: string
  /** «100 hojas · Unidad» */
  detail: string
  sku: string
  imageUrl?: string
  /** Precio del canal elegido, en centavos. */
  price: number
  /** Texto bajo el precio (V3: «Neto unitario»). */
  priceNote?: string
  shopStock: number
  warehouseStock: number
  /** El stock todavía se está consultando: se muestra «—», nunca un cero. */
  stockPending?: boolean
  /** Cantidad ya puesta en el carrito/traslado actual (insignia «En carrito × 2»). */
  inCart?: number
  /** Cantidad marcada como VTD (insignia verde con almacén). */
  inVtd?: number
  /** Se puede agregar desde Tienda en el modo actual. */
  canAddShop: boolean
  /** Se puede agregar como VTD (desde Almacén). */
  canAddVtd: boolean
  /** Etiqueta del botón cuando no se puede agregar: «Sin stock», «Consulta», «Sin unidades». */
  blockedLabel?: string
  /** Solo en modo Traslado: «84 en origen». */
  originStockLabel?: string
}

export interface CartLineView {
  /** Clave única de la línea (producto + origen + presentación). */
  key: string
  name: string
  /** «100 hojas · Unidad · Bs 18,50 c/u» */
  detail: string
  quantity: number
  max?: number
  /** Importe de la línea, en centavos. */
  amount: number
  origin: LineOrigin
  /** Línea de VTD ya solicitada a Almacén: no se edita. */
  locked?: boolean
  /** Ítem personalizado (sin inventario). */
  custom?: boolean
  /** Etiqueta verde bajo el nombre: «VTD · Almacén», «Solicitado · VTD-2026-00146». */
  originLabel?: string
  /** Se puede mover entre Tienda y VTD. */
  canMove?: boolean
  /** Miniatura del producto (44 px). */
  imageUrl?: string
}

export interface SummaryView {
  subtotal: number
  discount: number
  total: number
  /** «Total», «Monto a pagar» (V3), «Total VTD». */
  totalLabel: string
  /** V3 oculta subtotal y descuento. */
  hideBreakdown?: boolean
  /** Filas aparte del subtotal y el descuento («Pedido / VTD»). Montos en centavos. */
  extraRows?: Array<{ label: string; amount: number }>
  /** Con los dos, el resumen separa Tienda y VTD · almacén en lugar de mostrar el subtotal. */
  shopAmount?: number
  vtdAmount?: number
}

/** Estado del botón VTD de una línea. */
export interface LineVtdToggle {
  active: boolean
  /** Ya se pidió a almacén: no se puede cambiar. */
  requested?: boolean
  disabled?: boolean
  title: string
  onToggle: () => void
}

export type LineAction = 'edit' | 'move' | 'remove'

export interface CheckoutMethod { key: 'cash' | 'qr' | 'transfer' | 'mixed'; label: string }
