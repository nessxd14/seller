import { describe, expect, it } from 'vitest'
import type { CustomerRecord } from '../../application/shared/models'
import type { SaldoClienteLote } from '../../infrastructure/hermes/client'
import { aplicarCambios, toClienteRecord, toEditorValue } from './clientesKitMappers'

const cliente = (cambios: Partial<CustomerRecord> = {}): CustomerRecord => ({
  id: '7', name: 'Colegio San José', type: 'institutional', document: '123', phone: '', email: '', address: '', usualChannel: 'institucional', paymentTerms: 'Contado', ...cambios,
})
const saldos = (saldoConfirmado: number, saldoProvisional = saldoConfirmado) => ({ mapa: new Map([[7, { saldoConfirmado, saldoProvisional } as SaldoClienteLote]]) })

describe('toClienteRecord', () => {
  it('muestra el saldo confirmado de Hermes en centavos', () => {
    const record = toClienteRecord(cliente(), saldos(12.5), true)
    expect(record).toMatchObject({ balanceDue: 1250, credit: 0, status: { label: 'Pendiente', tone: 'amber' } })
    expect(record.accountMessage).toBeUndefined()
    expect(record.document).toBe('NIT 123')
  })

  it('un saldo negativo es saldo a favor', () => {
    expect(toClienteRecord(cliente(), saldos(-3), true)).toMatchObject({ balanceDue: 0, credit: 300 })
  })

  it('no inventa saldos cuando Hermes no responde o el cliente es minorista', () => {
    expect(toClienteRecord(cliente(), null, true).accountMessage).toBe('Consultando….')
    expect(toClienteRecord(cliente(), { mapa: null }, true).accountMessage).toBe('No disponible.')
    expect(toClienteRecord(cliente(), { mapa: new Map() }, true).accountMessage).toBe('Sin cuenta en Hermes.')
    expect(toClienteRecord(cliente({ type: 'retail' }), null, true).accountMessage).toBe('Seguimiento en Seller.')
  })

  it('en modo mock usa el saldo y el límite del propio cliente', () => {
    const record = toClienteRecord(cliente({ pendingBalanceCents: 500, creditLimitCents: 10000, topeAutorizado: 99.9 }), null, false)
    expect(record.balanceDue).toBe(500)
    expect(record.accountNotes?.[0]).toContain('100,00')
    expect(record.facts?.at(-1)).toEqual(['Tope autorizado', expect.stringContaining('99,90')])
  })
})

describe('formulario', () => {
  it('convierte el tope a centavos y de vuelta, distinguiendo vacío de cero', () => {
    expect(toEditorValue(cliente({ topeAutorizado: 12.34 })).ceilingCents).toBe(1234)
    expect(toEditorValue(cliente()).ceilingCents).toBeUndefined()
    expect(aplicarCambios(cliente(), { ceilingCents: 0 }).topeAutorizado).toBe(0)
    expect(aplicarCambios(cliente({ topeAutorizado: 5 }), { ceilingCents: undefined }).topeAutorizado).toBeUndefined()
  })

  it('cambiar un campo no toca los demás', () => {
    expect(aplicarCambios(cliente({ topeAutorizado: 5 }), { name: 'Otro' })).toEqual(cliente({ topeAutorizado: 5, name: 'Otro' }))
  })
})
