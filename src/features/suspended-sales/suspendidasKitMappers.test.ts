import { describe, expect, it } from 'vitest'
import type { QuoteDraft } from '../../application/shared/models'
import type { FilaSuspendida } from './SuspendedSalesPage'
import { toSuspendidaRecord } from './suspendidasKitMappers'

const cotizacion: FilaSuspendida = { id: 'cotizacion:7', type: 'cotizacion', channel: 'Mayoreo', customer: 'Cliente Uno', totalCents: 90000, date: '2026-12-01T10:00:00Z', quoteId: '7', number: 'COT-7' }
const venta: FilaSuspendida = {
  id: 'retail:1', type: 'retail', channel: 'Retail', customer: 'Mostrador', totalCents: 2000, date: '2026-12-01T10:00:00Z',
  sale: { id: '1', channel: 'retail', customer: 'Mostrador', total: 20, date: '2026-12-01T10:00:00Z', cart: [{ id: 5, nombre: 'Jarro', cantidad: 2, precioAplicado: 10, descuento: 0 }] } as unknown as FilaSuspendida['sale'],
}

describe('toSuspendidaRecord', () => {
  it('una venta local trae sus productos con importe en centavos', () => {
    const record = toSuspendidaRecord(venta)
    expect(record).toMatchObject({ kind: 'sale', amount: 2000, subtitle: 'Venta suspendida · Retail' })
    expect(record.preview.lines).toEqual([{ key: '5', name: 'Jarro', detail: '2 uds.', amount: 2000 }])
    expect(record.preview.totalLabel).toBe('Total de la venta')
    expect(record.preview.linesStatus).toBeUndefined()
  })

  it('una cotización muestra el estado de la consulta y luego sus productos sin importe', () => {
    expect(toSuspendidaRecord(cotizacion).preview.linesStatus).toBe('Consultando productos…')
    expect(toSuspendidaRecord(cotizacion, null).preview.linesStatus).toBe('No se pudo cargar el detalle de la cotización.')

    const quote = { asunto: 'Pedido de aulas', lines: [{ id: 'l1', name: 'Mesa', quantity: 3 }] } as unknown as QuoteDraft
    const record = toSuspendidaRecord(cotizacion, quote)
    expect(record).toMatchObject({ kind: 'quote', subtitle: 'Cotización en borrador · COT-7' })
    expect(record.preview.subtitle).toBe('Pedido de aulas')
    expect(record.preview.lines).toEqual([{ key: 'l1', name: 'Mesa', detail: '3 uds.' }])
    expect(record.preview.facts.map(([label]) => label)).toEqual(['Canal', 'Cotización', 'Guardado'])
  })
})
