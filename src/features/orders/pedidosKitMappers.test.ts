import { describe, expect, it } from 'vitest'
import type { OrderView } from '../../application/shared/models'
import type { CobroPedido } from '../../domain/orders/cobroPedido'
import { toOrderRecord, type FilaPedidoKit } from './pedidosKitMappers'

const order: OrderView = {
  id: '501', number: 'PED-2026-00501', customerName: 'Cliente Uno', channel: 'institucional',
  status: 'confirmed', createdAt: '2026-08-20T12:00:00Z', lines: [], events: [],
}
const fila = (cambios: Partial<FilaPedidoKit> = {}): FilaPedidoKit => ({
  order, total: 90000, cobro: null, adjuntos: 0, readOnly: false, ...cambios,
})
const parcial: CobroPedido = {
  estado: 'parcial', totalCents: 90000, aplicadoCents: 40000, enRevisionCents: 0, pendienteCents: 50000, porCobrarCents: 50000, partidas: 1,
}

describe('toOrderRecord', () => {
  it('separa la clave interna del número visible y traduce canal y estado', () => {
    const record = toOrderRecord(fila())
    expect(record).toMatchObject({ id: '501', number: 'PED-2026-00501', channel: 'Institucional', status: 'Confirmado', statusTone: 'green', total: 90000 })
    expect(record.version).toBeUndefined()
    expect(record.warning).toBeUndefined()
  })

  it('sin montos de cobro muestra solo el total y no inventa un saldo', () => {
    const record = toOrderRecord(fila())
    expect(record.amounts).toEqual({ label: 'Total del pedido', value: 90000, detail: [] })
    expect(record.payment.label).toBe('Consultando cobro…')
  })

  it('con montos conocidos muestra el saldo confirmado y lo pagado', () => {
    const record = toOrderRecord(fila({ cobro: parcial }))
    expect(record.amounts).toMatchObject({ label: 'Saldo pendiente confirmado', value: 50000 })
    expect(record.amounts?.detail).toContainEqual({ label: 'Pagado', value: 40000 })
  })

  it('pinta el cobro con el semáforo: pagado verde, parcial ámbar, por pagar rojo', () => {
    expect(toOrderRecord(fila()).payment.tone).toBe('neutral')
    expect(toOrderRecord(fila({ cobro: { ...parcial, estado: 'pagado' } })).payment).toEqual({ label: 'Pagado', tone: 'green' })
    expect(toOrderRecord(fila({ cobro: parcial })).payment).toEqual({ label: 'Abono parcial', tone: 'amber' })
    expect(toOrderRecord(fila({ cobro: { ...parcial, estado: 'pendiente' } })).payment).toEqual({ label: 'Pendiente', tone: 'red' })
    expect(toOrderRecord(fila({ cobro: { ...parcial, estado: 'por_verificar' } })).payment.tone).toBe('violet')
    expect(toOrderRecord(fila({ cobro: { ...parcial, estado: 'no_aplica' } })).payment.tone).toBe('neutral')
  })

  it('marca la atención de Almacén sobre los avisos, salvo en un pedido cancelado', () => {
    const resumen = { pedido_id: 501, version: 3, estado_surtido: 'PARCIAL' as const, avisos: ['SUSTITUCION' as never] }
    expect(toOrderRecord(fila({ resumen })).warning).toEqual({ label: '1 aviso' })
    expect(toOrderRecord(fila({ resumen, order: { ...order, needsAttention: true } })).warning?.label).toBe('Por revisar')
    expect(toOrderRecord(fila({ order: { ...order, needsAttention: true, status: 'cancelled' } })).warning).toBeUndefined()
    expect(toOrderRecord(fila({ resumen })).version).toBe(3)
  })

  it('un pedido cancelado deja ver sus adjuntos en la fila pero no adjuntar desde el resumen', () => {
    const record = toOrderRecord(fila({ order: { ...order, status: 'cancelled' } }))
    expect(record.canAttach).toBe(true)
    expect(record.canAttachFromSummary).toBe(false)
    expect(toOrderRecord(fila({ order: { ...order, status: 'cancelled' }, readOnly: true })).canAttachFromSummary).toBe(true)
  })
})
