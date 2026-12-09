import { describe, expect, it } from 'vitest'
import { products } from '../../data/products'
import type { CartItem } from '../../types'
import { matchesStockFilter, toCartMode, toCatalogProduct, toLineView, toPosMode } from './saleKitMappers'

const product = { ...products[0], precioRetail: 12.5 }
const item = (extra: Partial<CartItem> = {}): CartItem => ({
  ...product, cantidad: 3, ubicacion: 'Tienda', descuento: 0, precioAplicado: 12.5, ...extra,
} as CartItem)

describe('modo del carrito', () => {
  it('va y vuelve sin perder el modo', () => {
    for (const mode of ['venta', 'ventaDirecta', 'traslado'] as const) expect(toPosMode(toCartMode(mode))).toBe(mode)
    expect(toCartMode('ventaDirecta')).toBe('vtd')
  })
})

describe('línea del carrito', () => {
  it('pasa el importe a centavos y el origen Tienda', () => {
    expect(toLineView(item(), 'venta')).toMatchObject({ key: String(product.id), quantity: 3, amount: 3750, origin: 'shop', canMove: false, originLabel: undefined })
  })

  it('con VTD por línea la línea se mueve entre Tienda y Almacén y no lleva rótulo de origen', () => {
    expect(toLineView(item(), 'venta', true)).toMatchObject({ origin: 'shop', canMove: true })
    expect(toLineView(item({ ubicacion: 'Almacén' }), 'venta', true)).toMatchObject({ origin: 'warehouse', canMove: true, originLabel: undefined })
    expect(toLineView(item({ isCustomItem: true }), 'venta', true).canMove).toBe(false)
  })

  it('rotula por origen la línea de Almacén en una venta de mostrador', () => {
    expect(toLineView(item({ ubicacion: 'Almacén' }), 'venta')).toMatchObject({ origin: 'warehouse', originLabel: 'Almacén' })
  })

  it('no deja mover un ítem personalizado ni una línea de traslado', () => {
    expect(toLineView(item({ isCustomItem: true }), 'venta').canMove).toBe(false)
    expect(toLineView(item(), 'traslado')).toMatchObject({ origin: 'transfer', canMove: false })
  })

  it('no muestra importe en una línea sin precio', () => {
    expect(toLineView(item({ precioAplicado: 0 }), 'venta').amount).toBe(0)
  })
})

describe('tarjeta de catálogo', () => {
  const stock = { tienda: 4, almacen: -2 }

  it('ofrece un solo botón por modo y nunca un stock negativo', () => {
    expect(toCatalogProduct(product, { mode: 'venta', channel: 'retail', stock })).toMatchObject({ price: 1250, shopStock: 4, warehouseStock: 0, canAddShop: true, canAddVtd: false })
    expect(toCatalogProduct(product, { mode: 'ventaDirecta', channel: 'retail', stock })).toMatchObject({ canAddShop: false, canAddVtd: true })
  })

  it('marca el stock como pendiente mientras se consulta', () => {
    expect(toCatalogProduct(product, { mode: 'venta', channel: 'retail', stock: null }).stockPending).toBe(true)
  })

  it('en traslado dice lo que hay en el origen', () => {
    expect(toCatalogProduct(product, { mode: 'traslado', channel: 'retail', stock: { tienda: 1, almacen: 9 }, trasladoDesdeAlmacen: true }).originStockLabel).toBe('9 en origen')
  })

  it('avisa cuando no hay precio', () => {
    expect(toCatalogProduct({ ...product, precioRetail: 0 }, { mode: 'venta', channel: 'retail', stock }).priceNote).toBe('Sin precio')
  })
})

describe('filtro de stock', () => {
  it('agrupa los estados del catálogo', () => {
    expect(matchesStockFilter('ambos', 'shop')).toBe(true)
    expect(matchesStockFilter('almacen', 'shop')).toBe(false)
    expect(matchesStockFilter('almacen', 'warehouse')).toBe(true)
    expect(matchesStockFilter('agotado', 'none')).toBe(true)
    expect(matchesStockFilter(null, '')).toBe(true)
    expect(matchesStockFilter(null, 'none')).toBe(false)
  })
})
