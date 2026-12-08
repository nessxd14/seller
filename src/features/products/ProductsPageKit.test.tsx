// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ProductsPageKit } from './ProductsPageKit'

const { searchMock, batchMock, stockMock } = vi.hoisted(() => ({ searchMock: vi.fn(), batchMock: vi.fn(), stockMock: vi.fn() }))

vi.mock('../../infrastructure/services', () => ({
  productRepository: { search: (query: unknown) => searchMock(query) },
  getStockByProduct: (id: number) => stockMock(id),
  getStockBySucursalBatch: (ids: number[]) => batchMock(ids),
}))
vi.mock('../../config/featureFlags', () => ({ featureFlags: { supabase: false, uiKit: true } }))

const producto = { id: 5, nombre: 'Jarro', sku: 'J-1', precioRetail: 18.5, precioMayoreo: 17, precioInstitucional: 16, precioCorporativo: 18.5 }

beforeEach(() => {
  searchMock.mockReset().mockResolvedValue({ items: [producto], total: 1 })
  batchMock.mockReset().mockResolvedValue(new Map([[5, { tiendaVendible: 3, almacenVendible: 9 }]]))
  stockMock.mockReset().mockResolvedValue({ saldoDisponible: 12, onHand: [{ ubicacionId: 4, sucursalId: 2, cantidadBase: 3 }] })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('ProductsPageKit', () => {
  it('abre la ficha con el stock por ubicación', async () => {
    render(<ProductsPageKit notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Abrir ficha de Jarro' }))

    expect(await screen.findByText('Tienda · Ubicación 4')).toBeTruthy()
    expect(stockMock).toHaveBeenCalledWith(5)
  })

  it('Enter busca sin esperar (lector de códigos)', async () => {
    render(<ProductsPageKit notify={vi.fn()} />)
    const buscador = screen.getByRole('searchbox')

    fireEvent.change(buscador, { target: { value: '777' } })
    fireEvent.keyDown(buscador, { key: 'Enter' })

    expect(searchMock).toHaveBeenCalledWith(expect.objectContaining({ query: '777' }))
  })

  it('ofrece reintentar la disponibilidad', async () => {
    batchMock.mockRejectedValueOnce(new Error('sin red'))
    render(<ProductsPageKit notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    await waitFor(() => expect(screen.getByText('Tienda 3')).toBeTruthy())
  })
})
