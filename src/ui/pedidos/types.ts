import type { Tone } from '../primitives/Display'

export type OrderChannel = 'Institucional' | 'Mayoreo' | 'Online' | 'Tienda' | 'Corporativo'
export const CHANNEL_TONE: Record<OrderChannel, Tone> = { Institucional: 'green', Mayoreo: 'blue', Online: 'violet', Tienda: 'neutral', Corporativo: 'amber' }
export const STATUS_TONE: Record<string, Tone> = { Preparando: 'amber', Confirmado: 'blue', Listo: 'green', Despachado: 'green', Entregado: 'green', Cancelado: 'neutral' }

export interface OrderDocument { key: string; type: string; name: string; size: string; reference?: string; isImage?: boolean }

export interface OrderRecord {
  id: string
  customer: string
  channel: OrderChannel
  /** «Crédito», «Contado», «Retiro en tienda», «Pedido interno». */
  condition: string
  status: string
  date: string
  /** Centavos; null = no aplica (pedido interno). */
  total: number | null
  paid: number
  payment: { label: string; tone: Tone }
  /** [surtidas, totales] */
  picked: [number, number]
  version?: number
  quote?: string
  subject?: string
  process?: string
  request?: { unit?: string; responsible?: string; nit?: string }
  issues: string[]
  lines: Array<{ key: string; name: string; detail: string; amount: number }>
  activity: Array<{ text: string; at: string }>
  payments: Array<{ key: string; method: string; amount: number; at: string }>
  documents: OrderDocument[]
  /* Opcionales para datos reales: la lista no trae líneas ni documentos, solo sus conteos. */
  /** Número visible cuando `id` es una clave interna. */
  number?: string
  statusTone?: Tone
  warning?: { label: string; title?: string }
  documentCount?: number
  /** Texto del botón de documentos de la fila; ausente con `canAttach: false`. */
  attachLabel?: string
  canAttach?: boolean
  canAttachFromSummary?: boolean
  /** Reemplaza el bloque saldo/total/pagado. */
  amounts?: { label: string; value: number; detail: Array<{ label: string; value: number }> }
  /** Reemplaza las celdas de estado del resumen. */
  tiles?: Array<{ label: string; value: string }>
}

export interface OnlineOrder {
  id: string
  customer: string
  total: number
  delivery: 'Retiro en tienda' | 'Delivery'
  /** 0 Por verificar pago · 1 Pago confirmado · 2 En almacén · 3 Listo · 4 Entregado */
  stage: 0 | 1 | 2 | 3 | 4
  deadline?: string
  urgent?: boolean
  proof?: { total: number; time: string; bank: string }
  picked?: [number, number]
  lines?: Array<{ key: string; name: string; detail: string; amount: number }>
}

export const ONLINE_STAGES: Array<{ label: string; tone: Tone }> = [
  { label: 'Por verificar pago', tone: 'amber' }, { label: 'Pago confirmado', tone: 'blue' }, { label: 'En almacén', tone: 'blue' },
  { label: 'Listo para retiro o envío', tone: 'green' }, { label: 'Entregado', tone: 'green' },
]

export const DOCUMENT_TYPES: Array<{ group: string; types: string[] }> = [
  { group: 'Origen del pedido', types: ['Orden de compra', 'Contrato'] },
  { group: 'Entrega', types: ['Acta de entrega / Constancia de recepción de entrega'] },
  { group: 'Facturación', types: ['Factura'] },
  { group: 'Solicitud de pago', types: ['Solicitud de pago / Recepción de solicitud de pago'] },
  { group: 'Pago', types: ['Voucher de pago', 'Foto del cheque', 'Comprobante de pago SIGEP', 'Comprobante de otro medio de pago'] },
]
