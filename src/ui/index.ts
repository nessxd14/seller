/**
 * Kit de interfaz de Seller (rediseño dic 2026). Punto de entrada único:
 *   import { SellerShell, VentaView, CajaView, Button } from '../ui'
 *
 * Reglas en src/ui/README.md. Resumen: las vistas reciben datos y callbacks por props
 * y no importan contextos, servicios ni Supabase.
 */
import './base.css'

export * from './primitives/Button'
export * from './primitives/SplitButton'
export * from './primitives/Display'
export * from './primitives/Inputs'
export * from './primitives/Dialog'
export * from './primitives/Toast'
export * from './primitives/useToast'

export * from './shell/navigation'
export * from './shell/SellerShell'
export * from './shell/PageHeader'

export * from './venta/types'
export * from './venta/VentaView'

export * from './caja/types'
export * from './caja/CajaView'

export * from './format'
