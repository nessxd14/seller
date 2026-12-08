import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { BarChart3, ChevronLeft, ChevronRight, Download, ReceiptText, ShoppingBag, WalletCards } from 'lucide-react'
import { reportsService } from '../../infrastructure/services'
import type {
  CajaReportRow, CotizacionReportRow, ProductoVendidoRow, ReordenRow, ReportDateRange, ReportSummary, ValuacionRow, VentaRow,
} from '../../application/ports/reportsRepository'
import { FeatureShell, FeatureState } from '../shared/FeatureShell'
import { SellerTray, SellerTrayOptions } from '../shared/SellerTray'
import { formatMoney, money } from '../../domain/common/money'
import { buildCsv, downloadCsv, type CsvColumn } from '../../domain/common/csv'
import { hoyLocal } from '../../domain/common/fechas'
import { useRoute } from '../../router/useRoute'
import { navigate } from '../../router/history'
import { ventaPath } from '../../router/appRoute'
import { RowLink } from '../../router/RowLink'
import { SaleDetailModal } from './SaleDetailModal'

export type ReportKind = 'ventas' | 'productos' | 'caja' | 'cotizaciones' | 'reorden' | 'valuacion'

export type FilasReportes =
  | { kind: 'ventas'; items: VentaRow[] }
  | { kind: 'productos'; items: ProductoVendidoRow[] }
  | { kind: 'caja'; items: CajaReportRow[] }
  | { kind: 'cotizaciones'; items: CotizacionReportRow[] }
  | { kind: 'reorden'; items: ReordenRow[] }
  | { kind: 'valuacion'; items: ValuacionRow[] }

/** Lo que otra presentación necesita para dibujar los reportes sin repetir su lógica. */
export interface BandejaReportes {
  kind: ReportKind
  setKind: (kind: ReportKind) => void
  titulo: string
  desde: string
  hasta: string
  setDesde: (value: string) => void
  setHasta: (value: string) => void
  tienePeriodo: boolean
  rangoInvalido: boolean
  estado: 'loading' | 'ready' | 'error'
  resumen: ReportSummary | null
  filas: FilasReportes
  total: number
  pagina: number
  paginas: number
  irAPagina: (page: number) => void
  exportar: () => void
  puedeExportar: boolean
}

const REPORT_LABELS: Record<ReportKind, string> = {
  ventas: 'Ventas',
  productos: 'Productos vendidos',
  caja: 'Caja',
  cotizaciones: 'Cotizaciones',
  reorden: 'Analítica de reorden',
  valuacion: 'Valuación de inventario',
}

// Date-ranged reports are backed by view rows filtered/paginated server-side; reorden
// and valuación are point-in-time snapshots (no fecha column on either view, confirmed
// live) so they carry no date range at all.
const DATE_RANGED: ReportKind[] = ['ventas', 'productos', 'caja', 'cotizaciones']

const PAGE_SIZE = 25

// No tocar sin correr src/domain/common/__tests__/fechas.test.ts: construye la fecha en
// hora LOCAL y UTC−4 la empuja hacia adelante dentro del mismo día, así que está bien
// por casualidad, a diferencia de todayIso (ver brief S6). Por eso mismo se deja el
// eslint-disable acá en vez de reescribirla.
// eslint-disable-next-line no-restricted-syntax -- ver comentario arriba: correcta por casualidad, no tocar sin test
const firstOfMonthIso = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10) }
const bs = (cents: number) => formatMoney(money(cents))
const fecha = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('es-BO')

