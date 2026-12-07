/**
 * Modelo de vista de Caja. Montos en centavos; horas y fechas ya formateadas.
 * La vista no calcula esperados ni decide estados: los recibe.
 */
export type CashStage = 'idle' | 'opening' | 'open'

/** Cantidad de piezas por denominación (clave = valor en centavos). */
export type CashCounts = Record<number, number>

export const DENOMINATIONS: Array<{ group: 'Billetes' | 'Monedas'; values: number[] }> = [
  { group: 'Billetes', values: [20000, 10000, 5000, 2000, 1000] },
  { group: 'Monedas', values: [500, 200, 100, 50] },
]

export const countTotal = (counts: CashCounts): number =>
  Object.entries(counts).reduce((sum, [value, qty]) => sum + Number(value) * (qty || 0), 0)

export interface RegisterView { name: string; branch: string; available: boolean }

export interface ShiftView {
  registerName: string
  /** «Abierta el 7 dic, 10:59» */
  openedLabel: string
  /** «#01» */
  number: string
  /** Solo administración ve el fondo declarado. */
  openingFund?: number
}

export type AuditStatus = 'Programado' | 'Pendiente' | 'Vencido' | 'Registrado' | 'Registrado tarde' | 'No realizado' | 'No correspondía'

export interface AuditView {
  number: number
  status: AuditStatus
  /** «10:00 – 10:30» */
  window?: string
  counted?: number
  expected?: number | null
  /** «Cuadra», «Faltan Bs 5,00»… */
  result?: string
}

export type ChargeKind = 'VTA' | 'VTD' | 'Pedido' | 'Anticipo'

export interface ChargeView {
  id: string
  /** «09:08» */
  time: string
  kind: ChargeKind
  /** «VTA-2026-00148» */
  reference: string
  customer: string
  method: string
  amount: number
  voided?: boolean
  inReview?: boolean
}

export type RequestType = 'method' | 'void'
export type RequestStatus = 'pending' | 'approved' | 'rejected'

export interface RequestView {
  id: string
  type: RequestType
  status: RequestStatus
  reference: string
  /** «Efectivo → QR», «Anular VTA-2026-00148» */
  detail: string
  amount: number
  createdLabel: string
}

export interface BreakdownGroup {
  /** «Mostrador (VTA)», «Ventas directas (VTD)», «Pagos y anticipos de clientes» */
  title: string
  amount: number
  /** Sin cantidad no se muestra la fila «Cobros registrados». */
  count?: number
  methods: Array<{ method: string; amount: number }>
}
