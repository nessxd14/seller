// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import type { TurnoResumen, TurnoSesion } from '../../../application/shared/models'
import { CashPageKit } from '../CashPageKit'

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as typeof ResizeObserver

const m = vi.hoisted(() => ({
  getSession: vi.fn(), getSesionAbierta: vi.fn(), abrir: vi.fn(), cerrar: vi.fn(), registrarMovimiento: vi.fn(), registrarArqueo: vi.fn(),
  pendiente: { value: false }, resumen: vi.fn(),
}))

vi.mock('../../../config/featureFlags', () => ({ featureFlags: { supabase: true, uiKit: true } }))
vi.mock('../useCashRefresh', () => ({ useCashRefresh: (refresh: () => Promise<void>) => { useEffect(() => { void refresh() }, [refresh]) } }))
vi.mock('../usePendientesSupervision', () => ({ usePendientesSupervision: () => undefined }))
vi.mock('../../../context/CashSessionContext', () => ({ useCashSession: () => ({ sessionId: '1', refresh: vi.fn() }) }))
vi.mock('../../../components/useCobroDestino', () => ({ useEsEncargado: () => false }))
vi.mock('../arqueos/useArqueoPendiente', () => ({
  useArqueoPendiente: () => ({
    estado: m.pendiente.value ? 'pendiente' : 'nada', arqueo: m.pendiente.value ? { numero: 2 } : undefined, restanteMs: 60_000, total: 3,
    refrescar: vi.fn(), registrar: m.registrarArqueo,
  }),
}))
vi.mock('../arqueos/ArqueosTurnoVistas', () => ({ ArqueosGerente: () => null, ArqueosDelTurno: () => null }))
vi.mock('../ActividadTurno', () => ({ ActividadTurno: () => null }))
vi.mock('../CajaComprobantes', () => ({ CajaComprobantes: () => null }))
vi.mock('../../../components/CajaAlmacenEnEspera', () => ({ CajaAlmacenEnEspera: () => null }))
vi.mock('../../../infrastructure/services', () => ({
  authSessionProvider: { getSession: m.getSession, subscribe: () => () => {} },
  anulacionService: { puedeAnular: vi.fn().mockResolvedValue(false), listar: vi.fn().mockResolvedValue([]) },
  ventaDirectaService: { listAbiertas: vi.fn().mockResolvedValue([]) },
  turnoService: {
    getSesionAbierta: m.getSesionAbierta, getUltimaSesionCerrada: vi.fn().mockResolvedValue(null), abrir: m.abrir, cerrar: m.cerrar,
    registrarMovimiento: m.registrarMovimiento, resumen: m.resumen, misTickets: vi.fn().mockResolvedValue([]),
    movimientos: vi.fn().mockResolvedValue([]), arqueos: vi.fn().mockResolvedValue({ arqueos: [], ahoraServidor: '2026-12-07T14:00:00Z' }),
  },
}))

const sesion: TurnoSesion = { id: '9', cajaId: 1, cajaNombre: 'Caja Tienda', estado: 'ABIERTA', aperturaBs: 500, cajeroId: 'u1', abiertaPor: 'cajera', abiertaEn: '2026-12-07T12:00:00Z' }
const resumen: TurnoResumen = {
  aperturaBs: 500, ventasPorMetodo: {}, ventasRetailPorMetodo: {}, ventasVtdPorMetodo: {}, cantidadVtdCobradas: 0, vtdPorCobrar: { cantidad: 0, totalBs: 0 },
  cobrosFueraArqueoBs: 0, anticiposPorMetodo: {}, anulacionesPorMetodo: {}, gastosPorEstado: {}, remesasBs: 0, inyeccionesBs: 0, cantidadVentas: 0,
  pagosPendientesVerificacion: 0, pagosRechazados: [], diferenciaRelevoBs: null, esperadoEfectivoBs: null,
}

