import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Ban, Banknote, Building2, FileSignature, HandCoins, Landmark, QrCode, Repeat, Send, ShoppingBag, Truck, Wallet, type LucideIcon } from 'lucide-react'

/** Un único mapa de iconos y colores para tipos de movimiento y métodos de pago de Caja. */
export interface VisualCaja { icono: LucideIcon; label: string; bg: string; ink: string }

export type TipoCajaId = 'VENTA' | 'VTD' | 'COBRO' | 'GASTO' | 'REMESA' | 'INYECCION' | 'ANULACION' | 'SALDO' | 'CAMBIO_METODO'

export const TIPOS_CAJA: Record<TipoCajaId, VisualCaja> = {
  VENTA: { icono: ShoppingBag, label: 'Venta', bg: '#dbeafe', ink: '#1e40af' },
  VTD: { icono: Truck, label: 'VTD', bg: '#e0e7ff', ink: '#3730a3' },
  COBRO: { icono: HandCoins, label: 'Cobro', bg: '#ccfbf1', ink: '#115e59' },
  GASTO: { icono: ArrowUpRight, label: 'Gasto', bg: '#fef3c7', ink: '#854F0B' },
  REMESA: { icono: Send, label: 'Remesa', bg: '#e2e8f0', ink: '#334155' },
  INYECCION: { icono: ArrowDownLeft, label: 'Inyección', bg: '#e2e8f0', ink: '#334155' },
  ANULACION: { icono: Ban, label: 'Anulación', bg: '#fde2df', ink: '#a13a2f' },
  SALDO: { icono: Wallet, label: 'Saldo', bg: '#ede9fe', ink: '#5b21b6' },
  CAMBIO_METODO: { icono: Repeat, label: 'Cambio de método', bg: '#ccfbf1', ink: '#0f766e' },
}

export const METODOS_CAJA: Record<string, VisualCaja> = {
  EFECTIVO: { icono: Banknote, label: 'Efectivo', bg: '#dcfce7', ink: '#166534' },
  QR: { icono: QrCode, label: 'QR', bg: '#dbeafe', ink: '#1e40af' },
  TRANSFERENCIA: { icono: ArrowLeftRight, label: 'Transferencia', bg: '#e0e7ff', ink: '#3730a3' },
  DEPOSITO: { icono: Landmark, label: 'Depósito', bg: '#e2e8f0', ink: '#334155' },
  SIGEP: { icono: Building2, label: 'SIGEP', bg: '#fae8ff', ink: '#86198f' },
  CHEQUE: { icono: FileSignature, label: 'Cheque', bg: '#ffedd5', ink: '#9a3412' },
  SALDO_FAVOR: { icono: Wallet, label: 'Saldo a favor', bg: '#ede9fe', ink: '#5b21b6' },
}

const METODO_DESCONOCIDO: VisualCaja = { icono: Landmark, label: 'Otro', bg: '#e2e8f0', ink: '#334155' }

export const metodoVisual = (metodo: string): VisualCaja => METODOS_CAJA[metodo] ?? { ...METODO_DESCONOCIDO, label: metodo }

/** Tipo de un movimiento del turno (misma regla que usaba la tabla de actividad). */
export function tipoCajaDe(m: { tipo: string; subtipo?: string; documento?: string }): TipoCajaId {
  if (m.tipo === 'VENTA') return m.documento?.startsWith('VTD') ? 'VTD' : 'VENTA'
  if (m.tipo === 'ANTICIPO') return 'COBRO'
  if (m.subtipo === 'GASTO') return 'GASTO'
  if (m.subtipo === 'REMESA') return 'REMESA'
  if (m.subtipo === 'INYECCION') return 'INYECCION'
  if (m.tipo === 'ANULACION') return 'ANULACION'
  if (m.tipo === 'SALDO_FAVOR' || m.tipo === 'SALDO_REVERTIDO') return 'SALDO'
  if (m.tipo === 'CAMBIO_METODO') return 'CAMBIO_METODO'
  return 'REMESA'
}

export type EstadoQr = 'verificado' | 'esperando' | 'sin-confirmar' | 'monto-distinto'

/** Estado visible del QR a partir de `estado_verificacion` (más los estados de comprobación del banco). */
export function estadoQrDe(estadoVerificacion: string): EstadoQr {
  switch (estadoVerificacion) {
    case 'PENDIENTE': return 'esperando'
    case 'RECHAZADO': case 'SIN_CONFIRMAR': return 'sin-confirmar'
    case 'MONTO_DISTINTO': case 'DISTINTO': return 'monto-distinto'
    default: return 'verificado'
  }
}

export const ESTADO_QR_TEXTO: Record<EstadoQr, string> = {
  verificado: 'verificado por el banco',
  esperando: 'esperando al banco',
  'sin-confirmar': 'sin confirmar',
  'monto-distinto': 'monto distinto al del banco',
}
