// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { AnulacionSolicitud } from '../../../application/shared/models'
import { SolicitudesAnulacionBandeja } from '../SolicitudesAnulacion'

vi.mock('../../../infrastructure/services', () => ({
  authSessionProvider: { subscribe: () => () => {} },
  saleService: { getTicket: vi.fn() },
  anulacionService: { puedeAnular: vi.fn(), listar: vi.fn(), aprobar: vi.fn(), rechazar: vi.fn() },
}))
afterEach(cleanup)

const solicitud = (over: Partial<AnulacionSolicitud> = {}): AnulacionSolicitud => ({
  id: '3', ventaId: '5', numero: 'VTA-2026-00005', total: 40, ventaEstado: 'COMPLETADA', cliente: 'Ana', estado: 'SOLICITADA', motivo: 'Cobro duplicado',
  solicitadaPor: 'caja@x.com', solicitadaEn: new Date().toISOString(), sesionCobroId: '7', sesionCobroAbierta: true, cobrado: 40, ...over,
})
const montar = (pendientes: AnulacionSolicitud[], resueltas: AnulacionSolicitud[] = []) => render(<SolicitudesAnulacionBandeja pendientes={pendientes} resueltas={resueltas} notify={() => {}} onResolved={() => {}} />)

describe('Tarjeta de revisión de anulación', () => {
  it('muestra el total del ticket y «A devolver» en la columna derecha, no en la de texto', () => {
    const { container } = montar([solicitud()])
    const derecha = container.querySelector('.anulacion-card-importes') as HTMLElement
    const izquierda = container.querySelector('.anulacion-card-texto') as HTMLElement
    expect(derecha.textContent).toContain('Total del ticket')
    expect(derecha.textContent).toContain('Bs 40,00')
    expect(derecha.textContent).toContain('A devolver')
    expect(derecha.textContent).toMatch(/−\s*Bs\s*40,00/)
    expect(izquierda.textContent).toContain('VTA-2026-00005 · Ana')
    expect(izquierda.textContent).toContain('Cobro duplicado')
    expect(izquierda.textContent).toContain('cobrado en turno #7 (abierto)')
    expect(izquierda.textContent).not.toContain('Total del ticket')
    expect(container.querySelector('.aprobacion-row-main')).toBeNull()
  })

  it('al aprobar se abre dentro de la misma tarjeta, con aviso azul (turno abierto)', () => {
    const { container } = montar([solicitud()])
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar anulación' }))
    expect(container.querySelector('.anulacion-card.resolviendo')).toBeTruthy()
    expect(screen.getByRole('note').className).toContain('azul')
  })

  it('si el turno del cobro ya cerró, el aviso es ámbar', () => {
    const { container } = montar([solicitud({ sesionCobroAbierta: false })])
    fireEvent.click(within(container).getByRole('button', { name: 'Aprobar anulación' }))
    expect(within(container).getByRole('note').className).toContain('ambar')
  })

  it('las resueltas recientes van en una tabla de 5 columnas', () => {
    const { container } = montar([], [solicitud({ id: '4', estado: 'APROBADA', resueltaPor: 'ness@x.com', resueltaEn: new Date().toISOString() })])
    expect(container.querySelectorAll('thead th')).toHaveLength(5)
    expect(container.querySelectorAll('tbody tr td')).toHaveLength(5)
    expect(container.querySelector('tbody')!.textContent).toContain('ness')
  })

  it('la bandeja lleva su marca roja y el contador de pendientes', () => {
    const { container } = montar([solicitud()])
    expect(container.querySelector('.bandeja-anulaciones')).toBeTruthy()
    expect(container.querySelector('.panel-header-marca')!.getAttribute('style')).toContain('--cash-danger')
    expect(screen.getByLabelText('1 pendientes')).toBeTruthy()
  })
})
