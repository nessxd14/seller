import type { Tone } from '../primitives/Display'

export type VtdStage = 'requested' | 'atCash' | 'delivered'
export type VtdPayment = 'unpaid' | 'paid' | 'later' | 'historical'

export const VTD_STAGE: Record<VtdStage, { label: string; tone: Tone; text: string }> = {
  requested: { label: 'En verificación', tone: 'blue', text: 'Almacén debe verificar el material y autorizar la salida.' },
  atCash: { label: 'Material en Caja', tone: 'green', text: 'Almacén ya envió el material a Caja.' },
  delivered: { label: 'Entregada', tone: 'green', text: 'Almacén confirmó la entrega al cliente.' },
}
export const VTD_PAYMENT: Record<VtdPayment, { label: string; tone: Tone }> = {
  unpaid: { label: 'Por cobrar', tone: 'amber' }, paid: { label: 'Pagado', tone: 'green' },
  later: { label: 'Pago posterior', tone: 'violet' }, historical: { label: 'Histórica', tone: 'neutral' },
}

export interface VtdLine { key: string; name: string; pack: string; sku: string; qty: number; price: number }

export interface VtdSale {
  id: string
  customer: string
  /** «09:08» */
  created: string
  /** «Abierta hace 19 min» */
  ageLabel?: string
  stage: VtdStage
  payment: VtdPayment
  /** Cobrado, en centavos. */
  paid: number
  method?: string
  shortage?: { lineKey: string; available: number; at: string }
  lines: VtdLine[]
  /** De otro turno (aparece en «Otros turnos»). */
  previous?: boolean
  shift?: string
  later?: { reason: string; contact: string }
  cancelRequested?: string
  timeline: Array<{ label: string; at: string }>
  /* Opcionales para datos reales. */
  /** Número visible cuando `id` es una clave interna. */
  number?: string
  /** Total registrado (con descuentos, o sin líneas). */
  total?: number
  /** Reemplaza la etapa de entrega; null = la venta no tiene seguimiento. */
  delivery?: { label: string; tone: Tone } | null
  shortageText?: string
  /** Acciones permitidas; sin esto se deducen del estado. */
  actions?: { pay: boolean; adjust: boolean; later: boolean; reject: boolean; delivery: boolean; ticket: boolean; cancel: boolean; cancelLabel: string }
}

export const vtdTotal = (sale: VtdSale) => sale.total ?? sale.lines.reduce((sum, l) => sum + l.qty * l.price, 0)
