import { describe, expect, it } from 'vitest'
import { ESTADOS_STOCK, ESTADO_STOCK_CONFIG, estadoStock } from './stockIndicator'

describe('estadoStock', () => {
  it('tienda y almacén con stock → ambos', () => expect(estadoStock(3, 10)).toBe('ambos'))
  it('solo almacén → almacen', () => expect(estadoStock(0, 10)).toBe('almacen'))
  it('solo tienda → tienda', () => expect(estadoStock(5, 0)).toBe('tienda'))
  it('ambos en cero → agotado', () => expect(estadoStock(0, 0)).toBe('agotado'))
  it('negativos cuentan como cero', () => {
    expect(estadoStock(-4, 7)).toBe('almacen')
    expect(estadoStock(2, -1)).toBe('tienda')
    expect(estadoStock(-1, -1)).toBe('agotado')
  })
  it('límite: 1 ya es stock', () => expect(estadoStock(1, 1)).toBe('ambos'))
  it('undefined / NaN cuentan como cero (el llamador decide si hay estado)', () => {
    expect(estadoStock(undefined, 5)).toBe('almacen')
    expect(estadoStock(Number.NaN, undefined)).toBe('agotado')
  })
  it('cada estado tiene configuración', () => {
    for (const e of ESTADOS_STOCK) expect(ESTADO_STOCK_CONFIG[e].etiqueta).toBeTruthy()
  })
})
