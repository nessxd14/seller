// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CambioMetodoModal, type TicketCambioMetodo } from '../CambioMetodoModal'

const solicitar = vi.hoisted(() => vi.fn())
vi.mock('../../../infrastructure/services', () => ({ cambioMetodoService: { solicitar } }))

const ticket = (over: Partial<TicketCambioMetodo> = {}): TicketCambioMetodo => ({ ventaPagoId: '11', numero: 'VTA-2026-00005', cliente: 'Ana', creadoEn: '2026-12-01T14:05:00', montoBs: 92.5, metodoActual: 'EFECTIVO', ...over })
const montar = (t = ticket(), extra: { notify?: () => void; onClose?: () => void; onSent?: () => void } = {}) =>
  render(<CambioMetodoModal ticket={t} notify={extra.notify ?? (() => {})} onClose={extra.onClose ?? (() => {})} onSent={extra.onSent ?? (() => {})} />)
const detalle = () => screen.getByLabelText(/Detalle/) as HTMLTextAreaElement
const enviar = () => screen.getByRole('button', { name: /Enviar solicitud|Enviando/ }) as HTMLButtonElement
const pulsado = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

beforeEach(() => { solicitar.mockReset(); solicitar.mockResolvedValue({ solicitudId: '7', ventaId: '5', numero: 'VTA-2026-00005', estado: 'SOLICITADA' }) })
afterEach(cleanup)

describe('CambioMetodoModal', () => {
  it('es un diálogo centrado con título y subtítulo del ticket', () => {
    montar()
    const dialogo = screen.getByRole('dialog')
    expect(dialogo.className).toContain('cambio-metodo-dialog')
    expect(dialogo.className).not.toContain('side')
    expect(dialogo.className).toContain('centrada')
    expect(screen.getByText('Cambiar método de pago')).toBeTruthy()
    expect(screen.getByText(/VTA-2026-00005 · Ana · cobrado hoy 14:05/)).toBeTruthy()
  })

  it('el método por defecto depende de la dirección: efectivo → QR; otro → efectivo', () => {
    montar()
    expect(pulsado('QR')).toBe('true')
    expect(pulsado('Efectivo')).toBe('false')
    cleanup()
    montar(ticket({ metodoActual: 'QR' }))
    expect(pulsado('Efectivo')).toBe('true')
    cleanup()
    montar(ticket({ metodoActual: 'TRANSFERENCIA' }))
    expect(pulsado('Efectivo')).toBe('true')
  })

  it('el método actual está deshabilitado', () => {
    montar()
    expect((screen.getByRole('button', { name: 'Efectivo' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'QR' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('preselecciona el motivo que corresponde y lo sigue al cambiar de dirección, salvo que elija a mano', () => {
    montar()
    expect(pulsado('Pagó con QR, marqué efectivo')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Transferencia' }))
    expect(pulsado('Pagó con QR, marqué efectivo')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'El cliente cambió de idea' }))
    fireEvent.click(screen.getByRole('button', { name: 'QR' }))
    expect(pulsado('El cliente cambió de idea')).toBe('true')
  })

  it('el detalle mínimo de 10 caracteres bloquea el envío y muestra el contador', () => {
    montar()
    expect(enviar().disabled).toBe(true)
    fireEvent.change(detalle(), { target: { value: 'corto' } })
    expect(enviar().disabled).toBe(true)
    expect(screen.getByText(/5\/300 · faltan 5/)).toBeTruthy()
    fireEvent.change(detalle(), { target: { value: 'Pagó con QR hoy' } })
    expect(enviar().disabled).toBe(false)
    expect(detalle().maxLength).toBe(300)
  })

  it('sin motivo posible (efectivo → transferencia) hay que elegir uno', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'Transferencia' }))
    fireEvent.change(detalle(), { target: { value: 'Transfirió desde su banco' } })
    expect(enviar().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Otro' }))
    expect(enviar().disabled).toBe(false)
  })

  it('la nota de efecto sale en las dos direcciones y no muestra el esperado', () => {
    montar()
    expect(screen.getByRole('note').textContent).toContain('tu cajón esperado baja Bs 92,50')
    expect(screen.getByRole('note').textContent).toContain('pasa a QR por verificar')
    fireEvent.click(screen.getByRole('button', { name: 'Transferencia' }))
    expect(screen.getByRole('note').textContent).toContain('pasa a transferencia por verificar')
    cleanup()
    montar(ticket({ metodoActual: 'QR' }))
    expect(screen.getByRole('note').textContent).toContain('tu cajón esperado sube Bs 92,50')
    expect(screen.getByRole('dialog').textContent).not.toMatch(/Efectivo esperado/i)
  })

  it('la tira compara «Declarado» y «Pagó realmente» y se actualiza al elegir', () => {
    montar()
    expect(screen.getByText('DECLARADO')).toBeTruthy()
    expect(screen.getByText('PAGÓ REALMENTE')).toBeTruthy()
    expect(document.querySelector('.cambio-tarjeta.destacada')!.textContent).toContain('QR')
    fireEvent.click(screen.getByRole('button', { name: 'Transferencia' }))
    expect(document.querySelector('.cambio-tarjeta.destacada')!.textContent).toContain('Transferencia')
    expect(document.querySelector('.cambio-tarjeta .tachado')!.textContent).toBe('Efectivo')
  })

  it('envía una sola vez, avisa, cierra y refresca', async () => {
    const notify = vi.fn(); const onClose = vi.fn(); const onSent = vi.fn()
    let liberar: (v: unknown) => void = () => {}
    solicitar.mockReturnValue(new Promise((r) => { liberar = r }))
    montar(ticket(), { notify, onClose, onSent })
    fireEvent.change(detalle(), { target: { value: 'Pagó con QR y marqué efectivo' } })
    fireEvent.click(enviar())
    fireEvent.click(enviar())
    expect(enviar().disabled).toBe(true)
    expect(solicitar).toHaveBeenCalledTimes(1)
    expect(solicitar).toHaveBeenCalledWith({ ventaPagoId: '11', metodoNuevo: 'QR', motivoTipo: 'QR_MARCADO_EFECTIVO', detalle: 'Pagó con QR y marqué efectivo' })
    liberar({ solicitudId: '7', ventaId: '5', numero: 'VTA-2026-00005', estado: 'SOLICITADA' })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(notify).toHaveBeenCalledWith('Solicitud enviada — VTA-2026-00005')
    expect(onSent).toHaveBeenCalled()
  })

  it('si la base rechaza, muestra su mensaje y deja reintentar', async () => {
    solicitar.mockRejectedValue(new Error('El turno ya cerró.'))
    const onClose = vi.fn()
    montar(ticket(), { onClose })
    fireEvent.change(detalle(), { target: { value: 'Pagó con QR y marqué efectivo' } })
    fireEvent.click(enviar())
    expect((await screen.findByRole('alert')).textContent).toBe('El turno ya cerró.')
    expect(onClose).not.toHaveBeenCalled()
    expect(enviar().disabled).toBe(false)
  })
})
