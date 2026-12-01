// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CambioMetodoSolicitud } from '../../../application/shared/models'
import { MisSolicitudesAnulacion } from '../SolicitudesAnulacion'

const retirar = vi.hoisted(() => vi.fn())
vi.mock('../../../infrastructure/services', () => ({ anulacionService: { retirar: vi.fn() }, cambioMetodoService: { retirar } }))
afterEach(cleanup)

const cambio = (over: Partial<CambioMetodoSolicitud> = {}): CambioMetodoSolicitud => ({
  id: '4', ventaId: '5', numero: 'VTA-5', ventaPagoId: '9', sesionCajaId: '1', sesionEstado: 'ABIERTA', metodoAnterior: 'EFECTIVO', metodoNuevo: 'QR', montoBs: 92.5,
  motivoTipo: 'QR_MARCADO_EFECTIVO', detalle: 'Pagó con QR', estado: 'SOLICITADA', solicitadoEn: '2026-12-01T14:05:00', ...over,
})

describe('Mis solicitudes — cambios de método', () => {
  it('la tarjeta muestra «{ticket} · Efectivo → QR», estado, hora de envío y monto', () => {
    const { container } = render(<MisSolicitudesAnulacion solicitudes={[]} cambios={[cambio()]} notify={() => {}} onChanged={() => {}} />)
    expect(container.querySelector('.solicitud-cambio-metodo')!.textContent).toContain('VTA-5 · Efectivo → QR')
    expect(screen.getByText('Pendiente')).toBeTruthy()
    expect(screen.getByText('Enviada 14:05')).toBeTruthy()
    expect(screen.getByText('Bs 92,50')).toBeTruthy()
  })

  it('aprobada y rechazada dicen quién y por qué', () => {
    render(<MisSolicitudesAnulacion solicitudes={[]} cambios={[cambio({ id: '1', estado: 'APROBADA', resueltoPor: 'rony@x.com', resueltoEn: '2026-12-01T14:10:00' }), cambio({ id: '2', estado: 'RECHAZADA', notaResolucion: 'No hay QR en el banco' })]} notify={() => {}} onChanged={() => {}} />)
    expect(screen.getByText('Aprobada por rony 14:10')).toBeTruthy()
    expect(screen.getByText('Rechazada: No hay QR en el banco')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retirar' })).toBeNull()
  })

  it('«Retirar» solo mientras está pendiente y llama al servicio de cambios', async () => {
    retirar.mockResolvedValue(undefined)
    const onChanged = vi.fn(); const notify = vi.fn()
    render(<MisSolicitudesAnulacion solicitudes={[]} cambios={[cambio()]} notify={notify} onChanged={onChanged} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retirar' }))
    await waitFor(() => expect(retirar).toHaveBeenCalledWith('4'))
    expect(notify).toHaveBeenCalledWith('Solicitud de cambio de método retirada')
    expect(onChanged).toHaveBeenCalled()
  })
})
