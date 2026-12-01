// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { BancoHint, CambioMetodoSolicitud } from '../../../application/shared/models'
import { CambiosMetodoBandeja, verificadosDe } from '../CambiosMetodoBandeja'

const s = vi.hoisted(() => ({ aprobar: vi.fn(), rechazar: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({ cambioMetodoService: { aprobar: s.aprobar, rechazar: s.rechazar } }))

const cambio = (id: string, hint: BancoHint | undefined, over: Partial<CambioMetodoSolicitud> = {}): CambioMetodoSolicitud => ({
  id, ventaId: `v${id}`, numero: `VTA-${id}`, ventaPagoId: `p${id}`, sesionCajaId: '1', sesionEstado: 'ABIERTA', metodoAnterior: 'EFECTIVO', metodoNuevo: 'QR', montoBs: 100,
  motivoTipo: 'QR_MARCADO_EFECTIVO', detalle: 'El cliente pagó con QR', estado: 'SOLICITADA', solicitadoPor: 'natalia@x.com', solicitadoEn: '2026-12-01T14:05:00', bancoHint: hint, ...over,
})
const verde = (id: string) => cambio(id, { tipo: 'QR_ENCONTRADO', importe: 100, fecha: '2026-12-01T14:06:00' })
const sinQr = (id: string) => cambio(id, { tipo: 'SIN_QR_EN_BANCO' }, { metodoAnterior: 'QR', metodoNuevo: 'EFECTIVO' })
const ambar = (id: string) => cambio(id, { tipo: 'NO_ENCONTRADO' })
const montar = (lista: CambioMetodoSolicitud[], notify = vi.fn(), onResolved = vi.fn()) => ({ notify, onResolved, ...render(<CambiosMetodoBandeja pendientes={lista} notify={notify} onResolved={onResolved} />) })

beforeEach(() => { s.aprobar.mockReset(); s.rechazar.mockReset(); s.aprobar.mockResolvedValue(undefined); s.rechazar.mockResolvedValue(undefined) })
afterEach(cleanup)

describe('bandeja de cambios de método', () => {
  it('encabezado con título, contador y ancla para la ficha', () => {
    const { container } = montar([verde('1'), ambar('2')])
    expect(screen.getByRole('region', { name: /^Cambios de método de pago/ }).id).toBe('bandeja-cambios-metodo')
    expect(container.querySelector('.header-icono-circulo')).toBeTruthy()
    expect(screen.getByText('2', { selector: '.caja-chip' })).toBeTruthy()
  })

  it('cada fila muestra ticket, cambio con title, motivo completo en title, monto y el chip del banco', () => {
    montar([verde('1')])
    const fila = screen.getByRole('article', { name: 'Cambio de método VTA-1' })
    expect(fila.textContent).toContain('natalia')
    expect(within(fila).getByText('Efectivo').tagName).toBe('S')
    expect(fila.querySelector('.cambio-celda-cambio')!.getAttribute('title')).toBe('Efectivo → QR')
    expect(fila.querySelector('.cambio-celda-motivo')!.getAttribute('title')).toBe('Pagó con QR, marqué efectivo: El cliente pagó con QR')
    expect(fila.querySelector('.cambio-celda-monto')!.textContent).toBe('Bs 100,00')
  })

  it.each([
    [verde('1'), 'QR encontrado', 'ok', /Bs 100,00 · .* · al QR de la tienda/],
    [sinQr('1'), 'Sin QR en banco', 'ok', /Confirma el cambio/],
    [ambar('1'), 'No encontrado', 'warn', /Revisar antes de aprobar/],
  ])('chip del banco %#', (c, chip, tono, texto) => {
    const { container } = montar([c])
    const el = screen.getByText(chip)
    expect(el.className).toContain(`tono-${tono}`)
    expect(container.querySelector('.cambio-celda-banco')!.textContent).toMatch(texto)
  })

  it('aprobar es un clic, sin diálogo, con «Aprobando…» y aviso', async () => {
    let liberar: (v?: unknown) => void = () => {}
    s.aprobar.mockReturnValue(new Promise((r) => { liberar = r }))
    const { notify, onResolved } = montar([verde('1')])
    fireEvent.click(screen.getByRole('button', { name: /^Aprobar$/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((screen.getByRole('button', { name: /Aprobando…/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(s.aprobar).toHaveBeenCalledWith('1')
    liberar()
    await waitFor(() => expect(onResolved).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('Cambio de método aprobado — VTA-1')
  })

  it('rechazar abre un modal centrado que exige el motivo; no rechaza en la fila', async () => {
    const { notify, onResolved } = montar([ambar('1')])
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))
    const dialogo = screen.getByRole('dialog')
    expect(dialogo.className).not.toContain('side')
    expect(dialogo.className).toContain('centrada')
    const confirmar = within(dialogo).getByRole('button', { name: 'Confirmar rechazo' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    fireEvent.change(within(dialogo).getByLabelText(/Motivo del rechazo/), { target: { value: 'no' } })
    expect(confirmar.disabled).toBe(true)
    fireEvent.change(within(dialogo).getByLabelText(/Motivo del rechazo/), { target: { value: 'No hay QR en el banco' } })
    fireEvent.click(confirmar)
    await waitFor(() => expect(s.rechazar).toHaveBeenCalledWith('1', 'No hay QR en el banco'))
    await waitFor(() => expect(onResolved).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('Cambio de método de VTA-1 rechazado')
  })
})

describe('«Aprobar los N verificados»', () => {
  it('cuenta solo las filas con chip verde', () => {
    expect(verificadosDe([verde('1'), ambar('2'), sinQr('3'), ambar('4')]).map((c) => c.id)).toEqual(['1', '3'])
  })

  it('sin verificados no hay botón', () => {
    montar([ambar('1')])
    expect(screen.queryByRole('button', { name: /Aprobar los/ })).toBeNull()
  })

  it('confirma primero en un modal con la lista y solo aprueba las verdes', async () => {
    const { notify } = montar([verde('1'), ambar('2'), sinQr('3')])
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar los 2 verificados' }))
    const dialogo = screen.getByRole('dialog')
    expect(dialogo.className).toContain('centrada')
    expect(s.aprobar).not.toHaveBeenCalled()
    const items = within(within(dialogo).getByRole('list', { name: 'Cambios a aprobar' })).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(dialogo.textContent).not.toContain('VTA-2')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Aprobar 2' }))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('2 cambios de método aprobados'))
    expect(s.aprobar.mock.calls.map((c) => c[0])).toEqual(['1', '3'])
  })

  it('se detiene en el primer error y no sigue con los demás', async () => {
    s.aprobar.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('El turno ya cerró.'))
    const { notify } = montar([verde('1'), verde('2'), verde('3')])
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar los 3 verificados' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Aprobar 3' }))
    expect((await screen.findByRole('alert')).textContent).toContain('VTA-2: El turno ya cerró.')
    expect(s.aprobar.mock.calls.map((c) => c[0])).toEqual(['1', '2'])
    expect(notify).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})
