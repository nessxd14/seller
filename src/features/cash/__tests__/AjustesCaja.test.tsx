// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { Ban, Check } from 'lucide-react'
import type { PagoPorVerificar, TurnoResumen, TurnoSesion } from '../../../application/shared/models'
import { ResumenTiles, porcentaje, type PistasResumen } from '../ResumenTiles'
import { BandaEnVivo, Bandeja, EstadoVacioBandeja, PagoVerificarRow, RequiereTuAccion, hhmm, fechaCorta } from '../SupervisionVistas'
import { ArqueosGerente } from '../arqueos/ArqueosTurnoVistas'

vi.mock('../../../infrastructure/services', () => ({ turnoService: { arqueos: vi.fn() } }))
afterEach(cleanup)

const pista = (title: string) => ({ title, text: `Ayuda de ${title}` })
const pistas: PistasResumen = { vta: pista('Mostrador (VTA)'), vtd: pista('Venta directa (VTD)'), anticipos: pista('Pagos y anticipos'), gasto: pista('Gasto'), remesa: pista('Remesa'), inyeccion: pista('Inyección'), fueraArqueo: pista('Fuera del arqueo') }
const resumen = (over: Partial<TurnoResumen> = {}): TurnoResumen => ({
  aperturaBs: 0, ventasPorMetodo: {}, ventasRetailPorMetodo: { EFECTIVO: 150, QR: 30, TRANSFERENCIA: 20 }, ventasVtdPorMetodo: {}, cantidadVtdCobradas: 0, vtdPorCobrar: { cantidad: 0, totalBs: 0 }, cobrosFueraArqueoBs: 0,
  anticiposPorMetodo: {}, anulacionesPorMetodo: {}, gastosPorEstado: {}, remesasBs: 0, inyeccionesBs: 0, cantidadVentas: 0, pagosPendientesVerificacion: 0, pagosRechazados: [], diferenciaRelevoBs: null, esperadoEfectivoBs: null, ...over,
})

describe('fichas del resumen', () => {
  it('la barra tiene dos segmentos proporcionales: efectivo y digital (QR + transferencia)', () => {
    const { container } = render(<ResumenTiles resumen={resumen()} pistas={pistas} />)
    const barra = container.querySelector('.resumen-tile .tile-barra') as HTMLElement
    expect(barra.dataset.efectivo).toBe('75')
    expect(barra.dataset.digital).toBe('25')
    expect((barra.querySelector('.efectivo') as HTMLElement).style.width).toBe('75%')
    expect((barra.querySelector('.digital') as HTMLElement).style.width).toBe('25%')
  })
  it('con total 0 la pista queda gris (sin segmentos)', () => {
    expect(porcentaje(0, 0)).toBe(0)
    const { container } = render(<ResumenTiles resumen={resumen({ ventasRetailPorMetodo: {} })} pistas={pistas} />)
    expect(container.querySelector('.resumen-tile .tile-barra')!.className).toContain('vacia')
  })
  it('la ayuda va en el tooltip del icono y las etiquetas no llevan botón «i»', () => {
    const { container } = render(<ResumenTiles resumen={resumen()} pistas={pistas} />)
    expect(container.querySelectorAll('.resumen-tile-cabecera button')).toHaveLength(0)
    const icono = container.querySelector('.resumen-tile-icono') as HTMLElement
    expect(icono.tabIndex).toBe(0)
    expect(within(icono).getByRole('tooltip').textContent).toBe('Mostrador (VTA): Ayuda de Mostrador (VTA)')
  })
})

describe('«Requiere tu acción»', () => {
  it('con n = 0 no hay badge, la ficha se atenúa y dice «Al día»; con n > 0 conserva el badge', () => {
    const { container } = render(<RequiereTuAccion fichas={[
      { id: 'a', href: '#a', etiqueta: 'Anulaciones', linea: 'Bs 0,00 a devolver', cantidad: 0, tono: 'danger', icono: Ban },
      { id: 'b', href: '#b', etiqueta: 'Gastos', linea: 'Bs 80,00', cantidad: 2, tono: 'warn', icono: Check },
    ]} />)
    const [cero, dos] = Array.from(container.querySelectorAll('a'))
    expect(cero.className).toContain('sin-pendientes')
    expect(cero.querySelector('.ficha-accion-contador')).toBeNull()
    expect(cero.textContent).toContain('Al día')
    expect(cero.textContent).not.toContain('a devolver')
    expect(dos.querySelector('.ficha-accion-contador')!.textContent).toBe('2')
    expect(dos.textContent).toContain('Bs 80,00')
  })
})

describe('bandejas', () => {
  it('el contador va dentro del título y el vacío es una sola línea', () => {
    render(<Bandeja id="bandeja-x" clase="bandeja-x" marca="#EF9F27" titulo="Gastos por aprobar" cantidad={3} tonoChip="warn"><EstadoVacioBandeja texto="Sin gastos por aprobar." /></Bandeja>)
    const h3 = screen.getByRole('heading', { name: /^Gastos por aprobar/ })
    expect(h3.querySelector('.caja-chip')!.textContent).toBe('3')
    expect(h3.querySelector('.panel-header-marca')).toBeTruthy()
    expect(screen.getByText('Sin gastos por aprobar.').className).toContain('bandeja-vacia')
  })
})

