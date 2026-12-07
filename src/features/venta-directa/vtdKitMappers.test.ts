import { describe, expect, it } from 'vitest'
import type { VtdCajaAlmacenInfo } from '../../application/shared/cajaAlmacen'
import type { VentaDirectaRecord } from '../../application/shared/models'
import { vtdTotal } from '../../ui/venta-directa/types'
import { estadoCobroVtd, toVtdSale } from './vtdKitMappers'

const venta: VentaDirectaRecord = {
  id: '1', numero: 'VTD-2026-00001', estado: 'ABIERTA', modo: 'POSTCOBRADO', ubicacionId: 1, sesionCajaId: '1',
  subtotalCents: 20000, discountCents: 5000, totalCents: 15000, paidCents: 0, cobroExigible: true, pagoPosterior: false,
  creadoEn: new Date().toISOString(), lines: [{ id: 'l1', productId: '9', name: 'Resma', sku: 'R', cantidadPresentacion: 2, precioUnitarioCents: 10000 }],
}
const info: VtdCajaAlmacenInfo = { ventaId: '1', cajaAlmacen: true, operacionCerrada: false, turnoAbierto: true, entrega: 'SOLICITADO', version: 1, faltante: null, lineas: [] }

describe('vtdKitMappers', () => {
  it('clasifica el cobro igual que la bandeja anterior', () => {
    expect(estadoCobroVtd(venta)).toBe('unpaid')
    expect(estadoCobroVtd({ ...venta, paidCents: 15000, pagoPosterior: true })).toBe('paid')
    expect(estadoCobroVtd({ ...venta, pagoPosterior: true })).toBe('later')
    expect(estadoCobroVtd({ ...venta, cobroExigible: false })).toBe('historical')
    expect(estadoCobroVtd(undefined, true)).toBe('later')
  })

  it('usa el total registrado, no la suma de las líneas', () => {
    expect(vtdTotal(toVtdSale({ id: '1', venta }))).toBe(15000)
  })

  it('sin seguimiento de Almacén no inventa una etapa de entrega', () => {
    expect(toVtdSale({ id: '1', venta }).delivery).toBeNull()
    expect(toVtdSale({ id: '1', venta, info }).delivery?.label).toBe('En verificación')
  })

  it('el faltante solo se anuncia mientras Almacén verifica', () => {
    const faltante = [{ linea_id: 1, cantidad_presentacion_disponible: 1 }] as unknown as VtdCajaAlmacenInfo['faltante']
    const lineas = [{ linea_id: 1, cantidad_presentacion: 2 }] as unknown as VtdCajaAlmacenInfo['lineas']
    expect(toVtdSale({ id: '1', venta, info: { ...info, faltante, lineas } }).shortageText).toBe('Almacén tiene 1 de 2. Ajusta la VTD')
    expect(toVtdSale({ id: '1', venta, info: { ...info, entrega: 'EN_CAJA', faltante, lineas } }).shortageText).toBeUndefined()
  })

  it('una venta de otro turno llega sin líneas, con su total en centavos', () => {
    const sale = toVtdSale({ id: '9', anterior: { ventaId: '9', numero: 'VTD-2026-00009', estado: 'COMPLETADA', totalBs: 80.5, pagoPosterior: true, pagoPosteriorMotivo: 'Paga el viernes', creadoEn: new Date().toISOString(), sesionCreacionId: '0' } })
    expect(sale).toMatchObject({ number: 'VTD-2026-00009', total: 8050, previous: true, lines: [] })
    expect(sale.delivery?.label).toBe('Entregada')
    expect(sale.later?.reason).toBe('Paga el viernes')
  })
})
