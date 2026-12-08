// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CustomersPageKit } from './CustomersPageKit'

const { listMock, saveMock } = vi.hoisted(() => ({ listMock: vi.fn(), saveMock: vi.fn() }))

vi.mock('../../infrastructure/services', () => ({
  customerService: { list: (query?: unknown) => listMock(query), save: (value: unknown) => saveMock(value) },
  authSessionProvider: { getSession: vi.fn().mockResolvedValue(null) },
}))
vi.mock('../../config/featureFlags', () => ({ featureFlags: { supabase: false, uiKit: true } }))

const cliente = { id: 'c1', name: 'Cliente Uno', type: 'wholesale', document: '555', phone: '', email: '', address: '', usualChannel: 'mayoreo', paymentTerms: 'Contado' }

beforeEach(() => {
  listMock.mockReset().mockResolvedValue([cliente])
  saveMock.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('CustomersPageKit', () => {
  it('guarda la ficha editada', async () => {
    const notify = vi.fn()
    render(<CustomersPageKit notify={notify} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Editar ficha' }))
    fireEvent.change(screen.getByLabelText('Dirección'), { target: { value: 'Calle 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }))

    await waitFor(() => expect(notify).toHaveBeenCalledWith('Cliente guardado'))
    expect(saveMock).toHaveBeenCalledWith({ ...cliente, address: 'Calle 1' })
  })

  it('ante un documento repetido enlaza al cliente que ya existe', async () => {
    saveMock.mockRejectedValue({ code: '23505' })
    listMock.mockImplementation((query) => Promise.resolve(query ? [{ ...cliente, id: 'c9', name: 'Ya Existe' }] : [cliente]))
    render(<CustomersPageKit notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Editar ficha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }))

    expect(await screen.findByRole('button', { name: 'Ver a Ya Existe' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Ya existe un cliente con ese documento')
  })

  it('una institución sin NIT no se guarda', async () => {
    render(<CustomersPageKit notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo cliente' }))
    fireEvent.change(screen.getByLabelText('Nombre del cliente *'), { target: { value: 'Alcaldía' } })
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'institutional' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }))

    expect(screen.getByRole('alert').textContent).toBe('El NIT es obligatorio para una institución.')
    expect(saveMock).not.toHaveBeenCalled()
  })
})
