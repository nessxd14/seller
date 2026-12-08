import { BarChart3, ReceiptText, ShoppingBag, WalletCards } from 'lucide-react'
import type { ComponentProps } from 'react'
import { navigate } from '../../router/history'
import { EmptyState, Notice } from '../../ui'
import { ReportesView, type ReportTab } from '../../ui/operaciones/ReportesView'
import { TextLink } from '../../ui/shared/Tray'
import { ReportsPage, type BandejaReportes, type ReportKind } from './ReportsPage'
import { fechaReporte, toTablaReporte, toValoresResumen, type FilaReporte } from './reportesKitMappers'

const pestanas: Record<ReportKind, ReportTab> = { ventas: 'sales', productos: 'products', caja: 'cash', cotizaciones: 'quotes', reorden: 'reorder', valuacion: 'valuation' }
const reportes: Record<ReportTab, ReportKind> = { sales: 'ventas', products: 'productos', cash: 'caja', quotes: 'cotizaciones', reorder: 'reorden', valuation: 'valuacion' }

function BandejaKit({ bandeja: b }: { bandeja: BandejaReportes }) {
  const listo = b.estado === 'ready' && !b.rangoInvalido
  const tabla = toTablaReporte(b.filas)
  const resumen = toValoresResumen(b.resumen)
  const vacio = b.rangoInvalido ? 'Selecciona una fecha de inicio y una de fin en orden cronológico.'
    : b.estado === 'loading' ? 'Cargando reporte'
      : b.estado === 'error' ? 'No se pudo cargar el reporte'
        : tabla.rows.length === 0 ? (b.tienePeriodo ? 'No hay datos para el período seleccionado' : 'No hay registros para este reporte')
          : null

  return <ReportesView<FilaReporte>
    tab={pestanas[b.kind]}
    onTab={(tab) => b.setKind(reportes[tab])}
    range={b.tienePeriodo ? {
      from: b.desde, to: b.hasta, onFrom: b.setDesde, onTo: b.setHasta,
      label: b.rangoInvalido ? 'Período incompleto' : `${fechaReporte(b.desde)} – ${fechaReporte(b.hasta)}`,
    } : undefined}
    kpis={b.tienePeriodo && !b.rangoInvalido ? [
      { icon: BarChart3, label: 'Total vendido', value: resumen.vendido },
      { icon: ShoppingBag, label: 'Operaciones', value: resumen.operaciones },
      { icon: ReceiptText, label: 'Ticket promedio', value: resumen.ticket },
      { icon: WalletCards, label: 'Diferencia de caja', value: resumen.diferencia },
    ] : []}
    // Sin gráficos: los reportes llegan paginados y no hay totales agregados que graficar.
    charts={[]}
    notice={b.kind === 'reorden' ? <Notice tone="amber">Los mínimos de stock (stock_min) aún no están cargados — los indicadores de reorden pueden no ser confiables hasta entonces.</Notice> : undefined}
    table={{
      title: b.titulo,
      columns: tabla.columns.map((column, index) => ({
        ...column,
        cell: (row: FilaReporte) => index === 0 && row.enlace
          ? <TextLink href={row.enlace.href} label={row.enlace.label} onClick={() => { if (row.enlace) navigate(row.enlace.href) }}>{row.cells[index]}</TextLink>
          : row.cells[index],
      })),
      rows: listo ? tabla.rows : [],
      rowKey: (row) => row.key,
      total: b.total,
      count: listo ? undefined : '',
      empty: vacio ? <EmptyState icon={BarChart3} title={vacio} /> : undefined,
      page: b.pagina,
      pages: listo ? b.paginas : 1,
      onPage: b.irAPagina,
    }}
    onExport={b.exportar}
    exportDisabled={!b.puedeExportar}
  />
}

/** Reportes con la vista del kit de interfaz; la lógica y el detalle de venta siguen en ReportsPage. */
export function ReportsPageKit(props: Omit<ComponentProps<typeof ReportsPage>, 'Bandeja'>) {
  return <ReportsPage {...props} Bandeja={BandejaKit} />
}
