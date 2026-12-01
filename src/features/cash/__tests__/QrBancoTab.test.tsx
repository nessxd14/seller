// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import type { PagoDigital } from '../../../application/shared/models'
import { QrBancoTab } from '../QrBancoTab'
import { ordenarPagosParaVincular } from '../VincularMovimientoModal'

vi.mock('../useCashRefresh', () => ({ useCashRefresh: (refresh: () => Promise<void>) => { useEffect(() => { void refresh() }, [refresh]) } }))
const s = vi.hoisted(() => ({ pagos: vi.fn(), movs: vi.fn(), sinVincular: vi.fn(), banco: vi.fn(), vincular: vi.fn(), manual: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({
  turnoService: { pagosDigitales: s.pagos, movimientosBancoPeriodo: s.movs, movimientosBancoSinVincular: s.sinVincular, estadoBancoQr: s.banco, vincularPagoQr: s.vincular, verificarPagoManual: s.manual },
  saleService: { getTicket: vi.fn() }, anulacionService: { puedeAnular: vi.fn().mockResolvedValue(false), listar: vi.fn().mockResolvedValue([]) },
}))

const ahora = Date.now()
const hace = (m: number) => new Date(ahora - m * 60_000).toISOString()
const pago = (id: string, over: Partial<PagoDigital> = {}): PagoDigital => ({ ventaPagoId: id, ventaId: `v${id}`, numero: `VTA-${id}`, metodo: 'QR', montoBs: 100, creadoEn: hace(3), estadoVerificacion: 'PENDIENTE', cajero: 'natalia@x.com', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  s.banco.mockResolvedValue({ ultimoLatido: hace(0.2), minutosDesde: 0.2, enLinea: true })
  s.vincular.mockResolvedValue(undefined)
  s.manual.mockResolvedValue(undefined)
})
afterEach(cleanup)

const montar = () => render(<QrBancoTab notify={() => {}} onContar={() => {}} />)

describe('pestaña «QR del banco»', () => {
  it('muestra la conexión, las cuatro celdas y clasifica las filas', async () => {
    s.pagos.mockResolvedValue([pago('1', { estadoVerificacion: 'VERIFICADO', verificadoPor: 'auto:bnb' }), pago('2'), pago('3', { creadoEn: hace(30) })])
    s.movs.mockResolvedValue([{ id: '9', bancoId: 'B9', importeBs: 100, fechaTransaccion: hace(2), ventaPagoId: '1', vinculadoPor: 'auto:bnb' }, { id: '10', bancoId: 'B10', importeBs: 33, fechaTransaccion: hace(5), ventaPagoId: null }])
    s.sinVincular.mockResolvedValue([{ id: '10', bancoId: 'B10', importeBs: 33, fechaTransaccion: hace(5) }])
    montar()
    expect(await screen.findByText('Pagos del banco en línea')).toBeTruthy()
    expect(screen.getByText(/Modo: QR estático de la tienda · API del BNB próximamente/)).toBeTruthy()
    expect(screen.getByText('Mismo monto ±2 % · hasta 10 min')).toBeTruthy()
    const celdas = screen.getByRole('region', { name: 'Resumen de comprobaciones' })
    expect(within(celdas).getByText('Verificados').parentElement!.textContent).toContain('1')
    expect(within(celdas).getByText('Pagos sin vincular').parentElement!.textContent).toContain('1')
    const grupo = screen.getByRole('group', { name: 'Filtrar comprobaciones' })
    expect(within(grupo).getByRole('button', { name: 'Todos 4' })).toBeTruthy()
    expect(within(grupo).getByRole('button', { name: 'Esperando 1' })).toBeTruthy()
    expect(within(grupo).getByRole('button', { name: 'Sin confirmar 1' })).toBeTruthy()
    expect(screen.getByText(/Todos los cobros usan el QR fijo de la tienda/)).toBeTruthy()
  })

  it('sin datos del banco lo dice', async () => {
    s.banco.mockResolvedValue({ ultimoLatido: null, minutosDesde: 30, enLinea: false })
    s.pagos.mockResolvedValue([]); s.movs.mockResolvedValue([]); s.sinVincular.mockResolvedValue([])
    montar()
    expect(await screen.findByText('Sin datos del banco')).toBeTruthy()
  })

  it('la fila de un movimiento sin ticket → Vincular abre el modal con los candidatos de sugerirPagosQr primero', async () => {
    s.pagos.mockResolvedValue([pago('1', { montoBs: 500, creadoEn: hace(20) }), pago('2', { montoBs: 100, creadoEn: hace(4) })])
    s.movs.mockResolvedValue([{ id: '10', bancoId: 'B10', importeBs: 100, fechaTransaccion: hace(3), ventaPagoId: null }])
    s.sinVincular.mockResolvedValue([{ id: '10', bancoId: 'B10', importeBs: 100, fechaTransaccion: hace(3) }])
    montar()
    const fila = await screen.findByRole('article', { name: 'Pago del banco sin ticket' })
    expect(fila.textContent).toContain('Llegó sin ticket')
    fireEvent.click(within(fila).getByRole('button', { name: 'Vincular' }))
    const dialogo = await screen.findByRole('dialog')
    expect(dialogo.className).toContain('centrada')
    const items = within(within(dialogo).getByRole('list', { name: 'Cobros pendientes' })).getAllByRole('listitem')
    expect(items[0].textContent).toContain('VTA-2')
    expect(items[0].textContent).toContain('coincide por monto y hora')
    expect(items[1].textContent).toContain('VTA-1')
    fireEvent.click(within(items[0]).getByRole('button', { name: 'Vincular' }))
    await waitFor(() => expect(s.vincular).toHaveBeenCalledWith('2', '10'))
  })

  it('«Revisar» abre el detalle; verificar a mano pide la referencia en línea', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    s.pagos.mockResolvedValue([pago('1', { creadoEn: hace(30) })])
    s.movs.mockResolvedValue([]); s.sinVincular.mockResolvedValue([])
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Revisar' }))
    const dialogo = await screen.findByRole('dialog')
    expect(dialogo.className).toContain('centrada')
    expect(within(dialogo).getByRole('list', { name: 'Pasos de la comprobación' })).toBeTruthy()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Verificar a mano' }))
    const confirmar = within(dialogo).getByRole('button', { name: 'Confirmar verificación' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    fireEvent.change(within(dialogo).getByLabelText('Referencia del pago'), { target: { value: 'REF-1' } })
    fireEvent.click(confirmar)
    await waitFor(() => expect(s.manual).toHaveBeenCalledWith('1', 'REF-1', true))
    expect(prompt).not.toHaveBeenCalled()
  })

  it('el detalle de un pago verificado muestra el resumen y no ofrece verificar', async () => {
    s.pagos.mockResolvedValue([pago('1', { estadoVerificacion: 'VERIFICADO', verificadoPor: 'auto:bnb' })])
    s.movs.mockResolvedValue([{ id: '9', bancoId: 'B9', importeBs: 100, fechaTransaccion: hace(2), ventaPagoId: '1', vinculadoPor: 'auto:bnb' }])
    s.sinVincular.mockResolvedValue([])
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Detalle' }))
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByText('Coincidencia automática')).toBeTruthy()
    expect(within(dialogo).queryByRole('button', { name: 'Verificar a mano' })).toBeNull()
    expect(within(dialogo).getByRole('button', { name: 'Ver productos' })).toBeTruthy()
  })
})

describe('orden del modal Vincular', () => {
  it('los pagos que sugerirPagosQr da como candidatos van primero y los demás después', () => {
    const lista = ordenarPagosParaVincular({ id: '1', bancoId: 'B', importeBs: 100, fechaTransaccion: hace(3), ventaPagoId: null }, [pago('a', { montoBs: 900 }), pago('b', { montoBs: 101 }), pago('t', { metodo: 'TRANSFERENCIA' })])
    expect(lista.map((x) => [x.pago.ventaPagoId, x.sugerido])).toEqual([['b', true], ['a', false]])
  })
})

describe('selector de periodo y comprobación «monto distinto»', () => {
  it('el periodo son pastillas (Hoy · Ayer · 7 días), no un select nativo', async () => {
    s.pagos.mockResolvedValue([]); s.movs.mockResolvedValue([]); s.sinVincular.mockResolvedValue([])
    const { container } = montar()
    const grupo = await screen.findByRole('group', { name: 'Periodo' })
    expect(within(grupo).getAllByRole('button').map((b) => b.textContent)).toEqual(['Hoy', 'Ayer', '7 días'])
    expect(within(grupo).getByRole('button', { name: 'Hoy' }).getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('select')).toBeNull()
    fireEvent.click(within(grupo).getByRole('button', { name: 'Ayer' }))
    expect(within(grupo).getByRole('button', { name: 'Ayer' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('un cobro de Bs 50 con un movimiento de Bs 48,50 tres minutos después sale «Monto distinto» con «Revisar»', async () => {
    s.pagos.mockResolvedValue([pago('1869', { montoBs: 50, creadoEn: hace(12) })])
    s.movs.mockResolvedValue([{ id: '10', bancoId: 'B10', importeBs: 48.5, fechaTransaccion: hace(9), ventaPagoId: null }])
    s.sinVincular.mockResolvedValue([{ id: '10', bancoId: 'B10', importeBs: 48.5, fechaTransaccion: hace(9) }])
    montar()
    const fila = await screen.findByRole('article', { name: 'Comprobación VTA-1869' })
    expect(fila.textContent).toContain('Monto distinto')
    expect(fila.textContent).toContain('Diferencia − Bs 1,50')
    expect(within(fila).getByRole('button', { name: 'Revisar' })).toBeTruthy()
  })

  it('las dos cajas «Cobrado en caja | Recibido en banco» viven en un mismo contenedor', async () => {
    s.pagos.mockResolvedValue([pago('1')]); s.movs.mockResolvedValue([]); s.sinVincular.mockResolvedValue([])
    const { container } = montar()
    await screen.findByRole('article', { name: 'Comprobación VTA-1' })
    const cajas = container.querySelector('.qr-fila-cajas') as HTMLElement
    expect(cajas.querySelector('[data-etiqueta="Cobrado en caja"]')).toBeTruthy()
    expect(cajas.querySelector('[data-etiqueta="Recibido en banco"]')).toBeTruthy()
  })
})
