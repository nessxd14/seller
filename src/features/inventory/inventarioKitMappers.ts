import { toStockProduct } from '../products/productosKitMappers'
import type { InventoryRow, StockState } from '../../ui/operaciones/types'
import type { FilaInventario } from './InventoryPage'

const estados: Record<NonNullable<FilaInventario['state']>, StockState> = { ok: 'ok', 'low-stock': 'low', 'no-stock': 'out' }
export const cantidad = (valor: number) => valor.toLocaleString('es-BO', { maximumFractionDigits: 2 })

/** Fila de inventario → fila del kit. Sin stock consultado no hay cifras, solo el motivo. */
export function toInventoryRow({ product, stock, state }: FilaInventario, errorStock: boolean): InventoryRow {
  return {
    ...toStockProduct(product),
    shop: stock?.tienda ?? 0,
    warehouse: stock?.almacen ?? 0,
    cells: [
      stock?.hasSucursalSplit ? cantidad(stock.tienda) : '—',
      stock?.hasSucursalSplit ? cantidad(stock.almacen) : '—',
      stock ? cantidad(stock.total) : '…',
    ],
    state: state ? estados[state] : undefined,
    pending: errorStock ? 'Sin verificar' : 'Consultando…',
  }
}
