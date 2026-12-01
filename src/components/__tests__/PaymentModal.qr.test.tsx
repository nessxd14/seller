// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PaymentModal } from '../PaymentModal'

const s = vi.hoisted(() => ({
  checkout: vi.fn(), banco: vi.fn(), estadoPago: vi.fn(), setCobro: vi.fn(), gracias: vi.fn(), cfg: { hay: true }, admin: { v: false }, newOperation: vi.fn(),
}))
vi.mock('../../context/PosContext', () => ({ usePos: () => ({ cart: [{ id: 1, cantidad: 1, precioAplicado: 100, descuentoPct: 0, ubicacion: 'Tienda' }], discount: 0, total: 100, customer: null, operationId: 'op-qr', newOperation: s.newOperation, notifyVentaCompletada: vi.fn() }) }))
vi.mock('../../context/CashSessionContext', () => ({ useCashSession: () => ({ sessionId: '25' }) }))
vi.mock('../../infrastructure/services', () => ({ saleService: { checkout: s.checkout }, turnoService: { estadoBancoQr: s.banco, estadoPagoQr: s.estadoPago }, configService: { getEmpresa: vi.fn() } }))
vi.mock('../../infrastructure/supabase/SaldoCliente.supabase', () => ({ avisarSaldoActualizado: vi.fn() }))
vi.mock('../../hooks/useSaldoCliente', () => ({ useSaldoCliente: () => ({ saldo: { disponible: 0, saldoConfirmado: 0, esAcreedor: false }, loading: false, error: '', refresh: vi.fn() }) }))
vi.mock('../VentaTicket', () => ({ VentaTicket: () => null }))
vi.mock('../../features/pantalla/PantallaClienteContext', () => ({ usePantallaCliente: () => ({ setCobro: s.setCobro, anunciarGracias: s.gracias }) }))
vi.mock('../../config/qrCobro', () => ({ hayQrCobro: () => s.cfg.hay, obtenerUrlQrCobro: async () => 'https://x.test/qr-firmado.png' }))
vi.mock('../useCobroDestino', () => ({ useEsEncargado: () => s.admin.v }))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  s.cfg.hay = true
  s.admin.v = false
  s.banco.mockResolvedValue({ ultimoLatido: null, minutosDesde: 0.1, enLinea: true })
  s.estadoPago.mockResolvedValue('PENDIENTE')
  s.checkout.mockImplementation(async () => ({ saleId: '1', numero: 'VTA-QR-1', totalCents: 10000, balanceAppliedCents: 0, isRetry: false }))
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const metodo = (nombre: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${nombre}$`) }))
const cobrar = () => fireEvent.click(screen.getByRole('button', { name: 'Confirmar cobro' }))
const escribir = (label: string, valor: number) => { const input = screen.getByLabelText(label); fireEvent.focus(input); fireEvent.change(input, { target: { value: String(valor) } }); fireEvent.blur(input) }
const ultimoCobro = () => s.setCobro.mock.calls.filter((c) => c[0]).at(-1)?.[0]

describe('PaymentModal — QR estático de la tienda', () => {
  it('con QR muestra la imagen, el monto exacto y los avisos; con efectivo no', async () => {
    render(<PaymentModal onClose={() => {}} />)
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
    metodo('QR')
    expect(((await screen.findByAltText('QR de la tienda')) as HTMLImageElement).src).toBe('https://x.test/qr-firmado.png')
    expect(screen.getByText('Bs 100,00', { selector: '.qr-cobro-monto' })).toBeTruthy()
    expect(screen.getByText(/El cliente escanea y paga el monto exacto/)).toBeTruthy()
    expect(screen.getByRole('note').textContent).toBe('No entregues la mercadería hasta ver «Pago recibido».')
    metodo('Efectivo')
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
  })

  it('«Cobrar de otra forma» vuelve a efectivo', async () => {
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    fireEvent.click(await screen.findByRole('button', { name: 'Cobrar de otra forma' }))
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
    expect(screen.getByRole('button', { name: /^Efectivo$/ }).className).toContain('active')
  })

  it('pago mixto: el QR lleva la parte digital; con transferencia no hay QR', async () => {
    render(<PaymentModal onClose={() => {}} />)
    metodo('Pago mixto')
    escribir('Efectivo (Bs)', 40)
    expect(await screen.findByAltText('QR de la tienda')).toBeTruthy()
    expect(screen.getByText('Bs 60,00', { selector: '.qr-cobro-monto' })).toBeTruthy()
    fireEvent.change(screen.getByDisplayValue('QR', { exact: false }) ?? document.body, { target: { value: 'transferencia' } })
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
  })

  it('publica cobro.qr (esperando, con la URL firmada y el monto) en la pantalla del cliente', async () => {
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    await waitFor(() => expect(ultimoCobro()).toMatchObject({ metodo: 'qr', qr: { imagenUrl: 'https://x.test/qr-firmado.png', monto: 100, estado: 'esperando' } }))
  })

  it('sin QR configurado no hay imagen y un admin ve el aviso para configurarlo', async () => {
    s.cfg.hay = false
    s.admin.v = true
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
    expect((await screen.findByRole('note')).textContent).toBe('Configura el QR de la tienda en Configuración')
    expect(ultimoCobro()).toEqual({ metodo: 'qr' })
    // sigue pudiendo cobrar por QR, como siempre
    expect((screen.getByRole('button', { name: 'Confirmar cobro' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('sin QR configurado y sin ser admin no aparece ningún aviso', () => {
    s.cfg.hay = false
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('banco sin conexión: no retiene, avisa y la pantalla queda «sin confirmar»', async () => {
    s.banco.mockResolvedValue({ ultimoLatido: null, minutosDesde: 30, enLinea: false })
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    cobrar()
    expect(await screen.findByText('¡Cobro confirmado!')).toBeTruthy()
    expect(screen.getByText('Banco sin conexión: el QR queda pendiente y lo verifica el gerente.')).toBeTruthy()
    expect(s.gracias).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'VTA-QR-1', cobro: expect.objectContaining({ qr: expect.objectContaining({ estado: 'sin_confirmar' }) }) }))
  })

  it('banco en línea: espera con el QR a la vista y «Dejar pendiente» deja el pago sin confirmar', async () => {
    const onClose = vi.fn()
    render(<PaymentModal onClose={onClose} />)
    metodo('QR')
    cobrar()
    expect(await screen.findByText('Esperando confirmación del QR…')).toBeTruthy()
    expect(screen.getByText('Monto QR: Bs 100,00')).toBeTruthy()
    expect(screen.getByAltText('QR de la tienda')).toBeTruthy()
    expect(screen.getByText('Esperando al banco')).toBeTruthy()
    expect(s.gracias).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Dejar pendiente' }))
    expect(s.gracias).toHaveBeenCalledWith(expect.objectContaining({ cobro: expect.objectContaining({ qr: expect.objectContaining({ estado: 'sin_confirmar' }) }) }))
    expect(s.newOperation).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('verificado: «Pago recibido» en verde 1,5 s, la tablet pasa a pagado y luego sale el éxito normal', async () => {
    s.estadoPago.mockResolvedValue('VERIFICADO')
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    await screen.findByAltText('QR de la tienda')
    vi.useFakeTimers()
    cobrar()
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(screen.getByText('Esperando confirmación del QR…')).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(3100) })
    expect(screen.getByText(/Pago recibido · Bs 100,00/)).toBeTruthy()
    expect(screen.getByText(/el ticket se cierra solo/)).toBeTruthy()
    expect(ultimoCobro()).toMatchObject({ qr: { estado: 'pagado' } })
    expect(s.gracias).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1600) })
    expect(screen.getByText('¡Cobro confirmado!')).toBeTruthy()
    expect(s.gracias).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'VTA-QR-1', cobro: expect.objectContaining({ qr: expect.objectContaining({ estado: 'pagado', confirmadoEn: expect.any(String) }) }) }))
  })

  it('sin QR configurado la retención conserva sus textos de siempre', async () => {
    s.cfg.hay = false
    render(<PaymentModal onClose={() => {}} />)
    metodo('QR')
    cobrar()
    expect(await screen.findByText('Esperando confirmación del QR…')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dejar retenida' })).toBeTruthy()
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
  })
})
