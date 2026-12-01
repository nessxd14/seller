// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { CambioMetodoSolicitud, TurnoMovimiento, TurnoTicket } from '../../../application/shared/models'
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


describe('Actividad del turno — «Cambiar método de pago…»', () => {
  const venta = mov({ id: '1', ventaId: '7', documento: 'VTA-7', clienteNombre: 'Ana', montoBs: 100 })
  const unPago = [ticket('7', [{ metodo: 'EFECTIVO', montoBs: 100, estadoVerificacion: 'NO_APLICA', ventaPagoId: '11' }])]
  const abierta = (over: Partial<CambioMetodoSolicitud> = {}): CambioMetodoSolicitud => ({ id: '1', ventaId: '7', numero: 'VTA-7', ventaPagoId: '11', sesionCajaId: '1', sesionEstado: 'ABIERTA', metodoAnterior: 'EFECTIVO', metodoNuevo: 'QR', montoBs: 100, motivoTipo: 'OTRO', detalle: 'detalle largo', estado: 'SOLICITADA', solicitadoEn: new Date().toISOString(), ...over })
  const abrirMenu = () => fireEvent.click(screen.getByRole('button', { name: /^Acciones de/ }))
  const entrada = () => screen.getByRole('menuitem', { name: /Cambiar método de pago/ })
  const conCambio = (opts: { tickets?: TurnoTicket[]; sesionEstado?: string; solicitudes?: CambioMetodoSolicitud[]; onCambiar?: (t: unknown) => void; movs?: TurnoMovimiento[] } = {}) => render(<ActividadTurno movimientos={opts.movs ?? [venta]} tickets={opts.tickets ?? unPago} puedeMoverArqueo={false} hints={hints} sesionEstado={opts.sesionEstado ?? 'ABIERTA'} solicitudesCambio={opts.solicitudes ?? []} onCambiarMetodo={opts.onCambiar ?? (() => {})} onVerProductos={() => {}} onReimprimir={() => {}} onVerComprobante={() => {}} onAlternarArqueo={() => {}} />)

  it('habilitada: abre el modal con los datos del cobro', () => {
    const onCambiar = vi.fn()
    conCambio({ onCambiar })
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(entrada())
    expect(onCambiar).toHaveBeenCalledWith(expect.objectContaining({ ventaPagoId: '11', numero: 'VTA-7', cliente: 'Ana', montoBs: 100, metodoActual: 'EFECTIVO' }))
  })

  it('pago mixto: deshabilitada con el texto del gerente y sin efecto al hacer clic', () => {
    const onCambiar = vi.fn()
    conCambio({ onCambiar, tickets: [ticket('7', [{ metodo: 'EFECTIVO', montoBs: 40, estadoVerificacion: 'NO_APLICA', ventaPagoId: '11' }, { metodo: 'QR', montoBs: 60, estadoVerificacion: 'OK', ventaPagoId: '12' }])] })
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBe('true')
    expect(entrada().textContent).toContain('Ticket con pago mixto: pide la corrección al gerente')
    fireEvent.click(entrada())
    expect(onCambiar).not.toHaveBeenCalled()
  })

  it('el saldo a favor no cuenta como segundo pago', () => {
    conCambio({ tickets: [ticket('7', [{ metodo: 'SALDO_FAVOR', montoBs: 20, estadoVerificacion: 'NO_APLICA' }, { metodo: 'EFECTIVO', montoBs: 80, estadoVerificacion: 'NO_APLICA', ventaPagoId: '11' }])] })
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBeNull()
  })

  it('turno cerrado: deshabilitada con «El turno ya cerró»', () => {
    conCambio({ sesionEstado: 'CERRADA' })
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBe('true')
    expect(entrada().textContent).toContain('El turno ya cerró')
  })

  it('el motivo del bloqueo es texto visible bajo la etiqueta (sirve en táctil) y el ítem se ve atenuado', () => {
    conCambio({ sesionEstado: 'CERRADA' })
    abrirMenu()
    expect(entrada().className).toContain('deshabilitado')
    expect(entrada().querySelector('small')!.textContent).toBe('El turno ya cerró')
    expect(within(entrada()).queryByRole('tooltip')).toBeNull()
  })

  it('«Solicitar anulación…» (o «Anular venta…» para Ness/gerente) está en el menú y abre la anulación sin pasar por «Ver productos»', () => {
    const onAnular = vi.fn()
    const { unmount } = render(<ActividadTurno movimientos={[venta]} tickets={unPago} puedeMoverArqueo={false} hints={hints} onAnular={onAnular} onVerProductos={() => {}} onReimprimir={() => {}} onVerComprobante={() => {}} onAlternarArqueo={() => {}} />)
    abrirMenu()
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent)
    expect(items).toContain('Solicitar anulación…')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Solicitar anulación…' }))
    expect(onAnular).toHaveBeenCalledWith({ ventaId: '7', numero: 'VTA-7', totalBs: 100, cobradoBs: 100 })
    unmount()
    render(<ActividadTurno movimientos={[venta]} tickets={unPago} puedeMoverArqueo={false} hints={hints} onAnular={onAnular} puedeAnular onVerProductos={() => {}} onReimprimir={() => {}} onVerComprobante={() => {}} onAlternarArqueo={() => {}} />)
    abrirMenu()
    expect(screen.getByRole('menuitem', { name: 'Anular venta…' })).toBeTruthy()
  })

  it('en revisión sigue disponible', () => {
    conCambio({ sesionEstado: 'EN_REVISION' })
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBeNull()
  })

  it('con una solicitud abierta: deshabilitada y la fila muestra el chip «Cambio de método pendiente»', () => {
    const { container } = conCambio({ solicitudes: [abierta()] })
    expect(container.querySelector('.cambio-pendiente-chip')!.textContent).toBe('Cambio de método pendiente')
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBe('true')
  })

  it('una solicitud ya resuelta no bloquea ni marca la fila', () => {
    const { container } = conCambio({ solicitudes: [abierta({ estado: 'RECHAZADA' })] })
    expect(container.querySelector('.cambio-pendiente-chip')).toBeNull()
    abrirMenu()
    expect(entrada().getAttribute('aria-disabled')).toBeNull()
  })

  it('solo las filas de venta ofrecen el cambio, y sin onCambiarMetodo no hay entrada', () => {
    conCambio({ movs: [mov({ id: '2', tipo: 'ANTICIPO', comprobantePath: 'x/y.png' })] })
    abrirMenu()
    expect(screen.queryByRole('menuitem', { name: /Cambiar método/ })).toBeNull()
    cleanup()
    montar([venta], unPago)
    abrirMenu()
    expect(screen.queryByRole('menuitem', { name: /Cambiar método/ })).toBeNull()
  })
})
