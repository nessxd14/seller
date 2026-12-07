// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { VentaDirectaRecord } from '../../../application/shared/models'
import { VentaDirectaPageKit } from '../VentaDirectaPageKit'

const mocks = vi.hoisted(() => ({ listAbiertas: vi.fn(), listPorCobrar: vi.fn(), info: vi.fn(), cobrarVtd: vi.fn(), getById: vi.fn(), puedeAnular: vi.fn() }))
vi.mock('../../../context/CajaAlmacenContext', () => ({ useCajaAlmacen: () => ({ refresh: () => Promise.resolve() }) }))
vi.mock('../../../context/CashSessionContext', () => ({ useCashSession: () => ({ sessionId: '1' }) }))
vi.mock('../../../components/VtdTicketPreviewModal', () => ({ VtdTicketPreviewModal: ({ venta }: { venta: VentaDirectaRecord }) => <div role="dialog" aria-label="ticket">ticket {venta.numero}</div> }))
vi.mock('../../../infrastructure/services', () => ({
  authSessionProvider: { subscribe: () => () => {} },
  anulacionService: { puedeAnular: (...a: unknown[]) => mocks.puedeAnular(...a), anular: vi.fn(), solicitar: vi.fn() },
  ventaDirectaService: {
    listAbiertas: (...a: unknown[]) => mocks.listAbiertas(...a),
    listPorCobrar: (...a: unknown[]) => mocks.listPorCobrar(...a),
    infoCajaAlmacen: (...a: unknown[]) => mocks.info(...a),
    cobrarVtd: (...a: unknown[]) => mocks.cobrarVtd(...a),
    getById: (...a: unknown[]) => mocks.getById(...a),
  },
}))

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.open = true }
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.open = false }
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

const base: VentaDirectaRecord = {
  id: '1', numero: 'VTD-2026-00001', estado: 'ABIERTA', modo: 'POSTCOBRADO', ubicacionId: 1, sesionCajaId: '1',
  subtotalCents: 15000, discountCents: 0, totalCents: 15000, paidCents: 0, cobroExigible: true, pagoPosterior: false,
  creadoEn: new Date().toISOString(), lines: [{ id: 'l1', productId: '9', name: 'Resma', sku: 'R', cantidadPresentacion: 1, precioUnitarioCents: 15000 }],
}
const ficha = () => within(screen.getByRole('region', { name: 'Resumen rápido' }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listAbiertas.mockResolvedValue([base])
  mocks.listPorCobrar.mockResolvedValue([])
  mocks.info.mockResolvedValue([])
  mocks.puedeAnular.mockResolvedValue(true)
})
afterEach(cleanup)

describe('VentaDirectaPageKit — bandeja del kit sobre la lógica de Venta Directa', () => {
  it('cobra en efectivo con el diálogo del kit, con los mismos pagos de siempre', async () => {
    mocks.cobrarVtd.mockResolvedValue({ reintento: false, sesionCajaId: '1', ventas: [], totalBs: 150, cambioBs: 0, pendienteVerificacion: false })
    mocks.getById.mockResolvedValue({ ...base, paidCents: 15000 })
    render(<VentaDirectaPageKit notify={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cobrar' }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Monto recibido (Bs)' }), { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cobro' }))
    await waitFor(() => expect(mocks.cobrarVtd).toHaveBeenCalledWith({ ventaIds: ['1'], sesionCajaId: '1', pagos: [{ method: 'cash', amountCents: 15000, receivedCents: 20000 }] }))
    await screen.findByText('ticket VTD-2026-00001')
  })

  it('no deja confirmar un efectivo menor al total, y el QR se registra sin monto recibido', async () => {
    mocks.cobrarVtd.mockResolvedValue({ reintento: false, sesionCajaId: '1', ventas: [], totalBs: 150, cambioBs: 0, pendienteVerificacion: false })
    mocks.getById.mockResolvedValue(base)
    render(<VentaDirectaPageKit notify={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cobrar' }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Monto recibido (Bs)' }), { target: { value: '100' } })
    expect((screen.getByRole('button', { name: 'Confirmar cobro' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'QR' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cobro' }))
    await waitFor(() => expect(mocks.cobrarVtd).toHaveBeenCalledWith({ ventaIds: ['1'], sesionCajaId: '1', pagos: [{ method: 'qr', amountCents: 15000 }] }))
  })

  it('una venta pagada no ofrece cobro ni pago posterior, y el filtro de cobro la separa', async () => {
    mocks.listAbiertas.mockResolvedValue([{ ...base, paidCents: 15000 }, { ...base, id: '2', numero: 'VTD-2026-00002' }])
    render(<VentaDirectaPageKit notify={() => {}} />)
    await screen.findByRole('button', { name: /VTD-2026-00001/ })
    expect(ficha().queryByRole('button', { name: 'Cobrar' })).toBeNull()
    expect(ficha().queryByRole('button', { name: 'Pago posterior' })).toBeNull()
    fireEvent.change(screen.getByRole('combobox', { name: 'Cobro' }), { target: { value: 'unpaid' } })
    expect(screen.queryByRole('button', { name: /VTD-2026-00001/ })).toBeNull()
    expect(ficha().getByRole('button', { name: 'Cobrar' })).toBeTruthy()
  })

  it('de otros turnos solo se puede cobrar', async () => {
    mocks.listAbiertas.mockResolvedValue([])
    mocks.listPorCobrar.mockResolvedValue([{ ventaId: '9', numero: 'VTD-2026-00009', estado: 'COMPLETADA', totalBs: 80, pagoPosterior: true, pagoPosteriorMotivo: 'Paga el viernes', creadoEn: new Date().toISOString(), sesionCreacionId: '0' }])
    render(<VentaDirectaPageKit notify={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: /Otros turnos/ }))
    await screen.findByRole('button', { name: /VTD-2026-00009/ })
    expect(ficha().getByRole('button', { name: 'Cobrar' })).toBeTruthy()
    expect(ficha().queryByRole('button', { name: 'Consultar entrega' })).toBeNull()
    expect(ficha().queryByRole('button', { name: 'Anular' })).toBeNull()
  })
})
