// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ReportsPageKit } from './ReportsPageKit'

const repo = vi.hoisted(() => ({
  getVentas: vi.fn(), getProductosVendidos: vi.fn(), getCaja: vi.fn(), getCotizaciones: vi.fn(),
  getReorden: vi.fn(), getValuacion: vi.fn(), getSummary: vi.fn(),
}))
vi.mock('../../infrastructure/services', () => ({ reportsService: repo, ventaDirectaService: { getById: vi.fn().mockResolvedValue(null) } }))

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); window.history.replaceState(null, '', '/') })

const venta = { ventaId: '7', fecha: '2026-07-20', vendedor: 'Natalia', clienteId: null, cliente: 'San Marcos', subtotalCents: 15000, descuentoTotalCents: 0, totalCents: 15000, sesionCajaId: '1', metodos: 'QR', numero: 'VTA-2026-00007' }
const preparar = () => {
  repo.getVentas.mockResolvedValue({ items: [venta], total: 1 })
  repo.getSummary.mockResolvedValue({ totalVendidoCents: 15000, operaciones: 1, ticketPromedioCents: 15000, diferenciaCajaCents: 0 })
  repo.getReorden.mockResolvedValue({ items: [], total: 0 })
}

describe('ReportsPageKit', () => {
  it('muestra las ventas con su enlace y abre el detalle por la ruta', async () => {
    preparar()
    render(<ReportsPageKit notify={vi.fn()} />)
    const enlace = await screen.findByRole('link', { name: 'Ver venta VTA-2026-00007' })
    expect(enlace.getAttribute('href')).toBe('/ventas/7')
    expect(screen.getByText('Total vendido')).toBeTruthy()
    fireEvent.click(enlace)
    expect(window.location.pathname).toBe('/ventas/7')
    expect(await screen.findByText('No se encontró la venta')).toBeTruthy()
  })

  it('reorden no pide fechas ni resumen, avisa y no deja exportar vacío', async () => {
    preparar()
    render(<ReportsPageKit notify={vi.fn()} />)
    await screen.findByRole('link', { name: 'Ver venta VTA-2026-00007' })
    fireEvent.click(screen.getByText('Analítica de reorden', { selector: 'button, button *, label, label *' }))
    expect(await screen.findByText('No hay registros para este reporte')).toBeTruthy()
    expect(screen.queryByLabelText('Desde')).toBeNull()
    expect(screen.queryByText('Total vendido')).toBeNull()
    expect(screen.getByText(/Los mínimos de stock/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Exportar CSV/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('con el rango al revés no consulta y lo dice', async () => {
    preparar()
    render(<ReportsPageKit notify={vi.fn()} />)
    await screen.findByRole('link', { name: 'Ver venta VTA-2026-00007' })
    repo.getVentas.mockClear()
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2999-01-01' } })
    expect(await screen.findByText('Selecciona una fecha de inicio y una de fin en orden cronológico.')).toBeTruthy()
    expect(repo.getVentas).not.toHaveBeenCalled()
    expect(screen.queryByText('Total vendido')).toBeNull()
  })
})
