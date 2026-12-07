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
}

export type StockState = 'ok' | 'low' | 'out'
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
  lines: Array<{ key: string; name: string; sku: string; requested: number; atOrigin: number }>
  timeline: Array<{ label: string; at: string }>
}

export interface ReportSaleRow { id: string; date: string; seller: string; customer: string; method: string; discount: number; total: number }
