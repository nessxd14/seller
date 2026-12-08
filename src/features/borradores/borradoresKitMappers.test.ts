import { describe, expect, it } from 'vitest'
import type { FilaBorrador } from './borradorFila'
import { toBorradorRecord } from './borradoresKitMappers'

const fila = (cambios: Partial<FilaBorrador> = {}, tipo: FilaBorrador['borrador']['tipo'] = 'VENTA'): FilaBorrador => ({
  id: 'b1',
  borrador: { id: 'b1', tipo, contenido: {}, creadoEn: '2026-12-01T10:00:00Z', actualizadoEn: '2026-12-01T10:00:00Z', expiraEn: '2026-12-02T10:00:00Z' },
  titulo: 'Pedido Ana', cliente: 'Ana', totalCents: 2000, vencido: false, texto: 'Vence en 3 h 0 min',
  lineas: [{ id: 5, nombre: 'Jarro', sku: 'J-1', cantidad: 2, precioAplicado: 10, descuento: 0 }] as unknown as FilaBorrador['lineas'],
  ...cambios,
})

describe('toBorradorRecord', () => {
  it('resume una venta vigente con sus importes en centavos', () => {
    const record = toBorradorRecord(fila())
    expect(record).toMatchObject({ kind: 'sale', amount: 2000, hideAmount: false, actionDisabled: false })
    expect(record.status).toEqual({ label: 'Vigente', tone: 'green', title: 'Vence en 3 h 0 min' })
    expect(record.preview.lines[0]).toMatchObject({ detail: '2 uds. · J-1', amount: 2000 })
    expect(record.preview.facts.map(([label]) => label)).toEqual(['Cliente', 'Guardado', 'Vence'])
  })

  it('un traslado no muestra importes', () => {
    const record = toBorradorRecord(fila({ totalCents: null, cliente: undefined }, 'TRASLADO'))
    expect(record).toMatchObject({ kind: 'transfer', hideAmount: true })
    expect(record.preview.lines[0].amount).toBeUndefined()
    expect(record.preview.facts.map(([label]) => label)).toEqual(['Guardado', 'Vence'])
  })

  it('marca los vencidos y no deja retomar cotizaciones', () => {
    const record = toBorradorRecord(fila({ vencido: true, texto: 'Vencido' }, 'COTIZACION'))
    expect(record.status).toMatchObject({ label: 'Vencido', tone: 'amber' })
    expect(record.preview.facts.at(-1)?.[0]).toBe('Venció')
    expect(record.actionDisabled).toBe(true)
  })
})
