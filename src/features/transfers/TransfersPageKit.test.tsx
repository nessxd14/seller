// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AuthSession } from '../../application/auth/AuthSessionProvider'
import { TransfersPageKit } from './TransfersPageKit'

const mocks = vi.hoisted(() => ({ list: vi.fn(), getById: vi.fn(), create: vi.fn(), search: vi.fn(), presentations: vi.fn() }))
vi.mock('../../infrastructure/services', () => ({ transferService: mocks, productRepository: { search: mocks.search }, listPresentations: mocks.presentations }))
vi.mock('../../context/PosContext', () => ({ usePos: () => ({ loadTrasladoDraft: vi.fn() }) }))
vi.mock('../../components/TrasladoExportable', () => ({ TrasladoExportable: () => null }))
vi.mock('../../components/TrasladoQr', () => ({ TrasladoQr: () => null }))

const session = (role: AuthSession['user']['role'], sucursalId?: number): AuthSession => ({ user: { id: 'u', name: role, role, active: true, sucursalId }, expiresAt: '2999-01-01' })
const record = { id: '1', numero: 'TRA-QA', motivo: 'REPOSICION', estado: 'SOLICITADO', sucursalOrigenId: 1, sucursalDestinoId: 2, solicitadoPor: 'QA', solicitadoEn: '2026-10-01', creadoEn: '2026-10-01', lines: [{ id: '11', productId: '1', name: 'Cajas QA', sku: 'QA', cantidadBase: 10, cantidadDespachada: 0, estado: 'POR_DESPACHAR' }] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue([record])
  mocks.getById.mockResolvedValue(record)
  mocks.create.mockResolvedValue(record)
  mocks.search.mockResolvedValue({ items: [{ id: 7, nombre: 'Goma', sku: 'G-1' }], total: 1 })
  mocks.presentations.mockResolvedValue([{ id: 3, nombre: 'Unidad', factorUnidadBase: 1, esBase: true }, { id: 4, nombre: 'Caja', factorUnidadBase: 12, esBase: false }])
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('TransfersPageKit', () => {
  it('abre el mismo detalle de siempre para registrar la salida', async () => {
    render(<TransfersPageKit session={session('almacenero', 1)} notify={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Abrir traslado' }))

    expect(await screen.findByRole('button', { name: /Registrar salida/ })).toBeTruthy()
  })

  it('crea la solicitud con presentación y cantidad decimal', async () => {
    const notify = vi.fn()
    render(<TransfersPageKit session={session('vendedor', 2)} notify={notify} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Nueva solicitud' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar producto' }), { target: { value: 'goma' } })
    fireEvent.click(await screen.findByRole('button', { name: /Goma/ }))
    fireEvent.change(await screen.findByLabelText('Presentación Goma'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Cantidad Goma'), { target: { value: '1.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear solicitud' }))

    await waitFor(() => expect(notify).toHaveBeenCalledWith('Solicitud de traslado creada'))
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      motivo: 'REPOSICION', sucursalOrigenId: 1, sucursalDestinoId: 2,
      lines: [{ productId: '7', nota: undefined, presentacionId: 4, cantidadPresentacion: 1.5 }],
    }))
  })

  it('no deja crear con la cantidad vacía', async () => {
    render(<TransfersPageKit session={session('vendedor', 2)} notify={vi.fn()} initialRequest={{ productId: '7', productName: 'Goma', productSku: 'G-1', quantity: 5 }} />)

    fireEvent.change(await screen.findByLabelText('Cantidad Goma'), { target: { value: '' } })

    expect((screen.getByRole('button', { name: 'Crear solicitud' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