const pintar = () => render(<CashPageKit notify={vi.fn()} onGoVenta={vi.fn()} onGoVentaDirecta={vi.fn()} />)
const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const contar = (label: RegExp, qty: number) => fireEvent.change(screen.getByLabelText(label), { target: { value: String(qty) } })
const abrirCierre = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar turno' }))
  await screen.findByRole('list', { name: 'Pasos del cierre' })
  await waitFor(() => expect(screen.queryByText('Revisando el turno…')).toBeNull())
}

beforeEach(() => {
  vi.clearAllMocks()
  m.pendiente.value = false
  m.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Cajera', role: 'cajero', active: true }, expiresAt: '2999-01-01' })
  m.getSesionAbierta.mockResolvedValue(sesion)
  m.resumen.mockResolvedValue(resumen)
  m.abrir.mockResolvedValue({ sesionId: '9' })
  m.cerrar.mockResolvedValue({ sesionId: '9', estado: 'CERRADA' })
  m.registrarMovimiento.mockResolvedValue({ movimientoId: '1' })
  m.registrarArqueo.mockResolvedValue({ numero: 2, estado: 'CUMPLIDO' })
})
afterEach(cleanup)

describe('CashPageKit', () => {
  it('abre el turno con el conteo en Bs', async () => {
    m.getSesionAbierta.mockResolvedValue(null)
    pintar()
    fireEvent.click(await screen.findByRole('button', { name: 'Declarar caja' }))
    expect(boton('Abrir mi turno').hasAttribute('disabled')).toBe(true)
    contar(/billetes de Bs 100$/, 5)
    fireEvent.click(boton('Abrir mi turno'))
    await waitFor(() => expect(m.abrir).toHaveBeenCalledWith({ '100': 5 }))
  })

  it('el cajero no ve fondo de apertura ni efectivo esperado', async () => {
    pintar()
    await screen.findByText('Turno abierto')
    expect(screen.queryByText('Fondo de apertura')).toBeNull()
    expect(screen.queryByText('Efectivo esperado')).toBeNull()
  })

  it('registra el arqueo periódico pendiente', async () => {
    m.pendiente.value = true
    pintar()
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar arqueo' }))
    contar(/billetes de Bs 50$/, 2)
    const botones = screen.getAllByRole('button', { name: 'Registrar arqueo' })
    fireEvent.click(botones[botones.length - 1])
    await waitFor(() => expect(m.registrarArqueo).toHaveBeenCalledWith({ '50': 2 }))
  })

  it('cierra en tres pasos: registra la entrega y cierra con lo que queda', async () => {
    pintar()
    await abrirCierre()
    contar(/billetes de Bs 100$/, 5)
    fireEvent.click(boton('Continuar'))
    contar(/Entregar billetes de Bs 100$/, 3)
    fireEvent.change(screen.getByPlaceholderText('Nombre de quien recibe'), { target: { value: 'Rony' } })
    fireEvent.click(boton('Continuar'))
    fireEvent.click(boton('Confirmar cierre'))
    await waitFor(() => expect(m.cerrar).toHaveBeenCalledWith('9', { '100': 2 }, false))
    expect(m.registrarMovimiento).toHaveBeenCalledWith(expect.objectContaining({ subtipo: 'REMESA', montoBs: 300, motivo: 'Entrega de cierre a Rony' }))
  })

  it('si el cierre falla, muestra el error en el diálogo y no repite la entrega al reintentar', async () => {
    m.cerrar.mockRejectedValueOnce(new Error('No se pudo cerrar ahora'))
    pintar()
    await abrirCierre()
    contar(/billetes de Bs 100$/, 1)
    fireEvent.click(boton('Continuar'))
    contar(/Entregar billetes de Bs 100$/, 1)
    fireEvent.change(screen.getByPlaceholderText('Nombre de quien recibe'), { target: { value: 'Rony' } })
    fireEvent.click(boton('Continuar'))
    fireEvent.click(boton('Confirmar cierre'))
    await screen.findByText('No se pudo cerrar ahora')
    fireEvent.click(boton('Confirmar cierre'))
    await waitFor(() => expect(m.cerrar).toHaveBeenCalledTimes(2))
    expect(m.registrarMovimiento).toHaveBeenCalledTimes(1)
  })
})
