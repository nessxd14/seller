// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BorradoresPageKit } from './BorradoresPageKit'

const { listMock, removeMock, getByIdMock, loadMock } = vi.hoisted(() => ({ listMock: vi.fn(), removeMock: vi.fn(), getByIdMock: vi.fn(), loadMock: vi.fn() }))

vi.mock('../../infrastructure/services', () => ({
  borradorOperacionService: { list: () => listMock(), remove: (id: string) => removeMock(id) },
  productRepository: { getById: (id: number) => getByIdMock(id) },
}))
vi.mock('../../context/PosContext', () => ({ usePos: () => ({ loadSuspendedSale: loadMock, loadTrasladoDraft: vi.fn(), loadVtdDraft: vi.fn() }) }))

const borrador = {
  id: 'b1', tipo: 'VENTA', titulo: 'Pedido Ana', creadoEn: '2026-12-01T10:00:00Z', actualizadoEn: '2026-12-01T10:00:00Z', expiraEn: '2999-01-01T00:00:00Z',
  contenido: { tipo: 'VENTA', channel: 'retail', discount: 0, cart: [{ id: 5, nombre: 'Jarro', cantidad: 2, precioAplicado: 10, descuento: 0, precio: 10 }] },
}

beforeEach(() => {
  listMock.mockReset().mockResolvedValue([borrador])
  removeMock.mockReset().mockResolvedValue(undefined)
  getByIdMock.mockReset().mockResolvedValue(null)
  loadMock.mockReset()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('BorradoresPageKit', () => {
  it('elimina el borrador elegido después de confirmar', async () => {
    const notify = vi.fn()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<BorradoresPageKit notify={notify} onRetomado={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar borrador' }))

    await waitFor(() => expect(notify).toHaveBeenCalledWith('Borrador eliminado'))
    expect(removeMock).toHaveBeenCalledWith('b1')
  })

  it('al retomar avisa los cambios antes de cargar la venta', async () => {
    render(<BorradoresPageKit notify={vi.fn()} onRetomado={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Retomar borrador' }))

    expect(await screen.findByText('Cambios desde que se guardó')).toBeTruthy()
    expect(loadMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar de todas formas' }))
    expect(loadMock).toHaveBeenCalled()
  })

  it('ofrece reintentar si la lista falla', async () => {
    listMock.mockRejectedValueOnce(new Error('sin red'))
    render(<BorradoresPageKit notify={vi.fn()} onRetomado={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect((await screen.findAllByText('Pedido Ana')).length).toBeGreaterThan(0)
  })
})
