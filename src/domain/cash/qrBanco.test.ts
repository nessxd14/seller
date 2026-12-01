import { describe, expect, it } from 'vitest'
import type { MovimientoBancoPeriodo, PagoDigital } from '../../application/shared/models'
import { clasificarFilas, comoSeConfirmo, filtrarFilas, insigniaQrBanco, pasosDeComprobacion, rangoDePeriodo, resumirCeldas } from './qrBanco'

const AHORA = new Date('2026-12-01T15:00:00').getTime()
const min = (n: number) => new Date(AHORA - n * 60_000).toISOString()
const pago = (id: string, over: Partial<PagoDigital> = {}): PagoDigital => ({ ventaPagoId: id, ventaId: `v${id}`, numero: `VTA-${id}`, metodo: 'QR', montoBs: 100, creadoEn: min(3), estadoVerificacion: 'PENDIENTE', cajero: 'natalia@x.com', ...over })
const mov = (id: string, over: Partial<MovimientoBancoPeriodo> = {}): MovimientoBancoPeriodo => ({ id, bancoId: `B${id}`, importeBs: 100, fechaTransaccion: min(2), ventaPagoId: null, ...over })

const clasificar = (pagos: PagoDigital[], movimientos: MovimientoBancoPeriodo[] = []) =>
  clasificarFilas({ pagos, movimientos, sinVincular: movimientos.filter((m) => !m.ventaPagoId), ahoraMs: AHORA })
const estados = (filas: ReturnType<typeof clasificar>) => Object.fromEntries(filas.map((f) => [f.clave, f.estado]))

describe('clasificación de filas (reloj fijo)', () => {
  it('verificado automático: nota con la hora del banco', () => {
    const filas = clasificar([pago('1', { estadoVerificacion: 'VERIFICADO', verificadoPor: 'auto:bnb' })], [mov('9', { ventaPagoId: '1', vinculadoPor: 'auto:bnb', fechaTransaccion: '2026-12-01T14:58:00' })])
    expect(filas[0]).toMatchObject({ estado: 'verificado', diferenciaBs: 0 })
    expect(filas[0].nota).toBe('Banco 14:58 · automático')
  })

  it('verificado a mano: sin movimiento del banco', () => {
    const [fila] = clasificar([pago('1', { estadoVerificacion: 'VERIFICADO', verificadoPor: 'rony@x.com' })])
    expect(fila.nota).toBe('Verificado a mano por rony')
    expect(comoSeConfirmo(fila.pago!, undefined)).toEqual({ tipo: 'a_mano', texto: 'A mano por rony' })
  })

  it('vinculado por un gerente: lo dice', () => {
    const m = mov('9', { ventaPagoId: '1', vinculadoPor: 'rony@x.com' })
    expect(comoSeConfirmo(pago('1', { estadoVerificacion: 'VERIFICADO' }), m).texto).toBe('Vinculado por rony')
  })

  it('verificado con diferencia de monto: la nota trae «Diferencia − Bs 1,50»', () => {
    const [fila] = clasificar([pago('1', { estadoVerificacion: 'VERIFICADO', montoBs: 100 })], [mov('9', { ventaPagoId: '1', importeBs: 98.5, vinculadoPor: 'auto:bnb' })])
    expect(fila.diferenciaBs).toBe(-1.5)
    expect(fila.nota).toContain('Diferencia − Bs 1,50')
  })

  it('pendiente de hasta 10 min: esperando; pasado el límite sin banco: sin confirmar', () => {
    const e = estados(clasificar([pago('1', { creadoEn: min(3) }), pago('2', { creadoEn: min(10) }), pago('3', { creadoEn: min(11) })]))
    expect(e).toEqual({ 'p-1': 'esperando', 'p-2': 'esperando', 'p-3': 'sin_confirmar' })
  })

  it('pendiente viejo con un movimiento candidato (misma regla ±2 % de sugerirPagosQr): monto distinto, con el monto del banco', () => {
    const filas = clasificar([pago('1', { creadoEn: min(15), montoBs: 100 })], [mov('9', { importeBs: 101.5, fechaTransaccion: min(14) })])
    const fila = filas.find((f) => f.clave === 'p-1')!
    expect(fila).toMatchObject({ estado: 'monto_distinto', montoBancoBs: 101.5, diferenciaBs: 1.5 })
    expect(fila.nota).toContain('Banco Bs 101,50')
  })

  it('un movimiento a menos del 10 % pero fuera de la tolerancia ±2 % (Bs 48,50 contra Bs 50,00, 3 min después) es «monto distinto»', () => {
    const filas = clasificar([pago('1', { montoBs: 50, creadoEn: min(15) })], [mov('9', { importeBs: 48.5, fechaTransaccion: min(12) })])
    const fila = filas.find((f) => f.clave === 'p-1')!
    expect(fila).toMatchObject({ estado: 'monto_distinto', montoBancoBs: 48.5, diferenciaBs: -1.5 })
    expect(fila.nota).toBe('Banco Bs 48,50 · Diferencia − Bs 1,50')
    expect(fila.candidato?.id).toBe('9')
  })

  it('el mismo caso con el cobro reciente también sale «monto distinto» (no «esperando»)', () => {
    const fila = clasificar([pago('1', { montoBs: 50, creadoEn: min(4) })], [mov('9', { importeBs: 48.5, fechaTransaccion: min(1) })]).find((f) => f.clave === 'p-1')!
    expect(fila.estado).toBe('monto_distinto')
  })

  it('a más del 10 % de diferencia, o a más de 10 min del cobro, no es «monto distinto»', () => {
    expect(clasificar([pago('1', { montoBs: 50, creadoEn: min(15) })], [mov('9', { importeBs: 44, fechaTransaccion: min(14) })]).find((f) => f.clave === 'p-1')!.estado).toBe('sin_confirmar')
    expect(clasificar([pago('1', { montoBs: 50, creadoEn: min(40) })], [mov('9', { importeBs: 48.5, fechaTransaccion: min(2) })]).find((f) => f.clave === 'p-1')!.estado).toBe('sin_confirmar')
  })

  it('un movimiento fuera de la tolerancia no es candidato', () => {
    const e = estados(clasificar([pago('1', { creadoEn: min(15), montoBs: 100 })], [mov('9', { importeBs: 150, fechaTransaccion: min(14) })]))
    expect(e['p-1']).toBe('sin_confirmar')
  })

  it('un movimiento sin ticket es una fila «sin vincular» con su nota', () => {
    const fila = clasificar([], [mov('9')])[0]
    expect(fila).toMatchObject({ tipo: 'movimiento', estado: 'sin_vincular', nota: 'Llegó sin ticket' })
  })

  it('rechazado se muestra como sin confirmar', () => {
    expect(clasificar([pago('1', { estadoVerificacion: 'RECHAZADO' })])[0]).toMatchObject({ estado: 'sin_confirmar', nota: 'Rechazado a mano' })
  })

  it('ordena de lo más reciente a lo más antiguo', () => {
    const filas = clasificar([pago('1', { creadoEn: min(30) }), pago('2', { creadoEn: min(1) })])
    expect(filas.map((f) => f.clave)).toEqual(['p-2', 'p-1'])
  })
})

