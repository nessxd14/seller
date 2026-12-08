import { describe, expect, it } from 'vitest'
import type { Product } from '../../types'
import type { FilaInventario } from './InventoryPage'
import { toInventoryRow } from './inventarioKitMappers'

const product = { id: 5, nombre: 'Jarro', sku: 'J-1', precioRetail: 1, precioMayoreo: 1, precioInstitucional: 1, precioCorporativo: 1 } as unknown as Product
const fila = (cambios: Partial<FilaInventario>): FilaInventario => ({ id: 5, product, state: null, ...cambios })

describe('toInventoryRow', () => {
  it('traduce el estado y formatea las cifras', () => {
    const row = toInventoryRow(fila({ state: 'low-stock', stock: { tienda: 3, almacen: 4, total: 7, hasSucursalSplit: true } }), false)
    expect(row).toMatchObject({ state: 'low', cells: ['3', '4', '7'] })
  })

  it('sin reparto por sucursal solo muestra el total', () => {
    const row = toInventoryRow(fila({ state: 'ok', stock: { tienda: 0, almacen: 0, total: 20, hasSucursalSplit: false } }), false)
    expect(row.cells).toEqual(['—', '—', '20'])
  })

  it('sin stock consultado no inventa un estado', () => {
    expect(toInventoryRow(fila({}), false)).toMatchObject({ state: undefined, pending: 'Consultando…', cells: ['—', '—', '…'] })
    expect(toInventoryRow(fila({}), true).pending).toBe('Sin verificar')
  })
})
