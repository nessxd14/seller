// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SuspendedSalesPageKit } from './SuspendedSalesPageKit'

const { listMock, salesMock, removeMock } = vi.hoisted(() => ({ listMock: vi.fn(), salesMock: vi.fn(), removeMock: vi.fn() }))

vi.mock('../../infrastructure/services', () => ({ quoteService: { list: () => listMock(), getById: vi.fn().mockResolvedValue(null) } }))
vi.mock('../../infrastructure/local/suspendedSales', () => ({ readSuspendedSales: () => salesMock(), removeSuspendedSale: (id: string) => removeMock(id) }))

const venta = { id: '1', channel: 'retail', customer: 'Mostrador', total: 20, date: '2026-12-01T10:00:00Z', cart: [{ id: 5, nombre: 'Jarro', cantidad: 2, precioAplicado: 10, descuento: 0 }] }

beforeEach(() => {
  listMock.mockReset().mockResolvedValue([])
  salesMock.mockReset().mockReturnValue([venta])
  removeMock.mockReset()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('SuspendedSalesPageKit', () => {
  it('restaura la venta elegida', async () => {
    const onRestore = vi.fn()
    render(<SuspendedSalesPageKit hasCurrentCart={false} onRestore={onRestore} onIrVenta={vi.fn()} notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Restaurar venta' }))

    expect(onRestore).toHaveBeenCalledWith(venta)
  })

  it('no elimina si se cancela la confirmación', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<SuspendedSalesPageKit hasCurrentCart={false} onRestore={vi.fn()} onIrVenta={vi.fn()} notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar venta suspendida' }))

    expect(removeMock).not.toHaveBeenCalled()
  })

  it('avisa si no se pueden consultar las cotizaciones', async () => {
    listMock.mockRejectedValue(new Error('sin red'))
    salesMock.mockReturnValue([])
    render(<SuspendedSalesPageKit hasCurrentCart={false} onRestore={vi.fn()} onIrVenta={vi.fn()} notify={vi.fn()} />)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('No hay operaciones suspendidas')).toBeNull()
  })
})
