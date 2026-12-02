// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PosProvider } from '../../context/PosContext'
import { ProductCatalog } from '../ProductCatalog'
import { getStockBySucursalBatch, productRepository } from '../../infrastructure/services'
import type { Product } from '../../types'

vi.mock('../../config/featureFlags', () => ({ featureFlags: { supabase: true } }))
vi.mock('../../infrastructure/services', () => ({
  productRepository: { search: vi.fn() },
  listBrands: vi.fn().mockResolvedValue({ marcas: [], sinMarca: 0 }),
  listFrecuentes: vi.fn().mockResolvedValue([]),
  listPresentations: vi.fn().mockResolvedValue([]),
  getStockBySucursalBatch: vi.fn(),
}))

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

const product = (id: number, nombre: string): Product => ({
  id, sku: `SKU-${id}`, codigoBarra: '', codigoFabrica: '', nombre, descripcion: '', categoria: '', imagen: '', color: '',
  precioRetail: 10, precioMayoreo: 10, precioInstitucional: 10, precioCorporativo: 10, stockTienda: 0, stockAlmacen: 0,
} as Product)
const pagina = (items: Product[]) => ({ items, page: 1, pageSize: 60, total: items.length })
const stockDe = (tienda: number, almacen = 0) => ({ tienda, almacen, tiendaLibre: false, almacenLibre: false, tiendaVendible: tienda, almacenVendible: almacen, tiendaReservado: 0, almacenReservado: 0, tiendaMotivo: null, almacenMotivo: null })

const montar = (search: string) => <PosProvider><ProductCatalog search={search} category="Todos" setCategory={() => {}} /></PosProvider>

describe('ProductCatalog — búsqueda sin parpadeo', () => {
  it('una segunda búsqueda pendiente no quita los productos que ya están en pantalla', async () => {
    let resolverSegunda: (value: ReturnType<typeof pagina>) => void = () => {}
    vi.mocked(productRepository.search)
      .mockResolvedValueOnce(pagina([product(1, 'Papel Bond')]))
      .mockImplementationOnce(() => new Promise((resolve) => { resolverSegunda = resolve }))
    vi.mocked(getStockBySucursalBatch).mockResolvedValue(new Map([[1, stockDe(4)]]))

    const { rerender, container } = render(montar('pap'))
    expect(await screen.findByText('Papel Bond')).toBeTruthy()

    rerender(montar('papel'))
    await waitFor(() => expect(productRepository.search).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Papel Bond')).toBeTruthy()
    expect(screen.queryByText('Buscando productos…')).toBeNull()
    expect(container.querySelector('.product-grid')?.getAttribute('aria-busy')).toBe('true')

    await act(async () => { resolverSegunda(pagina([product(2, 'Papel Carta')])) })
    expect(await screen.findByText('Papel Carta')).toBeTruthy()
    expect(container.querySelector('.product-grid')?.getAttribute('aria-busy')).toBe('false')
  })

  it('muestra el indicador solo cuando todavía no hay nada que mostrar', async () => {
    vi.mocked(productRepository.search).mockImplementation(() => new Promise(() => {}))
    render(montar(''))
    expect(await screen.findByText('Buscando productos…')).toBeTruthy()
  })

  it('el stock se pide una vez por producto: cambiar la búsqueda no repite lo ya leído', async () => {
    vi.mocked(productRepository.search)
      .mockResolvedValueOnce(pagina([product(1, 'Papel Bond')]))
      .mockResolvedValueOnce(pagina([product(1, 'Papel Bond'), product(2, 'Papel Carta')]))
    vi.mocked(getStockBySucursalBatch).mockImplementation(async (ids: number[]) => new Map(ids.map((id) => [id, stockDe(id * 10)])))

    const { rerender } = render(montar('pap'))
    await waitFor(() => expect(getStockBySucursalBatch).toHaveBeenCalledTimes(1), { timeout: 2000 })
    expect(vi.mocked(getStockBySucursalBatch).mock.calls[0][0]).toEqual([1])
    expect(await screen.findByText((_, el) => !!el?.classList.contains('stock-dot') && /Tienda\s*10$/.test(el.textContent ?? ''))).toBeTruthy()

    rerender(montar('papel'))
    await waitFor(() => expect(getStockBySucursalBatch).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(vi.mocked(getStockBySucursalBatch).mock.calls[1][0]).toEqual([2])
    expect(await screen.findByText((_, el) => !!el?.classList.contains('stock-dot') && /Tienda\s*20$/.test(el.textContent ?? ''))).toBeTruthy()
    expect(screen.getByText((_, el) => !!el?.classList.contains('stock-dot') && /Tienda\s*10$/.test(el.textContent ?? ''))).toBeTruthy()
  })
})

describe('ProductCatalog — indicador de stock', () => {
  it('muestra tienda y almacén juntos, el estado y filtra por estado', async () => {
    vi.mocked(productRepository.search).mockResolvedValue(pagina([product(1, 'Papel Bond'), product(2, 'Papel Carta')]))
    vi.mocked(getStockBySucursalBatch).mockResolvedValue(new Map([[1, stockDe(10, 7)], [2, stockDe(0, 0)]]))

    render(montar('pap'))
    expect(await screen.findByText('En ambos', { selector: '.estado-pill' }, { timeout: 2000 })).toBeTruthy()
    expect(screen.getByText('Sin existencias', { selector: '.estado-pill' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Sin existencias/ }).getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: /Sin existencias/ }))
    expect(screen.queryByText('Papel Bond')).toBeNull()
    expect(screen.getByText('Papel Carta')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Solo almacén/ }))
    expect(await screen.findByText(/Ningún producto en «Solo almacén»/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtro' }))
    expect(screen.getByText('Papel Bond')).toBeTruthy()
  })

  it('sin datos de stock no hay estado: tarjeta neutra y chips deshabilitados', async () => {
    vi.mocked(productRepository.search).mockResolvedValue(pagina([product(1, 'Papel Bond')]))
    vi.mocked(getStockBySucursalBatch).mockReturnValue(new Promise(() => {}))
    render(montar('pap'))
    expect(await screen.findByText('Papel Bond')).toBeTruthy()
    expect(document.querySelector('.estado-pill')).toBeNull()
    expect((screen.getByRole('button', { name: /En ambos/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})
