import { describe, expect, it } from 'vitest'
import { formatMoney, money } from '../../domain/common/money'
import { toTablaReporte, toValoresResumen } from './reportesKitMappers'

const bs = (cents: number) => formatMoney(money(cents))

describe('toTablaReporte', () => {
  const venta = { ventaId: '7', fecha: '2026-07-20', vendedor: 'Natalia', clienteId: null, cliente: null, subtotalCents: 15000, descuentoTotalCents: 500, totalCents: 14500, sesionCajaId: '1', metodos: 'QR', numero: 'VTA-2026-00007' }

  it('ventas: folio con enlace al detalle y montos con formato', () => {
    const [row] = toTablaReporte({ kind: 'ventas', items: [venta] }).rows
    expect(row.cells[0]).toBe('VTA-2026-00007')
    expect(row.cells[3]).toBe('—')
    expect(row.cells.slice(4, 7)).toEqual([bs(15000), bs(500), bs(14500)])
    expect(row.enlace).toEqual({ href: '/ventas/7', label: 'Ver venta VTA-2026-00007' })
  })

  it('ventas sin número muestran el id', () => {
    const [row] = toTablaReporte({ kind: 'ventas', items: [{ ...venta, numero: null }] }).rows
    expect(row.cells[0]).toBe('#7')
    expect(row.enlace?.label).toBe('Ver venta 7')
  })

  it('productos: claves distintas para el mismo día en dos canales', () => {
    const base = { productoId: '1', producto: 'Cuaderno', skuInterno: null, marca: null, fecha: '2026-07-20', cantidadBase: 3, importeCents: 900 }
    const { rows } = toTablaReporte({ kind: 'productos', items: [{ ...base, canal: 'retail' }, { ...base, canal: 'institucional' }] })
    expect(new Set(rows.map((r) => r.key)).size).toBe(2)
  })

  it('caja abierta deja cierre y diferencia en blanco', () => {
    const [row] = toTablaReporte({ kind: 'caja', items: [{ sesionId: '1', caja: 'Caja Tienda', fecha: '2026-07-20', abiertaPor: 'N', cerradaPor: null, estado: 'ABIERTA', montoAperturaCents: 20000, montoCierreContadoCents: null, diferenciaCents: null, ingresosCents: 0, egresosCents: 0 }] }).rows
    expect(row.cells.slice(4)).toEqual(['—', '—'])
  })

  it('cada fila tiene tantas celdas como columnas', () => {
    const tabla = toTablaReporte({ kind: 'valuacion', items: [{ productoId: '1', productoNombre: 'Lápiz', skuInterno: 'L-1', unidadBase: 'unidad', cantidadActual: 4, costoPromedioCents: 100, valorInventarioCents: 400, precioBaseCents: 200 }] })
    expect(tabla.rows[0].cells).toHaveLength(tabla.columns.length)
  })
})

describe('toValoresResumen', () => {
  it('usa guiones mientras no hay resumen', () => {
    expect(toValoresResumen(null)).toEqual({ vendido: '—', operaciones: '—', ticket: '—', diferencia: '—' })
  })

  it('muestra cero operaciones como 0', () => {
    expect(toValoresResumen({ totalVendidoCents: 0, operaciones: 0, ticketPromedioCents: 0, diferenciaCajaCents: -250 }))
      .toEqual({ vendido: bs(0), operaciones: '0', ticket: bs(0), diferencia: bs(-250) })
  })
})
