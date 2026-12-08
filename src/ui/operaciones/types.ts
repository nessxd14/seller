import type { Tone } from '../primitives/Display'
import type { PriceChannel } from '../venta/types'

export interface StockProduct {
  id: string
  name: string
  sku: string
  /** «100 hojas · Unidad» */
  detail: string
  barcode: string
  imageUrl?: string
  prices: Record<PriceChannel, number>
  shop: number
  warehouse: number
  /** Reemplaza el «SKU · detalle» bajo el nombre. */
  subtitle?: string
  /** Reemplaza las cifras de disponibilidad cuando no se conocen. */
  stockNote?: string
}

export type StockState = 'ok' | 'low' | 'out'
export type InventoryRow = StockProduct & {
  /** undefined = todavía no se conoce; se muestra `pending`. */
  state?: StockState
  pending?: string
  /** Texto ya formateado de Tienda, Almacén y Total. */
  cells?: [string, string, string]
}
export const STOCK_STATE: Record<StockState, { label: string; tone: Tone }> = {
  ok: { label: 'Disponible', tone: 'green' },
  low: { label: 'Stock bajo', tone: 'amber' },
  out: { label: 'Sin stock', tone: 'neutral' },
}

export interface PriceHistoryEntry { date: string; channel: string; from: number; to: number; by: string }

export type TransferStatus = 'pending' | 'transit' | 'received' | 'cancelled'
export const TRANSFER_STATUS: Record<TransferStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Por despachar', tone: 'amber' },
  transit: { label: 'En tránsito', tone: 'blue' },
  received: { label: 'Recibido', tone: 'green' },
  cancelled: { label: 'Cancelado', tone: 'neutral' },
}

export interface TransferRecord {
  id: string
  reason: string
  subject: string
  from: string
  to: string
  status: TransferStatus
  /** «Entregar en recepción de Tienda.» */
  note?: string
  /** Número visible, si `id` es interno. */
  number?: string
  statusLabel?: string
  lines: Array<{ key: string; name: string; sku: string; requested: number; /** Sin dato, no se muestra. */ atOrigin?: number; requestedLabel?: string }>
  timeline: Array<{ label: string; at: string }>
  footnotes?: string[]
}

export interface ReportSaleRow { id: string; date: string; seller: string; customer: string; method: string; discount: number; total: number }
