// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { SupervisionPanel } from '../CashPage'
import { CashSessionProvider } from '../../../context/CashSessionContext'

vi.mock('../useCashRefresh', () => ({ useCashRefresh: (refresh: () => Promise<void>) => { useEffect(() => { void refresh() }, [refresh]) } }))

const m = vi.hoisted(() => ({
  puedeAnular: vi.fn(), listar: vi.fn(), cambios: vi.fn(), faltantes: vi.fn(), pagos: vi.fn(), faltanteResolver: vi.fn(), verificarManual: vi.fn(),
}))
vi.mock('../../../infrastructure/services', () => ({
  authSessionProvider: { getSession: vi.fn().mockResolvedValue(null), subscribe: () => () => {} },
  anulacionService: { puedeAnular: m.puedeAnular, listar: m.listar },
  cambioMetodoService: { listar: m.cambios, aprobar: vi.fn(), rechazar: vi.fn() },
  turnoService: {
    getSesionAbierta: vi.fn().mockResolvedValue(null),
    resumen: vi.fn(), arqueos: vi.fn().mockRejectedValue(new Error('x')), conteoCierre: vi.fn().mockResolvedValue(null),
    gastosPendientes: vi.fn().mockResolvedValue([]), turnosEnRevision: vi.fn().mockResolvedValue([]),
    faltantesPendientes: m.faltantes, faltantesResolver: m.faltanteResolver,
    estadoBancoQr: vi.fn().mockResolvedValue({ ultimoLatido: null, minutosDesde: null, enLinea: true }),
    pagosPorVerificar: m.pagos, movimientosBancoSinVincular: vi.fn().mockResolvedValue([]),
    verificarPagoManual: m.verificarManual, vincularPagoQr: vi.fn(), comprobanteUrl: vi.fn(),
  },
  ventaDirectaService: { listAbiertas: vi.fn().mockResolvedValue([]) },
  cashService: {}, sensitiveOperations: {},
}))

const ahora = new Date().toISOString()
const solicitud = { id: '3', ventaId: '5', numero: 'VTA-5', total: 40, ventaEstado: 'COMPLETADA', estado: 'SOLICITADA', motivo: 'Duplicado', solicitadaEn: ahora, sesionCobroAbierta: true, cobrado: 40 }
const faltante = { id: 'f1', sesionCajaId: '1', origen: 'ARQUEO', montoBs: 20, estado: 'PENDIENTE', creadoEn: ahora }
const pagoQr = { ventaPagoId: 'p1', ventaId: '5', numero: 'VTA-5', metodo: 'QR', montoBs: 50, creadoEn: ahora }
const montar = () => render(<CashSessionProvider><SupervisionPanel notify={() => {}} /></CashSessionProvider>)

beforeEach(() => {
  vi.clearAllMocks()
  m.puedeAnular.mockResolvedValue(false)
  m.listar.mockResolvedValue([])
  m.cambios.mockResolvedValue([])
  m.faltantes.mockResolvedValue([])
  m.pagos.mockResolvedValue([])
})
afterEach(cleanup)

describe('Supervisión — «Requiere tu acción»', () => {
  it('la ficha de Anulaciones enlaza a #bandeja-anulaciones cuando se puede anular', async () => {
    m.puedeAnular.mockResolvedValue(true)
    m.listar.mockResolvedValue([solicitud])
    montar()
    const ficha = await screen.findByRole('link', { name: /Anulaciones/ })
    expect(ficha.getAttribute('href')).toBe('#bandeja-anulaciones')
    expect(ficha.textContent).toContain('Bs 40,00 a devolver')
    expect(document.getElementById('bandeja-anulaciones')).toBeTruthy()
  })

  it('sin permiso para anular no hay ficha ni bandeja de anulaciones', async () => {
    montar()
    await screen.findByRole('link', { name: /Gastos/ })
    expect(screen.queryByRole('link', { name: /Anulaciones/ })).toBeNull()
    expect(document.getElementById('bandeja-anulaciones')).toBeNull()
  })

  it('la tira usa una columna por ficha visible y suma los pendientes', async () => {
    m.faltantes.mockResolvedValue([faltante])
    const { container } = montar()
    await screen.findByText('Requiere tu acción · 1 pendiente')
    const celdas = container.querySelector('.requiere-accion-celdas') as HTMLElement
    expect(celdas.querySelectorAll('a')).toHaveLength(4)
    expect(celdas.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))')
  })
})

