import { describe, expect, it } from 'vitest'
import type { Product } from '../../types'
import { notasDePrecio, toStockProduct } from './productosKitMappers'

const producto = {
  id: 5, nombre: 'Jarro', sku: 'J-1', codigoBarra: '777', categoria: 'Cocina',
  precioRetail: 18.5, precioMayoreo: 17, precioInstitucional: 16.1, precioCorporativo: 18.5, preciosHeredados: { corporativo: true },
} as unknown as Product

describe('toStockProduct', () => {
  it('pasa los precios a centavos y no muestra stock negativo', () => {
    const row = toStockProduct(producto, { tiendaVendible: -2, almacenVendible: 40 })
    expect(row.prices).toEqual({ retail: 1850, mayoreo: 1700, institucional: 1610, corporativo: 1850 })
    expect(row).toMatchObject({ shop: 0, warehouse: 40, subtitle: 'J-1 · 777' })
    expect(row.stockNote).toBeUndefined()
  })

  it('sin disponibilidad dice por qué en vez de mostrar ceros', () => {
    expect(toStockProduct(producto).stockNote).toBe('Consultando…')
    expect(toStockProduct(producto, undefined, true).stockNote).toBe('Sin verificar')
  })

  it('marca los canales que usan el precio de Retail', () => {
    expect(notasDePrecio(producto)).toEqual({ mayoreo: undefined, institucional: undefined, corporativo: 'Precio de Retail' })
  })
})
