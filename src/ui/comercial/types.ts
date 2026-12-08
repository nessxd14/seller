import type { Tone } from '../primitives/Display'

/** Línea de producto en una vista previa. Monto en centavos. */
export interface PreviewLine { key: string; name: string; detail?: string; amount?: number }

/**
 * Registro de bandeja con vista previa: venta suspendida, borrador o cotización.
 * Todo ya formateado salvo montos (centavos).
 */
export interface OperationRecord {
  id: string
  kind: 'sale' | 'quote' | 'vtd' | 'transfer'
  title: string
  /** «Cotización en borrador · COT-2026-00453», «Elena Rojas · Venta · 7 dic, 10:50». */
  subtitle: string
  amount: number
  /** «1 línea», «6 unidades». */
  countLabel?: string
  status?: { label: string; tone: Tone; title?: string }
  /** El registro no tiene importe (p. ej. un traslado). */
  hideAmount?: boolean
  /** La acción principal no está disponible para este registro. */
  actionDisabled?: boolean
  preview: {
    title: string
    subtitle?: string
    facts: Array<[string, string]>
    lines: PreviewLine[]
    linesNote?: string
    totalLabel: string
    /** Reemplaza los productos mientras no se conozcan. */
    linesStatus?: string
  }
}

export type CustomerType = 'retail' | 'wholesale' | 'institutional' | 'corporate'

export interface CustomerRecord {
  id: string
  name: string
  type: CustomerType
  typeLabel: string
  /** «NIT · 0000000002» */
  document: string
  condition: 'Contado' | 'Crédito'
  phone?: string
  email?: string
  city?: string
  usualChannel?: string
  balanceDue: number
  credit: number
  openOrders: number
  status: { label: string; tone: Tone }
  /** Reemplaza el «tipo · condición» bajo el nombre de la ficha. */
  summary?: string
  /** Reemplaza los datos estándar de la ficha. */
  facts?: Array<[string, string]>
  /** Reemplaza los saldos cuando no se pueden mostrar. */
  accountMessage?: string
  /** Rótulos de «saldo pendiente» y «saldo a favor». */
  balanceLabels?: [string, string]
  accountNotes?: string[]
}
/** Todos los datos editables de un cliente. Los montos van en centavos. */
export interface CustomerEditorValue {
  type: CustomerType
  name: string
  businessName: string
  document: string
  phone: string
  email: string
  city: string
  address: string
  usualChannel: string
  paymentTerms: string
  creditLimitCents?: number
  /** undefined = sin tope. */
  ceilingCents?: number
}
export interface CustomerFormValue {
  type: CustomerType
  name: string
  documentType: string
  documentNumber: string
  phone: string
  email: string
  city: string
  condition: 'Contado' | 'Crédito'
}

export interface QuoteLine { key: string; name: string; sku: string; quantity: number; price: number }

export interface QuoteEditorValue {
  number?: string
  status: { label: string; tone: Tone }
  client?: { name: string; detail: string }
  unit: string
  responsible: string
  subject: string
  channel: string
  condition: 'Contado' | 'Crédito'
  validUntil: string
  lines: QuoteLine[]
}