describe('Supervisión — cambios de método de pago', () => {
  const cambio = { id: '4', ventaId: '5', numero: 'VTA-5', ventaPagoId: '9', sesionCajaId: '1', sesionEstado: 'ABIERTA', metodoAnterior: 'EFECTIVO', metodoNuevo: 'QR', montoBs: 100, motivoTipo: 'QR_MARCADO_EFECTIVO', detalle: 'Pagó con QR', estado: 'SOLICITADA', solicitadoPor: 'caja@x.com', solicitadoEn: ahora, bancoHint: { tipo: 'QR_ENCONTRADO', importe: 100, fecha: ahora } }

  it('la ficha va en 2.º lugar, enlaza a su bandeja y resume «Bs X · N verificados»', async () => {
    m.puedeAnular.mockResolvedValue(true)
    m.cambios.mockResolvedValue([cambio, { ...cambio, id: '5', bancoHint: { tipo: 'NO_ENCONTRADO' } }])
    const { container } = montar()
    const ficha = await screen.findByRole('link', { name: /Cambios de método/ })
    expect(ficha.getAttribute('href')).toBe('#bandeja-cambios-metodo')
    expect(ficha.textContent).toContain('Bs 200,00 · 1 verificados')
    const enlaces = Array.from(container.querySelectorAll('.requiere-accion-celdas a')).map((a) => a.textContent)
    expect(enlaces[1]).toContain('Cambios de método')
    expect(document.getElementById('bandeja-cambios-metodo')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aprobar los 1 verificados' })).toBeTruthy()
  })

  it('sin permiso para anular no hay ficha ni bandeja', async () => {
    m.cambios.mockResolvedValue([cambio])
    montar()
    await screen.findByRole('link', { name: /Gastos/ })
    expect(screen.queryByRole('link', { name: /Cambios de método/ })).toBeNull()
    expect(document.getElementById('bandeja-cambios-metodo')).toBeNull()
  })
})

describe('Supervisión — notas en línea (sin window.prompt)', () => {
  it('el faltante pide su nota en la fila', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    m.faltantes.mockResolvedValue([faltante])
    m.faltanteResolver.mockResolvedValue(undefined)
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Repuesto' }))
    fireEvent.change(screen.getByLabelText(/Nota \(repuesto\)/), { target: { value: 'Lo repuso hoy' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(m.faltanteResolver).toHaveBeenCalledWith('f1', 'REPUESTO', 'Lo repuso hoy'))
    expect(prompt).not.toHaveBeenCalled()
  })

  it('verificar a mano pide la referencia en la fila y no avanza sin ella', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    m.pagos.mockResolvedValue([pagoQr])
    m.verificarManual.mockResolvedValue(undefined)
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Verificar a mano' }))
    const confirmar = screen.getByRole('button', { name: 'Confirmar verificación' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Referencia del pago'), { target: { value: 'REF-123' } })
    fireEvent.click(confirmar)
    await waitFor(() => expect(m.verificarManual).toHaveBeenCalledWith('p1', 'REF-123', true))
    expect(prompt).not.toHaveBeenCalled()
  })

  it('rechazar un pago no necesita referencia', async () => {
    m.pagos.mockResolvedValue([pagoQr])
    m.verificarManual.mockResolvedValue(undefined)
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar' }))
    await waitFor(() => expect(m.verificarManual).toHaveBeenCalledWith('p1', null, false))
  })
})
