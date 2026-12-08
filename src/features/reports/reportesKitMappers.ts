import type {
  CajaReportRow, CotizacionReportRow, ProductoVendidoRow, ReordenRow, ReportSummary, ValuacionRow, VentaRow,
} from '../../application/ports/reportsRepository'
import { formatMoney, money } from '../../domain/common/money'
import { ventaPath } from '../../router/appRoute'
import type { FilasReportes } from './ReportsPage'

const bs = (cents: number) => formatMoney(money(cents))
export const fechaReporte = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('es-BO')

export interface ColumnaReporte { label: string; numeric?: boolean; strong?: boolean }
export interface FilaReporte { key: string; cells: string[]; /** Detalle que abre la primera celda. */ enlace?: { href: string; label: string } }
export interface TablaReporte { columns: ColumnaReporte[]; rows: FilaReporte[] }

const texto = (label: string): ColumnaReporte => ({ label })
const numero = (label: string): ColumnaReporte => ({ label, numeric: true })
const total = (label: string): ColumnaReporte => ({ label, numeric: true, strong: true })

const ventas = (items: VentaRow[]): TablaReporte => ({
  columns: [texto('N°'), texto('Fecha'), texto('Vendedor'), texto('Cliente'), numero('Subtotal'), numero('Descuento'), total('Total'), texto('Métodos')],
  rows: items.map((row) => {
    const folio = row.numero ?? `#${row.ventaId}`
    return {
      key: String(row.ventaId),
      cells: [folio, fechaReporte(row.fecha), row.vendedor, row.cliente ?? '—', bs(row.subtotalCents), bs(row.descuentoTotalCents), bs(row.totalCents), row.metodos],
      enlace: { href: ventaPath(String(row.ventaId)), label: `Ver venta ${row.numero ?? row.ventaId}` },
    }
  }),
})

const productos = (items: ProductoVendidoRow[]): TablaReporte => ({
  columns: [texto('Producto'), texto('SKU'), texto('Marca'), texto('Fecha'), texto('Canal'), numero('Cantidad'), total('Importe')],
  // El mismo producto puede venderse el mismo día por dos canales.
  rows: items.map((row) => ({
    key: `${row.productoId}-${row.fecha}-${row.canal}`,
    cells: [row.producto, row.skuInterno ?? '—', row.marca ?? '—', fechaReporte(row.fecha), row.canal, String(row.cantidadBase), bs(row.importeCents)],
  })),
})

const caja = (items: CajaReportRow[]): TablaReporte => ({
  columns: [texto('Fecha'), texto('Caja'), texto('Estado'), numero('Apertura'), numero('Cierre'), total('Diferencia')],
  rows: items.map((row) => ({
    key: String(row.sesionId),
    cells: [fechaReporte(row.fecha), row.caja, row.estado, bs(row.montoAperturaCents),
      row.montoCierreContadoCents === null ? '—' : bs(row.montoCierreContadoCents), row.diferenciaCents === null ? '—' : bs(row.diferenciaCents)],
  })),
})

const cotizaciones = (items: CotizacionReportRow[]): TablaReporte => ({
  columns: [texto('Fecha'), texto('Cliente'), texto('Canal'), texto('Estado'), total('Total'), texto('Vigencia')],
  rows: items.map((row) => ({
    key: String(row.id),
    cells: [fechaReporte(row.fecha), row.cliente ?? '—', row.canal, `${row.estado}${row.vencida ? ' (vencida)' : ''}`, bs(row.totalCents),
      row.vigenciaHasta ? fechaReporte(row.vigenciaHasta) : '—'],
  })),
})

const reorden = (items: ReordenRow[]): TablaReporte => ({
  columns: [texto('Producto'), texto('SKU'), numero('Stock actual'), numero('Vendido 30d'), numero('Días cobertura'), texto('Reorden')],
  rows: items.map((row) => ({
    key: String(row.productoId),
    cells: [row.productoNombre, row.skuInterno ?? '—', String(row.stockActual), String(row.vendido30d), String(row.diasCobertura ?? '—'), row.necesitaReorden ? 'Sí' : 'No'],
  })),
})

const valuacion = (items: ValuacionRow[]): TablaReporte => ({
  columns: [texto('Producto'), texto('SKU'), numero('Cantidad'), numero('Costo promedio'), total('Valor inventario')],
  rows: items.map((row) => ({
    key: String(row.productoId),
    cells: [row.productoNombre, row.skuInterno ?? '—', String(row.cantidadActual), bs(row.costoPromedioCents), bs(row.valorInventarioCents)],
  })),
})

export function toTablaReporte(filas: FilasReportes): TablaReporte {
  switch (filas.kind) {
    case 'ventas': return ventas(filas.items)
    case 'productos': return productos(filas.items)
    case 'caja': return caja(filas.items)
    case 'cotizaciones': return cotizaciones(filas.items)
    case 'reorden': return reorden(filas.items)
    case 'valuacion': return valuacion(filas.items)
  }
}

export function toValoresResumen(summary: ReportSummary | null) {
  return {
    vendido: summary ? bs(summary.totalVendidoCents) : '—',
    operaciones: summary ? String(summary.operaciones) : '—',
    ticket: summary ? bs(summary.ticketPromedioCents) : '—',
    diferencia: summary ? bs(summary.diferenciaCajaCents) : '—',
  }
}
