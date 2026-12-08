// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { InventoryPageKit } from './InventoryPageKit'

const { searchMock, stockMock } = vi.hoisted(() => ({ searchMock: vi.fn(), stockMock: vi.fn() }))

vi.mock('../../infrastructure/services', () => ({
  productRepository: { search: (query: unknown) => searchMock(query) },
  getStockByProduct: (id: number) => stockMock(id),
  getStockByProductsBatch: vi.fn(),
}))
vi.mock('../../config/featureFlags', () => ({ featureFlags: { supabase: false, uiKit: true } }))
vi.mock('../../mobile/useEsCelular', () => ({ useEsCelular: () => false }))

const producto = { id: 5, nombre: 'Jarro', sku: 'J-1', stockTienda: 3, stockAlmacen: 4, precioRetail: 1, precioMayoreo: 1, precioInstitucional: 1, precioCorporativo: 1 }

beforeEach(() => {
  searchMock.mockReset().mockResolvedValue({ items: [producto], total: 1 })
  stockMock.mockReset().mockResolvedValue({ saldoDisponible: 7, onHand: [{ ubicacionId: 2, cantidadBase: 3 }] })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('InventoryPageKit', () => {
  it('muestra el detalle del producto elegido y lleva a Traslados', async () => {
    const onIrTraslados = vi.fn()
    render(<InventoryPageKit onIrTraslados={onIrTraslados} />)

    expect(await screen.findByText('Ubicación 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Traslados' }))
    expect(onIrTraslados).toHaveBeenCalled()
  })

  it('el filtro «Sin stock» deja fuera lo que tiene existencias', async () => {
    render(<InventoryPageKit onIrTraslados={vi.fn()} />)
    await screen.findByText('Ubicación 2')

    fireEvent.click(screen.getByRole('button', { name: 'Sin stock' }))

    expect(screen.getByText('No hay productos para esta vista')).toBeTruthy()
  })
})