export function ReportsPage({ notify, Bandeja }: { notify: (message: string) => void; Bandeja?: ComponentType<{ bandeja: BandejaReportes }> }) {
  const [kind, setKind] = useState<ReportKind>('ventas')
  const [from, setFrom] = useState(firstOfMonthIso())
  const [to, setTo] = useState(hoyLocal())
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [resultadoResumen, setResultadoResumen] = useState<{ dates: ReportDateRange; summary: ReportSummary } | null>(null)

  const [ventas, setVentas] = useState<{ items: VentaRow[]; total: number }>({ items: [], total: 0 })
  const [productos, setProductos] = useState<{ items: ProductoVendidoRow[]; total: number }>({ items: [], total: 0 })
  const [caja, setCaja] = useState<{ items: CajaReportRow[]; total: number }>({ items: [], total: 0 })
  const [cotizaciones, setCotizaciones] = useState<{ items: CotizacionReportRow[]; total: number }>({ items: [], total: 0 })
  const [reorden, setReorden] = useState<{ items: ReordenRow[]; total: number }>({ items: [], total: 0 })
  const [valuacion, setValuacion] = useState<{ items: ValuacionRow[]; total: number }>({ items: [], total: 0 })

  const dates: ReportDateRange = useMemo(() => ({ from, to }), [from, to])
  const tienePeriodo = DATE_RANGED.includes(kind)
  const rangoInvalido = tienePeriodo && (!from || !to || from > to)
  const summary = resultadoResumen?.dates.from === from && resultadoResumen.dates.to === to ? resultadoResumen.summary : null
  const pageRequest = useMemo(() => ({ page, pageSize: PAGE_SIZE }), [page])

  // Every setState call below happens inside a .then()/.finally() callback, never
  // synchronously during the effect's call stack — required by the
  // react-hooks/set-state-in-effect lint rule (same pattern as
  // CashSessionContext.refresh()).
  useEffect(() => { void Promise.resolve().then(() => setPage(1)) }, [kind, from, to])

  useEffect(() => {
    if (rangoInvalido) return
    let vigente = true
    void Promise.resolve().then(() => { if (vigente) setStatus('loading') })
    const load = kind === 'ventas' ? reportsService.getVentas({ dates, page: pageRequest }).then((result) => { if (vigente) setVentas(result) })
      : kind === 'productos' ? reportsService.getProductosVendidos({ dates, page: pageRequest }).then((result) => { if (vigente) setProductos(result) })
      : kind === 'caja' ? reportsService.getCaja({ dates, page: pageRequest }).then((result) => { if (vigente) setCaja(result) })
      : kind === 'cotizaciones' ? reportsService.getCotizaciones({ dates, page: pageRequest }).then((result) => { if (vigente) setCotizaciones(result) })
      : kind === 'reorden' ? reportsService.getReorden({ page: pageRequest }).then((result) => { if (vigente) setReorden(result) })
      : reportsService.getValuacion({ page: pageRequest }).then((result) => { if (vigente) setValuacion(result) })
    load.then(() => { if (vigente) setStatus('ready') }).catch(() => { if (vigente) setStatus('error') })
    return () => { vigente = false }
  }, [kind, dates, pageRequest, rangoInvalido])

  useEffect(() => {
    if (!tienePeriodo || rangoInvalido) return
    let vigente = true
    void reportsService.getSummary(dates).then((result) => { if (vigente) setResultadoResumen({ dates, summary: result }) })
      .catch(() => { if (vigente) setResultadoResumen(null) })
    return () => { vigente = false }
  }, [dates, tienePeriodo, rangoInvalido])

  // Brief S3 Parte A: /ventas/:id — a diferencia de Pedidos/Cotizaciones no hay un
  // "selected" con los datos ya cargados (el reporte no trae líneas), así que el modal
  // se abre siempre con el id y resuelve su propio detalle (ver SaleDetailModal).
  const route = useRoute()
  // eslint-disable-next-line react-hooks/set-state-in-effect -- resincroniza la pestaña con la URL actual, no un fetch que difiera
  useEffect(() => { if (route.kind === 'venta') setKind('ventas') }, [route])
  const ventaAbierta = route.kind === 'venta' ? route.id : null

  const exportCsv = () => {
    const build = <T,>(rows: T[], columns: Array<CsvColumn<T>>) => downloadCsv(`reporte-${kind}-${from}_${to}.csv`, buildCsv(rows, columns))
    if (kind === 'ventas') build(ventas.items, [
      { header: 'Venta', value: (r) => r.ventaId }, { header: 'Fecha', value: (r) => r.fecha }, { header: 'Vendedor', value: (r) => r.vendedor },
      { header: 'Cliente', value: (r) => r.cliente ?? '' }, { header: 'Subtotal', value: (r) => (r.subtotalCents / 100).toFixed(2) },
      { header: 'Descuento', value: (r) => (r.descuentoTotalCents / 100).toFixed(2) }, { header: 'Total', value: (r) => (r.totalCents / 100).toFixed(2) },
      { header: 'Métodos', value: (r) => r.metodos },
    ])
    else if (kind === 'productos') build(productos.items, [
      { header: 'Producto', value: (r) => r.producto }, { header: 'SKU', value: (r) => r.skuInterno ?? '' }, { header: 'Marca', value: (r) => r.marca ?? '' },
      { header: 'Fecha', value: (r) => r.fecha }, { header: 'Canal', value: (r) => r.canal }, { header: 'Cantidad', value: (r) => r.cantidadBase },
      { header: 'Importe', value: (r) => (r.importeCents / 100).toFixed(2) },
    ])
    else if (kind === 'caja') build(caja.items, [
      { header: 'Sesión', value: (r) => r.sesionId }, { header: 'Caja', value: (r) => r.caja }, { header: 'Fecha', value: (r) => r.fecha },
      { header: 'Abierta por', value: (r) => r.abiertaPor }, { header: 'Cerrada por', value: (r) => r.cerradaPor ?? '' }, { header: 'Estado', value: (r) => r.estado },
      { header: 'Apertura', value: (r) => (r.montoAperturaCents / 100).toFixed(2) }, { header: 'Cierre contado', value: (r) => r.montoCierreContadoCents === null ? '' : (r.montoCierreContadoCents / 100).toFixed(2) },
      { header: 'Diferencia', value: (r) => r.diferenciaCents === null ? '' : (r.diferenciaCents / 100).toFixed(2) },
      { header: 'Ingresos', value: (r) => (r.ingresosCents / 100).toFixed(2) }, { header: 'Egresos', value: (r) => (r.egresosCents / 100).toFixed(2) },
    ])
    else if (kind === 'cotizaciones') build(cotizaciones.items, [
      { header: 'Cotización', value: (r) => r.id }, { header: 'Fecha', value: (r) => r.fecha }, { header: 'Estado', value: (r) => r.estado },
      { header: 'Canal', value: (r) => r.canal }, { header: 'Cliente', value: (r) => r.cliente ?? '' }, { header: 'Asunto', value: (r) => r.asunto ?? '' },
      { header: 'Total', value: (r) => (r.totalCents / 100).toFixed(2) }, { header: 'Vigencia', value: (r) => r.vigenciaHasta ?? '' }, { header: 'Creado por', value: (r) => r.creadoPor },
    ])
    else if (kind === 'reorden') build(reorden.items, [
      { header: 'Producto', value: (r) => r.productoNombre }, { header: 'SKU', value: (r) => r.skuInterno ?? '' }, { header: 'Unidad', value: (r) => r.unidadBase },
      { header: 'Stock actual', value: (r) => r.stockActual }, { header: 'Stock mínimo', value: (r) => r.stockMin ?? '' }, { header: 'Punto de reorden', value: (r) => r.puntoReorden ?? '' },
      { header: 'Vendido 30d', value: (r) => r.vendido30d }, { header: 'Vendido 90d', value: (r) => r.vendido90d }, { header: 'Velocidad diaria', value: (r) => r.velocidadDiaria },
      { header: 'Días de cobertura', value: (r) => r.diasCobertura ?? '' }, { header: 'Necesita reorden', value: (r) => r.necesitaReorden ? 'Sí' : 'No' },
    ])
    else build(valuacion.items, [
      { header: 'Producto', value: (r) => r.productoNombre }, { header: 'SKU', value: (r) => r.skuInterno ?? '' }, { header: 'Unidad', value: (r) => r.unidadBase },
      { header: 'Cantidad actual', value: (r) => r.cantidadActual }, { header: 'Costo promedio', value: (r) => (r.costoPromedioCents / 100).toFixed(2) },
      { header: 'Valor de inventario', value: (r) => (r.valorInventarioCents / 100).toFixed(2) }, { header: 'Precio base', value: (r) => (r.precioBaseCents / 100).toFixed(2) },
    ])
    notify('CSV exportado')
  }

  const currentTotal = kind === 'ventas' ? ventas.total : kind === 'productos' ? productos.total : kind === 'caja' ? caja.total : kind === 'cotizaciones' ? cotizaciones.total : kind === 'reorden' ? reorden.total : valuacion.total
  const totalPages = Math.max(1, Math.ceil(currentTotal / PAGE_SIZE))
  const hasRows = kind === 'ventas' ? ventas.items.length : kind === 'productos' ? productos.items.length : kind === 'caja' ? caja.items.length : kind === 'cotizaciones' ? cotizaciones.items.length : kind === 'reorden' ? reorden.items.length : valuacion.items.length

  const puedeExportar = Boolean(hasRows) && !rangoInvalido && status === 'ready'
  const detalle = ventaAbierta && <SaleDetailModal id={ventaAbierta} onClose={() => navigate('/')} />

  if (Bandeja) {
    const filas: FilasReportes = kind === 'ventas' ? { kind, items: ventas.items }
      : kind === 'productos' ? { kind, items: productos.items }
        : kind === 'caja' ? { kind, items: caja.items }
          : kind === 'cotizaciones' ? { kind, items: cotizaciones.items }
            : kind === 'reorden' ? { kind, items: reorden.items }
              : { kind, items: valuacion.items }
    return <>
      <Bandeja bandeja={{
        kind, setKind, titulo: REPORT_LABELS[kind], desde: from, hasta: to, setDesde: setFrom, setHasta: setTo, tienePeriodo, rangoInvalido,
        estado: status, resumen: summary, filas, total: currentTotal, pagina: page, paginas: totalPages, irAPagina: setPage, exportar: exportCsv, puedeExportar,
      }} />
      {detalle}
    </>
  }

  return <FeatureShell className="reports-workspace" eyebrow="ANALÍTICA" title="Reportes" subtitle="Ventas, productos, caja, cotizaciones e inventario"
    action={<button className="secondary-button" onClick={exportCsv} disabled={!puedeExportar}><Download size={14} /> Exportar CSV</button>}>
    <section className="seller-report-filters" aria-label="Filtros del reporte">
      <SellerTrayOptions label="Tipo de reporte" value={kind}
        options={(Object.keys(REPORT_LABELS) as ReportKind[]).map((key) => [key, REPORT_LABELS[key]])} onChange={setKind} />
      {tienePeriodo && <div className="feature-toolbar reports-toolbar">
        <label className="reports-date-label">Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="reports-date-label">Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>}
    </section>

    {tienePeriodo && !rangoInvalido && <div className="seller-metrics" role="group" aria-label="Resumen del período">
      {([
        ['Total vendido', summary ? bs(summary.totalVendidoCents) : '—', BarChart3],
        ['Operaciones', summary?.operaciones ?? '—', ShoppingBag],
        ['Ticket promedio', summary ? bs(summary.ticketPromedioCents) : '—', ReceiptText],
        ['Diferencia de caja', summary ? bs(summary.diferenciaCajaCents) : '—', WalletCards],
      ] as const).map(([label, value, Icon]) => <div key={label}>
        <span className="seller-tray-icon"><Icon size={17} aria-hidden /></span><span>{label}</span><strong>{value}</strong>
      </div>)}
    </div>}

    {kind === 'reorden' && <div className="reports-banner">Los mínimos de stock (stock_min) aún no están cargados — los indicadores de reorden pueden no ser confiables hasta entonces.</div>}

    <SellerTray title={REPORT_LABELS[kind]} icon={BarChart3} count={status === 'ready' && !rangoInvalido ? currentTotal + ' registros' : undefined}>
    {rangoInvalido ? <p className="line-stock-error seller-tray-error" role="alert">Selecciona una fecha de inicio y una de fin en orden cronológico.</p> : status === 'loading' ? <FeatureState type="skeleton" text="Cargando reporte" /> : status === 'error' ? <FeatureState type="error" text="No se pudo cargar el reporte" /> : !hasRows ? <FeatureState type="empty" text={tienePeriodo ? 'No hay datos para el período seleccionado' : 'No hay registros para este reporte'} /> : <>
      {kind === 'ventas' && <div className="feature-table reports-table reports-table-ventas"><div className="table-head"><span>N°</span><span>Fecha</span><span>Vendedor</span><span>Cliente</span><span>Subtotal</span><span>Descuento</span><span>Total</span><span>Métodos</span></div>
        {/* Brief Caja-1 B1: numero (VTA-2026-NNNNN / VTD-2026-NNNNN) en vez del id crudo
            — fallback "#id" solo para ventas anteriores a la numeración (numero null). */}
        {ventas.items.map((row) => <article key={row.ventaId}><RowLink href={ventaPath(String(row.ventaId))} label={`Ver venta ${row.numero ?? row.ventaId}`} /><span>{row.numero ?? `#${row.ventaId}`}</span><span>{fecha(row.fecha)}</span><span>{row.vendedor}</span><span>{row.cliente ?? '—'}</span><span>{bs(row.subtotalCents)}</span><span>{bs(row.descuentoTotalCents)}</span><span>{bs(row.totalCents)}</span><span>{row.metodos}</span></article>)}
      </div>}
      {kind === 'productos' && <div className="feature-table reports-table reports-table-productos"><div className="table-head"><span>Producto</span><span>SKU</span><span>Marca</span><span>Fecha</span><span>Canal</span><span>Cantidad</span><span>Importe</span></div>
        {productos.items.map((row) => <article key={`${row.productoId}-${row.fecha}`}><span>{row.producto}</span><span>{row.skuInterno ?? '—'}</span><span>{row.marca ?? '—'}</span><span>{fecha(row.fecha)}</span><span>{row.canal}</span><span>{row.cantidadBase}</span><span>{bs(row.importeCents)}</span></article>)}
      </div>}
      {kind === 'caja' && <div className="feature-table reports-table reports-table-caja"><div className="table-head"><span>Fecha</span><span>Caja</span><span>Estado</span><span>Apertura</span><span>Cierre</span><span>Diferencia</span></div>
        {caja.items.map((row) => <article key={row.sesionId}><span>{fecha(row.fecha)}</span><span>{row.caja}</span><span>{row.estado}</span><span>{bs(row.montoAperturaCents)}</span><span>{row.montoCierreContadoCents === null ? '—' : bs(row.montoCierreContadoCents)}</span><span>{row.diferenciaCents === null ? '—' : bs(row.diferenciaCents)}</span></article>)}
      </div>}
      {kind === 'cotizaciones' && <div className="feature-table reports-table reports-table-cotizaciones"><div className="table-head"><span>Fecha</span><span>Cliente</span><span>Canal</span><span>Estado</span><span>Total</span><span>Vigencia</span></div>
        {cotizaciones.items.map((row) => <article key={row.id}><span>{fecha(row.fecha)}</span><span>{row.cliente ?? '—'}</span><span>{row.canal}</span><span>{row.estado}{row.vencida ? ' (vencida)' : ''}</span><span>{bs(row.totalCents)}</span><span>{row.vigenciaHasta ? fecha(row.vigenciaHasta) : '—'}</span></article>)}
      </div>}
      {kind === 'reorden' && <div className="feature-table reports-table reports-table-reorden"><div className="table-head"><span>Producto</span><span>SKU</span><span>Stock actual</span><span>Vendido 30d</span><span>Días cobertura</span><span>Reorden</span></div>
        {reorden.items.map((row) => <article key={row.productoId}><span>{row.productoNombre}</span><span>{row.skuInterno ?? '—'}</span><span>{row.stockActual}</span><span>{row.vendido30d}</span><span>{row.diasCobertura ?? '—'}</span><span className={`status-chip ${row.necesitaReorden ? 'problem' : 'ok'}`}>{row.necesitaReorden ? 'Sí' : 'No'}</span></article>)}
      </div>}
      {kind === 'valuacion' && <div className="feature-table reports-table reports-table-valuacion"><div className="table-head"><span>Producto</span><span>SKU</span><span>Cantidad</span><span>Costo promedio</span><span>Valor inventario</span></div>
        {valuacion.items.map((row) => <article key={row.productoId}><span>{row.productoNombre}</span><span>{row.skuInterno ?? '—'}</span><span>{row.cantidadActual}</span><span>{bs(row.costoPromedioCents)}</span><span>{bs(row.valorInventarioCents)}</span></article>)}
      </div>}
      <div className="pagination-bar"><span>Página {page} de {totalPages}</span><button aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={14} /></button><button aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}><ChevronRight size={14} /></button></div>
    </>}
    </SellerTray>
    {detalle}
  </FeatureShell>
}