describe('las cuatro celdas', () => {
  it('cuenta cada fila en su celda y suma los montos', () => {
    const pagos = [
      pago('1', { estadoVerificacion: 'VERIFICADO', montoBs: 50 }), pago('2', { estadoVerificacion: 'VERIFICADO', montoBs: 25 }),
      pago('3', { creadoEn: min(4), montoBs: 40 }), pago('4', { creadoEn: min(9), montoBs: 10 }),
      pago('5', { creadoEn: min(30), montoBs: 70 }),
    ]
    const movs = [mov('9', { importeBs: 33 }), mov('10', { importeBs: 12 })]
    const filas = clasificar(pagos, movs)
    const c = resumirCeldas(filas, movs, AHORA)
    expect(c.verificados).toEqual({ n: 2, bs: 75 })
    expect(c.esperando).toEqual({ n: 2, bs: 50, haceMin: 9 })
    expect(c.sinConfirmar).toEqual({ n: 1, bs: 70 })
    expect(c.sinVincular).toEqual({ n: 2, bs: 45 })
  })

  it('«sin vincular» usa la lista de 48 h, no el filtro de fecha', () => {
    const c = resumirCeldas([], [mov('1'), mov('2'), mov('3')], AHORA)
    expect(c.sinVincular.n).toBe(3)
  })

  it('la insignia suma movimientos sin vincular y cobros QR pendientes', () => {
    expect(insigniaQrBanco(3, 2)).toBe(5)
  })
})

describe('filtros, búsqueda y periodo', () => {
  const filas = clasificar([pago('1', { estadoVerificacion: 'VERIFICADO', referencia: 'REF-77' }), pago('2', { creadoEn: min(3) }), pago('3', { creadoEn: min(30) })], [mov('9')])
  it('filtra por estado y «sin confirmar» incluye monto distinto', () => {
    expect(filtrarFilas(filas, 'verificados', '').map((f) => f.clave)).toEqual(['p-1'])
    expect(filtrarFilas(filas, 'esperando', '').map((f) => f.clave)).toEqual(['p-2'])
    expect(filtrarFilas(filas, 'sin_vincular', '').map((f) => f.clave)).toEqual(['m-9'])
    expect(filtrarFilas(filas, 'todos', '')).toHaveLength(4)
  })
  it('busca por ticket, referencia o monto', () => {
    expect(filtrarFilas(filas, 'todos', 'vta-2').map((f) => f.clave)).toEqual(['p-2'])
    expect(filtrarFilas(filas, 'todos', 'ref-77').map((f) => f.clave)).toEqual(['p-1'])
    expect(filtrarFilas(filas, 'todos', '100,00').length).toBeGreaterThan(0)
  })
  it('rangos Hoy / Ayer / Últimos 7 días', () => {
    const ahora = new Date('2026-12-01T15:00:00')
    expect(rangoDePeriodo('hoy', ahora).desde).toEqual(new Date('2026-12-01T00:00:00'))
    expect(rangoDePeriodo('ayer', ahora)).toEqual({ desde: new Date('2026-11-30T00:00:00'), hasta: new Date('2026-12-01T00:00:00') })
    expect(rangoDePeriodo('7d', ahora).desde).toEqual(new Date('2026-11-25T00:00:00'))
  })
})

describe('pasos de la comprobación', () => {
  it('verificado: los cuatro pasos hechos; pendiente: solo el cobro', () => {
    const verificada = clasificar([pago('1', { estadoVerificacion: 'VERIFICADO' })], [mov('9', { ventaPagoId: '1', vinculadoPor: 'auto:bnb', fechaTransaccion: min(2) })])[0]
    expect(pasosDeComprobacion(verificada).map((p) => p.hecho)).toEqual([true, true, true, true])
    expect(pasosDeComprobacion(verificada)[2].detalle).toContain('Mismo monto')
    const pendiente = clasificar([pago('2')])[0]
    expect(pasosDeComprobacion(pendiente).map((p) => p.hecho)).toEqual([true, false, false, false])
  })
})
