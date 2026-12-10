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
export * from './primitives/CartBits'
export * from './primitives/Dialog'
export * from './primitives/Toast'
export * from './primitives/useToast'

export * from './shell/navigation'
export * from './shell/SellerShell'
export * from './shell/PageHeader'
export * from './shell/AvisoVersion'

export * from './venta/types'
export * from './venta/VentaView'

export * from './caja/types'
export * from './caja/CajaView'

export * from './shared/Tray'
export * from './shared/Forms'

export * from './comercial/types'
export * from './comercial/OperationTrays'
export * from './comercial/CotizacionesView'
export * from './comercial/ClientesView'

export * from './operaciones/types'
export * from './operaciones/StockViews'
export * from './operaciones/TrasladosView'
export * from './operaciones/ReportesView'
export * from './operaciones/ConfiguracionView'

export * from './pedidos/types'
export * from './pedidos/PedidosView'
export * from './pedidos/OrderDialogs'

export * from './venta-directa/types'
export * from './venta-directa/VentaDirectaView'

export * from './format'