describe('Pagos por verificar', () => {
  const pago = (over: Partial<PagoPorVerificar> = {}): PagoPorVerificar => ({ ventaPagoId: '1', ventaId: '5', numero: 'VTA-5', metodo: 'QR', montoBs: 100, creadoEn: new Date().toISOString(), cajero: 'natalia@x.com', ...over })
  const fila = (p: PagoPorVerificar, sugerencia?: Parameters<typeof PagoVerificarRow>[0]['sugerencia']) => render(<PagoVerificarRow pago={p} sugerencia={sugerencia} onVincular={() => {}} onVerificar={async () => true} onRechazar={() => {}} />)

  it('sin candidato siempre muestra el recuadro gris «Sin movimiento en el banco · nada parecido en 48 h»', () => {
    const { container } = fila(pago())
    const caja = container.querySelector('.pago-comparacion') as HTMLElement
    expect(caja.className).toContain('sin-movimiento')
    expect(caja.textContent).toBe('Sin movimiento en el banco · nada parecido en 48 h')
  })

  it('con candidato fuerte el recuadro es verde y trae banco, hora y diferencia', () => {
    const p = pago()
    const { container } = fila(p, { pago: { ventaPagoId: '1', montoBs: 100, creadoEn: p.creadoEn }, fuerza: 'fuerte', candidatos: [{ movimiento: { id: '9', importeBs: 98.5, fechaTransaccion: p.creadoEn }, diferenciaBs: 1.5, diferenciaMinutos: 1 }] })
    const caja = container.querySelector('.pago-comparacion') as HTMLElement
    expect(caja.className).toContain('fuerza-fuerte')
    expect(caja.textContent).toContain('Banco Bs 98,50')
    expect(caja.textContent).toContain('− Bs 1,50')
  })

  it('una fecha ausente o inválida sale «—», nunca «Invalid Date»', () => {
    const { container } = fila(pago({ creadoEn: 'no-es-fecha' }))
    expect(container.textContent).not.toContain('Invalid Date')
    expect(container.querySelector('.pago-verificar-cabecera small')!.textContent).toContain('cobrado —')
    expect(hhmm(undefined)).toBe('—')
    expect(fechaCorta('basura')).toBe('—')
  })

  it('el ícono es el del método real del pago y la línea nombra al cajero', () => {
    const { container } = fila(pago({ metodo: 'TRANSFERENCIA' }))
    expect(container.querySelector('.pago-verificar-cabecera small')!.textContent).toMatch(/^Transferencia · cobrado .* · natalia$/)
    expect(container.querySelector('.metodo-icono svg')!.getAttribute('class')).toContain('arrow-left-right')
  })
})

describe('Turno en vivo', () => {
  const sesion: TurnoSesion = { id: '7', cajaId: 1, cajaNombre: 'Caja Tienda', estado: 'ABIERTA', aperturaBs: 500, abiertaPor: 'natalia@roari.com', abiertaEn: '2026-12-01T08:00:00' }
  it('línea «● En vivo · Turno #n · caja», el cajero en el h2 y «Desde …»', () => {
    const { container } = render(<BandaEnVivo sesion={sesion} resumen={null} arqueos={null} onArqueoSorpresa={() => {}} />)
    expect(container.querySelector('.turno-banda-linea')!.textContent).toBe('● En vivoTurno #7 · Caja Tienda')
    expect(screen.getByRole('heading', { name: 'natalia@roari.com' })).toBeTruthy()
    expect(container.querySelector('.turno-banda-desde')!.textContent).toMatch(/^Desde /)
  })
})

describe('Arqueos del gerente: lista plana', () => {
  const base = Date.parse('2026-12-01T14:00:00Z')
  const arqueos = [
    { numero: 1, programadoEn: new Date(base - 60 * 60_000).toISOString(), venceEn: new Date(base - 30 * 60_000).toISOString(), estado: 'CUMPLIDO' as const, contadoBs: 433, esperadoBs: 440, diferenciaBs: -7 },
    { numero: 2, programadoEn: new Date(base - 5 * 60_000).toISOString(), venceEn: new Date(base + 25 * 60_000).toISOString(), estado: 'PROGRAMADO' as const },
  ]
  it('círculo numerado, hora · estado, resultado a la derecha y la línea tenue de contado/esperado sin tarjetas', () => {
    const { container } = render(<ArqueosGerente arqueos={arqueos} ahoraMs={base} />)
    const filas = container.querySelectorAll('details.arqueo-gerente-linea')
    expect(filas).toHaveLength(2)
    expect(filas[0].querySelector('.arqueo-circulo')!.textContent).toBe('1')
    expect(filas[0].querySelector('.arqueo-circulo')!.className).toContain('res-ambar')
    expect(filas[0].querySelector('.resultado')!.textContent).toBe('Faltó Bs 7,00')
    expect(filas[0].querySelector('.arqueo-linea-dinero')!.textContent).toBe('Contado Bs 433,00 · esperado Bs 440,00')
    expect(filas[1].querySelector('.resultado')!.textContent).toBe('Pendiente')
  })
})
