import { describe, expect, it } from 'vitest'
import type { AnulacionSolicitud, ArqueoProgramado, TurnoMovimiento, TurnoTicket } from '../../../application/shared/models'
import { denominacionesTotal } from '../../../components/DenominationCount'
import { cashStage, fromDenominaciones, toAuditView, toCharges, toDenominaciones, toRequests } from '../cashKitMappers'

describe('denominaciones', () => {
  it('pasa de centavos (kit) a Bs (base) y vuelve, sin las filas en cero', () => {
    const counts = { 20000: 2, 50: 3, 1000: 0 }
    const dominio = toDenominaciones(counts)
    expect(dominio).toEqual({ '200': 2, '0.5': 3 })
    expect(denominacionesTotal(dominio)).toBe(401.5)
    expect(fromDenominaciones(dominio)).toEqual({ 20000: 2, 50: 3 })
  })
})

describe('cashStage', () => {
  it('turno abierto manda sobre el formulario de apertura', () => {
    expect(cashStage(false, false)).toBe('idle')
    expect(cashStage(false, true)).toBe('opening')
    expect(cashStage(true, true)).toBe('open')
  })
})

const arqueo: ArqueoProgramado = {
  numero: 1, programadoEn: '2026-12-07T14:00:00Z', venceEn: '2026-12-07T14:30:00Z', estado: 'CUMPLIDO',
  contadoBs: 500, esperadoBs: 505, diferenciaBs: -5,
}

describe('toAuditView', () => {
  it('conteo ciego: sin permiso no sale ningún monto aunque venga en el dato', () => {
    const view = toAuditView(arqueo, Date.parse('2026-12-07T15:00:00Z'), false)
    expect(view.status).toBe('Registrado')
    expect(view).not.toHaveProperty('counted')
    expect(view).not.toHaveProperty('expected')
    expect(view).not.toHaveProperty('result')
  })
  it('con permiso muestra contado y esperado en centavos', () => {
    expect(toAuditView(arqueo, 0, true)).toMatchObject({ counted: 50000, expected: 50500 })
  })
})

const mov = (extra: Partial<TurnoMovimiento>): TurnoMovimiento =>
  ({ id: 'm1', tipo: 'VENTA', metodo: 'EFECTIVO', montoBs: 10, detalle: '', creadoEn: '2026-12-07T14:00:00Z', fueraDeArqueo: false, ...extra })

describe('toCharges', () => {
  it('une los pagos de una venta mixta y marca anuladas y en revisión', () => {
    const tickets: TurnoTicket[] = [{ ventaId: '7', numero: 'VTA-7', totalBs: 30, creadoEn: '', metodos: [{ metodo: 'EFECTIVO', montoBs: 10, estadoVerificacion: '' }, { metodo: 'QR', montoBs: 20, estadoVerificacion: '' }] }]
    const cobros = toCharges(
      [mov({ ventaId: '7', documento: 'VTA-7' }), mov({ id: 'm2', ventaId: '7', documento: 'VTA-7', metodo: 'QR' }), mov({ id: 'm3', tipo: 'ANULACION', ventaId: '7' }), mov({ id: 'm4', tipo: 'EGRESO' })],
      tickets,
      [{ ventaId: '7', estado: 'SOLICITADA' } as AnulacionSolicitud],
    )
    expect(cobros).toHaveLength(1)
    expect(cobros[0]).toMatchObject({ kind: 'VTA', method: 'Pago mixto', amount: 3000, voided: true, inReview: true })
  })
  it('distingue VTD, pago de pedido y anticipo', () => {
    const tipos = toCharges([mov({ documento: 'VTD-1' }), mov({ id: 'm2', tipo: 'ANTICIPO', documento: 'PED-1' }), mov({ id: 'm3', tipo: 'ANTICIPO' })], [], []).map((c) => c.kind)
    expect(tipos).toEqual(['VTD', 'Pedido', 'Anticipo'])
  })
})

describe('toRequests', () => {
  it('no presenta una solicitud retirada como rechazada', () => {
    const base = { id: '1', ventaId: '7', numero: 'VTA-7', total: 10, motivo: 'error', solicitadaEn: '2026-12-07T14:00:00Z' }
    expect(toRequests([{ ...base, estado: 'RETIRADA' } as AnulacionSolicitud])).toEqual([])
    expect(toRequests([{ ...base, estado: 'SOLICITADA' } as AnulacionSolicitud])[0]).toMatchObject({ status: 'pending', amount: 1000 })
  })
})
