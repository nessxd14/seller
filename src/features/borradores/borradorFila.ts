import type { BorradorOperacionRecord, BorradorOperacionTipo } from '../../application/shared/models'
import type { CartItem } from '../../types'

export const tipoBorradorLabel: Record<BorradorOperacionTipo, string> = { VENTA: 'Venta', VENTA_DIRECTA: 'Venta directa', TRASLADO: 'Traslado', COTIZACION: 'Cotización' }

/** Borrador ya resumido para la bandeja (líneas válidas, total y vigencia). */
export interface FilaBorrador {
  id: string
  borrador: BorradorOperacionRecord
  cliente?: string
  lineas: CartItem[]
  /** null = sin importe (traslado o sin líneas). */
  totalCents: number | null
  titulo: string
  vencido: boolean
  /** «Vence en 3 h 20 min» o «Vencido». */
  texto: string
}
