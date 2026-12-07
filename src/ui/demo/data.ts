/** Datos de demostración de la maqueta. Nada de esto se usa en producción. */
import cuaderno from './img/cuaderno.webp'
import papel from './img/papel.webp'
import lapiz from './img/lapiz.webp'
import marcador from './img/marcador.webp'
import pegamento from './img/pegamento.webp'
import perforadora from './img/perforadora.webp'
import type { PriceChannel } from '../venta/types'
import type { AuditView, ChargeView, RequestView } from '../caja/types'

export interface DemoProduct {
  id: string
  name: string
  detail: string
  sku: string
  code: string
  imageUrl: string
  prices: Record<PriceChannel, number>
  shop: number
  warehouse: number
  frequent?: boolean
}

export const DEMO_PRODUCTS: DemoProduct[] = [
  { id: 'CUA-A4-100', sku: 'CUA-A4-100', code: '7770000001018', name: 'Cuaderno espiral A4', detail: '100 hojas · Unidad', imageUrl: cuaderno, prices: { retail: 1850, mayoreo: 1640, institucional: 1710, corporativo: 1750 }, shop: 32, warehouse: 92, frequent: true },
  { id: 'PAP-CAR-75', sku: 'PAP-CAR-75', code: '7770000001025', name: 'Papel bond carta', detail: '500 hojas · Resma', imageUrl: papel, prices: { retail: 5300, mayoreo: 4800, institucional: 4950, corporativo: 5100 }, shop: 12, warehouse: 84, frequent: true },
  { id: 'LAP-HB-001', sku: 'LAP-HB-001', code: '7770000001032', name: 'Lápiz grafito HB', detail: 'Con borrador · Unidad', imageUrl: lapiz, prices: { retail: 250, mayoreo: 190, institucional: 210, corporativo: 220 }, shop: 64, warehouse: 120, frequent: true },
  { id: 'MAR-PER-N', sku: 'MAR-PER-N', code: '7770000001049', name: 'Marcador permanente negro', detail: 'Punta redonda · Unidad', imageUrl: marcador, prices: { retail: 650, mayoreo: 540, institucional: 575, corporativo: 610 }, shop: 19, warehouse: 43 },
  { id: 'PEG-120', sku: 'PEG-120', code: '7770000001056', name: 'Pegamento escolar', detail: '120 ml · Frasco', imageUrl: pegamento, prices: { retail: 850, mayoreo: 720, institucional: 760, corporativo: 810 }, shop: 0, warehouse: 38 },
  { id: 'PER-DOB-02', sku: 'PER-DOB-02', code: '7770000001063', name: 'Perforadora de dos huecos', detail: 'Metálica · Unidad', imageUrl: perforadora, prices: { retail: 4200, mayoreo: 3600, institucional: 3900, corporativo: 4000 }, shop: 0, warehouse: 0 },
]

export const DEMO_SELLERS = [{ value: '', label: 'Sin asignar' }, { value: 'Rony', label: 'Rony' }, { value: 'Lucía', label: 'Lucía' }]

export const DEMO_CHARGES: ChargeView[] = [
  { id: 'c1', time: '08:21', kind: 'VTA', reference: 'VTA-2026-00141', customer: 'Mostrador', method: 'Efectivo', amount: 4250 },
  { id: 'c2', time: '08:43', kind: 'VTD', reference: 'VTD-2026-00144', customer: 'Mostrador', method: 'QR', amount: 24000 },
  { id: 'c3', time: '09:02', kind: 'Pedido', reference: 'PED-2026-00905', customer: 'U.E. Santa Ana', method: 'Transferencia', amount: 500000 },
  { id: 'c4', time: '09:08', kind: 'VTA', reference: 'VTA-2026-00147', customer: 'Sofía Méndez', method: 'Efectivo', amount: 36400, inReview: true },
  { id: 'c5', time: '09:31', kind: 'Anticipo', reference: 'ANT-2026-00012', customer: 'Librería El Estudiante', method: 'Pago mixto', amount: 80000 },
  { id: 'c6', time: '09:40', kind: 'VTA', reference: 'VTA-2026-00148', customer: 'Mostrador', method: 'QR', amount: 1850, voided: true },
]

export const DEMO_REQUESTS: RequestView[] = [
  { id: 'r1', type: 'method', status: 'pending', reference: 'VTA-2026-00147', detail: 'Efectivo → QR', amount: 36400, createdLabel: '09:15' },
  { id: 'r2', type: 'void', status: 'approved', reference: 'VTA-2026-00148', detail: 'Cliente desistió', amount: 1850, createdLabel: '09:42' },
]

export const DEMO_AUDITS: AuditView[] = [
  { number: 1, status: 'Registrado', window: '10:00 – 10:30', counted: 61500, expected: 61500, result: 'Cuadra' },
  { number: 2, status: 'Pendiente', window: '12:00 – 12:30' },
  { number: 3, status: 'Programado', window: '13:30 – 14:00' },
]
