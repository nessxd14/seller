import type { ReactNode } from 'react'
import { Boxes, Clock3, Download, type LucideIcon } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Surface } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Control, Segmented, TextInput } from '../primitives/Inputs'
import { cx, plural } from '../format'
import { ColumnBars, DataTable, Kpi, KpiRow, Pager, RankBars, type DataColumn } from '../shared/Tray'
import s from './Operaciones.module.css'

export type ReportTab = 'sales' | 'products' | 'cash' | 'quotes' | 'reorder' | 'valuation'
export const REPORT_TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'sales', label: 'Ventas' }, { key: 'products', label: 'Productos vendidos' }, { key: 'cash', label: 'Caja' },
  { key: 'quotes', label: 'Cotizaciones' }, { key: 'reorder', label: 'Analítica de reorden' }, { key: 'valuation', label: 'Valuación de inventario' },
]

export interface ReportChart { title: string; kind: 'columns' | 'ranks'; items: Array<{ label: string; value: number }>; format: (n: number) => string }
export interface ReportKpi { icon: LucideIcon; label: string; value: string; note?: string }
export interface ReportTable<T> { title: string; columns: DataColumn<T>[]; rows: T[]; rowKey: (row: T) => string; total: number; page: number; pages: number; onPage: (p: number) => void
  /** Reemplaza el «N registros» de la cabecera (vacío lo oculta). */
  count?: string
  /** Si se pasa, reemplaza la tabla (cargando, error, sin datos). */
  empty?: ReactNode
}

export interface ReportesViewProps<T> {
  tab: ReportTab
  onTab: (tab: ReportTab) => void
  /** Rango de fechas (ISO). Sin `range`, el reporte es una foto del momento (reorden, valuación). */
  range?: { from: string; to: string; label: string; onFrom: (v: string) => void; onTo: (v: string) => void }
  kpis: ReportKpi[]
  charts: ReportChart[]
  table: ReportTable<T>
  onExport: () => void
  exportDisabled?: boolean
  /** Aviso sobre el reporte visible. */
  notice?: ReactNode
}

/** Reportes: pestañas, rango, KPIs (el primero oscuro), gráficos y tabla paginada. */
export function ReportesView<T>(p: ReportesViewProps<T>) {
  return (
    <>
      <PageHeader title="Reportes" description="Consulta resultados de ventas, caja, cotizaciones e inventario."
        actions={<Button variant="primary" size="lg" icon={Download} onClick={p.onExport} disabled={p.exportDisabled}>Exportar CSV</Button>} />
      <Surface className={s.reportTop}>
        <Segmented label="Tipo de reporte" value={p.tab} onChange={p.onTab} items={REPORT_TABS} />
        {p.range ? (
          <div className={s.reportRange}>
            <div className={s.dates}>
              <Control label="Desde"><TextInput type="date" value={p.range.from} max={p.range.to} onChange={(e) => p.range?.onFrom(e.target.value)} /></Control>
              <Control label="Hasta"><TextInput type="date" value={p.range.to} min={p.range.from} onChange={(e) => p.range?.onTo(e.target.value)} /></Control>
            </div>
            <span className={s.range}><Clock3 aria-hidden />{p.range.label}</span>
          </div>
        ) : <span className={s.range}><Boxes aria-hidden />Existencias al momento de la consulta</span>}
      </Surface>
      {p.kpis.length > 0 && <KpiRow columns={p.kpis.length}>{p.kpis.map((k, i) => <Kpi key={k.label} dark={i === 0} icon={k.icon} label={k.label} value={k.value} note={k.note} />)}</KpiRow>}
      {p.notice}
      {p.charts.length > 0 && (
        <div className={cx(s.charts, p.charts.length === 1 && s.chartsOne, p.charts.every((c) => c.kind === 'ranks') && s.chartsEven)}>
          {p.charts.map((c) => (
            <Surface key={c.title} aria-label={c.title}>
              <header className={s.chartHead}><h2>{c.title}</h2></header>
              {c.kind === 'columns' ? <ColumnBars items={c.items} format={c.format} /> : <RankBars items={c.items} format={c.format} />}
            </Surface>
          ))}
        </div>
      )}
      <Surface aria-label={p.table.title}>
        <header className={s.chartHead} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2>{p.table.title}</h2><small role="status">{p.table.count ?? plural(p.table.total, 'registro')}</small>
        </header>
        {p.table.empty ?? <DataTable label={p.table.title} columns={p.table.columns} rows={p.table.rows} rowKey={p.table.rowKey} />}
        {p.table.pages > 1 ? <Pager page={p.table.page} pages={p.table.pages} onPage={p.table.onPage} /> : <div style={{ height: 12 }} />}
      </Surface>
    </>
  )
}
