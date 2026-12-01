// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { TurnoMovimiento, TurnoTicket } from '../../../application/shared/models'
import { ActividadTurno } from '../ActividadTurno'
import { METODOS_CAJA, TIPOS_CAJA, tipoCajaDe } from '../ui/iconosCaja'

vi.mock('../../../infrastructure/services', () => ({ pisoRepository: { cajaReclamos: vi.fn().mockResolvedValue([]) } }))
afterEach(cleanup)

const hints = { anulacion: { title: 'Anulación', text: 'ayuda' }, fueraArqueo: { title: 'Fuera', text: 'ayuda' }, gasto: { title: 'Gasto', text: 'Salida de efectivo' } }
const mov = (over: Partial<TurnoMovimiento> = {}): TurnoMovimiento => ({ id: '1', tipo: 'VENTA', metodo: 'EFECTIVO', montoBs: 40, detalle: '', creadoEn: new Date().toISOString(), fueraDeArqueo: false, ...over })
const ticket = (ventaId: string, metodos: TurnoTicket['metodos']): TurnoTicket => ({ ventaId, numero: `VTA-${ventaId}`, totalBs: 90, creadoEn: new Date().toISOString(), metodos })
const montar = (movimientos: TurnoMovimiento[], tickets: TurnoTicket[] = []) => render(<ActividadTurno movimientos={movimientos} tickets={tickets} puedeMoverArqueo={false} hints={hints} onVerProductos={() => {}} onReimprimir={() => {}} onVerComprobante={() => {}} onAlternarArqueo={() => {}} />)

describe('mapa de iconos de Caja', () => {
  it('cada tipo que produce tipoCajaDe y cada método tienen su entrada', () => {
    const casos: Partial<TurnoMovimiento>[] = [
      { tipo: 'VENTA', documento: 'VTA-1' }, { tipo: 'VENTA', documento: 'VTD-1' }, { tipo: 'ANTICIPO' }, { tipo: 'EGRESO', subtipo: 'GASTO' },
      { tipo: 'EGRESO', subtipo: 'REMESA' }, { tipo: 'INGRESO', subtipo: 'INYECCION' }, { tipo: 'ANULACION' }, { tipo: 'SALDO_FAVOR' }, { tipo: 'SALDO_REVERTIDO' },
    ]
    for (const caso of casos) expect(TIPOS_CAJA[tipoCajaDe({ tipo: 'X', ...caso })], JSON.stringify(caso)).toBeTruthy()
    for (const metodo of ['EFECTIVO', 'QR', 'TRANSFERENCIA', 'DEPOSITO', 'SIGEP', 'CHEQUE', 'SALDO_FAVOR']) expect(METODOS_CAJA[metodo], metodo).toBeTruthy()
  })
})

describe('Actividad del turno — iconos', () => {
  it('una venta mixta muestra 2 iconos y el tooltip con el detalle y el estado del QR', () => {
    const { container } = montar([mov({ ventaId: '7', documento: 'VTA-7', montoBs: 92.5 })], [ticket('7', [{ metodo: 'EFECTIVO', montoBs: 40, estadoVerificacion: 'OK' }, { metodo: 'QR', montoBs: 52.5, estadoVerificacion: 'OK' }])])
    expect(container.querySelectorAll('.actividad-row .metodo-icono')).toHaveLength(2)
    const tip = screen.getByRole('tooltip')
    expect(tip.textContent).toBe('Mixto · Efectivo Bs 40,00 · QR Bs 52,50 (verificado)')
    expect(tip.id).toBeTruthy()
    expect(container.querySelector('.actividad-metodo .caja-tooltip')!.getAttribute('aria-describedby')).toBe(tip.id)
  })

  it('con más de 2 métodos muestra los 2 primeros y «+N»', () => {
    const { container } = montar([mov({ ventaId: '8', documento: 'VTA-8' })], [ticket('8', [{ metodo: 'EFECTIVO', montoBs: 10, estadoVerificacion: 'OK' }, { metodo: 'QR', montoBs: 10, estadoVerificacion: 'PENDIENTE' }, { metodo: 'TRANSFERENCIA', montoBs: 10, estadoVerificacion: 'OK' }, { metodo: 'CHEQUE', montoBs: 10, estadoVerificacion: 'OK' }])])
    expect(container.querySelectorAll('.actividad-row .metodo-icono')).toHaveLength(3)
    expect(screen.getByText('+2')).toBeTruthy()
  })

  it('un método simple dice solo su nombre; un QR dice si el banco ya lo verificó', () => {
    montar([mov({ id: 'a', documento: 'VTA-1' }), mov({ id: 'b', documento: 'VTA-2', metodo: 'QR', ventaId: '9' })], [ticket('9', [{ metodo: 'QR', montoBs: 40, estadoVerificacion: 'PENDIENTE' }])])
    const textos = screen.getAllByRole('tooltip').map((t) => t.textContent)
    expect(textos).toContain('Efectivo')
    expect(textos).toContain('QR · esperando al banco')
  })

  it('un clic en el icono de tipo filtra la lista por ese tipo', () => {
    const { container } = montar([mov({ id: '1', documento: 'VTA-1' }), mov({ id: '2', tipo: 'EGRESO', subtipo: 'GASTO', detalle: 'Flete' }), mov({ id: '3', tipo: 'EGRESO', subtipo: 'GASTO', detalle: 'Taxi' })])
    expect(container.querySelectorAll('.actividad-row')).toHaveLength(3)
    fireEvent.click(within(container.querySelectorAll('.actividad-row')[1] as HTMLElement).getByRole('button', { name: 'Filtrar por Gasto' }))
    expect(container.querySelectorAll('.actividad-row')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Gastos 2' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('el icono de tipo lleva la ayuda existente como title', () => {
    montar([mov({ id: '2', tipo: 'EGRESO', subtipo: 'GASTO', detalle: 'Flete' })])
    expect(screen.getByRole('button', { name: 'Filtrar por Gasto' }).getAttribute('title')).toBe('Salida de efectivo')
  })

  it('el buscador filtra por ticket o cliente sobre lo ya cargado', () => {
    const { container } = montar([mov({ id: '1', documento: 'VTA-001', clienteNombre: 'Ana' }), mov({ id: '2', documento: 'VTA-002', clienteNombre: 'Luis' })])
    fireEvent.change(screen.getByLabelText('Buscar ticket o cliente'), { target: { value: 'luis' } })
    expect(container.querySelectorAll('.actividad-row')).toHaveLength(1)
    expect(container.textContent).toContain('VTA-002')
  })

  it('las anulaciones salen con signo menos y las acciones están en el menú «⋯»', () => {
    const { container } = montar([mov({ id: '5', tipo: 'ANULACION', ventaId: '3', documento: 'VTA-3' })])
    expect(container.querySelector('.actividad-importe')!.textContent).toMatch(/^−\s*Bs/)
    expect(screen.queryByRole('menuitem')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Acciones de/ }))
    expect(screen.getByRole('menuitem', { name: 'Ver productos' })).toBeTruthy()
  })
})
