import {
  ArrowLeftRight, ChartNoAxesColumn, ClipboardList, FilePenLine, FileText, LayoutGrid, Package, PauseCircle,
  Percent, ReceiptText, Settings2, ShoppingBag, Users, Wallet, Warehouse, type LucideIcon,
} from 'lucide-react'

/**
 * Las claves son EXACTAMENTE los nombres de módulo que ya usa PosPage (`activeModule`)
 * y src/mobile/navegacionMovil.ts, para que conectar el kit no requiera traducir nombres.
 */
export type ModuleKey =
  | 'Venta' | 'Suspendidas' | 'Borradores' | 'Cotizaciones' | 'Pedidos' | 'Venta Directa'
  | 'Clientes' | 'Pagos' | 'Productos' | 'Inventario' | 'Traslados' | 'Caja' | 'Reportes' | 'Comisiones' | 'Configuración'

export interface NavModule { key: ModuleKey; icon: LucideIcon }

/** Rótulo corto bajo el ícono de la barra angosta. */
export const SHORT_LABEL: Record<ModuleKey, string> = {
  Venta: 'Venta', Suspendidas: 'Suspend.', Borradores: 'Borrad.', Cotizaciones: 'Cotizac.', Pedidos: 'Pedidos', 'Venta Directa': 'V. directa',
  Clientes: 'Clientes', Pagos: 'Pagos', Productos: 'Productos', Inventario: 'Inventario', Traslados: 'Traslados', Caja: 'Caja',
  Reportes: 'Reportes', Comisiones: 'Comisiones', 'Configuración': 'Ajustes',
}
export interface NavGroup { label: string; modules: NavModule[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Ventas',
    modules: [
      { key: 'Venta', icon: ShoppingBag }, { key: 'Suspendidas', icon: PauseCircle }, { key: 'Borradores', icon: FilePenLine },
      { key: 'Cotizaciones', icon: FileText }, { key: 'Pedidos', icon: ClipboardList }, { key: 'Venta Directa', icon: Warehouse },
    ],
  },
  {
    label: 'Operaciones',
    modules: [
      { key: 'Clientes', icon: Users }, { key: 'Pagos', icon: ReceiptText }, { key: 'Productos', icon: LayoutGrid },
      { key: 'Inventario', icon: Package }, { key: 'Traslados', icon: ArrowLeftRight }, { key: 'Caja', icon: Wallet },
      { key: 'Reportes', icon: ChartNoAxesColumn }, { key: 'Comisiones', icon: Percent }, { key: 'Configuración', icon: Settings2 },
    ],
  },
]

export const ALL_MODULES: NavModule[] = NAV_GROUPS.flatMap((group) => group.modules)

/** Accesos fijos de la barra inferior en celular; el resto va en «Más». */
export const MOBILE_PRIMARY: ModuleKey[] = ['Venta', 'Pedidos', 'Caja']
