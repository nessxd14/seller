import type { CSSProperties, ReactNode } from 'react'
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { Glyph, Surface, type Tone } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { SearchField } from '../primitives/Inputs'
import { cx } from '../format'
import s from './Tray.module.css'

/**
 * Piezas compartidas por las bandejas del Seller (Suspendidas, Borradores, Cotizaciones,
 * Clientes, Traslados, Pedidos, Venta Directa, Productos, Inventario, Reportes…).
 */

/* ---------------- Diseño en dos columnas ---------------- */
export function TrayLayout({ children, side, variant = 'even' }: { children: ReactNode; side?: ReactNode; variant?: 'even' | 'wide' | 'narrow' }) {
  return (
    <div className={cx(s.layout, variant === 'wide' && s.layoutWide, variant === 'narrow' && s.layoutNarrow)}>
      {children}
      {side && <div className={s.side}>{side}</div>}
    </div>
  )
}

export function MetricsRow({ children, columns = 3 }: { children: ReactNode; columns?: number }) {
  return <div className={s.metrics} style={{ '--cols': columns } as CSSProperties}>{children}</div>
}

/* ---------------- Panel con cabecera, buscador y filtros ---------------- */
export interface TrayPanelProps {
  title: string
  icon?: LucideIcon
  /** «3 borradores», «6 productos»… */
  count?: string
  headExtra?: ReactNode
  search?: { value: string; onChange: (value: string) => void; placeholder: string; /** Enter en el buscador. */ onSubmit?: () => void }
  /** Filtros a la derecha del buscador (Segmented, selects, botones). */
  filters?: ReactNode
  /** El buscador ocupa todo el ancho libre. */
  fillSearch?: boolean
  footer?: ReactNode
  children: ReactNode
  className?: string
}
export function TrayPanel({ title, icon, count, headExtra, search, filters, fillSearch, footer, children, className }: TrayPanelProps) {
  return (
    <Surface className={className} aria-label={title}>
      <header className={s.panelHead}>
        <h2>{icon && <Glyph icon={icon} size="sm" />}{title}</h2>
        {headExtra ?? (count && <small role="status">{count}</small>)}
      </header>
      {(search || filters) && (
        <div className={cx(s.toolbar, fillSearch && s.toolbarFill)}>
          {search && <SearchField compact value={search.value} onChange={(e) => search.onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) search.onSubmit?.() }} placeholder={search.placeholder} aria-label={search.placeholder} />}
          {filters}
        </div>
      )}
      {children}
      {footer && <footer className={s.footer}>{footer}</footer>}
    </Surface>
  )
}

export function RecordList({ children, label }: { children: ReactNode; label: string }) {
  return <ul className={s.rows} aria-label={label}>{children}</ul>
}

/* ---------------- Fila de registro ---------------- */
export interface RecordRowProps {
  icon: LucideIcon
  tone?: Tone
  title: string
  subtitle?: string
  value?: ReactNode
  meta?: ReactNode
  selected?: boolean
  onSelect: () => void
  /** Nombre accesible de la fila, si el texto visible no basta. */
  label?: string
  /** Botones propios de la fila, fuera del botón que la elige. */
  actions?: ReactNode
}
export function RecordRow({ icon, tone, title, subtitle, value, meta, selected, onSelect, label, actions }: RecordRowProps) {
  return (
    <li className={actions ? s.recordActions : undefined}>
      <button type="button" className={s.record} aria-label={label} aria-current={selected ? 'true' : undefined} onClick={onSelect}>
        <Glyph icon={icon} tone={tone} size="sm" />
        <span className={s.recordText}><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
        <span className={s.recordEnd}>{value && <strong className="sx-num">{value}</strong>}{meta}</span>
      </button>
      {actions && <div>{actions}</div>}
    </li>
  )
}

/* ---------------- Tabla de filas ---------------- */
export interface Column { label: ReactNode; align?: 'end'; hideSm?: boolean }
export interface TableListProps<T> {
  /** Valor de grid-template-columns, p. ej. 'minmax(0,1.6fr) 1fr 1fr auto'. */
  template: string
  columns: Column[]
  rows: T[]
  rowKey: (row: T) => string
  /** Celdas de la fila, en el mismo orden que `columns`. */
  cells: (row: T) => ReactNode[]
  selectedKey?: string
  onSelect?: (row: T) => void
  rowLabel?: (row: T) => string
  empty?: ReactNode
  label: string
}
export function TableList<T>({ template, columns, rows, rowKey, cells, selectedKey, onSelect, rowLabel, empty, label }: TableListProps<T>) {
  const style = { '--cols': template } as CSSProperties
  return (
    <div className={s.table} role="table" aria-label={label}>
      <div className={s.thead} style={style} role="row">
        {columns.map((c, i) => <span key={i} role="columnheader" className={cx(c.align === 'end' && s.end, c.hideSm && s.hideSm)}>{c.label}</span>)}
      </div>
      {rows.length === 0 && empty}
      {rows.map((row) => {
        const key = rowKey(row)
        const content = cells(row).map((cell, i) => (
          <span key={i} role="cell" className={cx(columns[i]?.align === 'end' && s.end, columns[i]?.hideSm && s.hideSm)}>{cell}</span>
        ))
        // La fila entera se elige con un botón que la cubre; los botones propios de una celda
        // (adjuntos, comprobante) quedan encima y no anidan un botón dentro de otro.
        return (
          <div key={key} role="row" className={cx(s.trow, onSelect && s.trowSelectable)} style={style} aria-current={key === selectedKey ? 'true' : undefined}>
            {onSelect && <button type="button" className={s.rowHit} aria-label={rowLabel?.(row) ?? `Ver ${key}`} aria-pressed={key === selectedKey} onClick={() => onSelect(row)} />}
            {content}
          </div>
        )
      })}
    </div>
  )
}

/** Celda principal: título + subtítulo. */
export function MainCell({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return <span className={s.cellMain}><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
}
/** Celda numérica a la derecha: monto + nota chica. */
export function EndCell({ value, note }: { value: ReactNode; note?: ReactNode }) {
  return <span className={s.cellEnd}><strong className="sx-num">{value}</strong>{note && <small>{note}</small>}</span>
}
export function StackCell({ children }: { children: ReactNode }) {
  return <span className={s.cellStack}>{children}</span>
}
export function ProductCell({ name, subtitle, imageUrl }: { name: string; subtitle?: string; imageUrl?: string }) {
  return <span className={s.product}>{imageUrl ? <img className={s.thumb} src={imageUrl} alt="" /> : <span className={s.thumb} />}<MainCell title={name} subtitle={subtitle} /></span>
}
export function RowChevron() {
  return <ChevronRight className={s.chev} aria-hidden />
}

/* ---------------- Panel de vista previa ---------------- */
export function PreviewBody({ children }: { children: ReactNode }) {
  return <div className={s.preview}>{children}</div>
}
export function PreviewTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return <div className={s.previewTitle}><h3>{title}</h3>{subtitle && <small>{subtitle}</small>}</div>
}
export function KeyValues({ rows }: { rows: Array<[string, ReactNode]> }) {
  return <dl className={s.kv}>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
export function SectionTitle({ children, note }: { children: ReactNode; note?: string }) {
  return <h4 className={s.sectionTitle}>{children}{note && <small>· {note}</small>}</h4>
}
export interface LineItem { key: string; name: string; detail?: string; amount?: ReactNode; extra?: ReactNode }
export function LineItems({ items, label }: { items: LineItem[]; label: string }) {
  return (
    <ul className={s.lines} aria-label={label}>
      {items.map((l) => <li key={l.key}><span><strong>{l.name}</strong>{l.detail && <small>{l.detail}</small>}</span>{l.extra}{l.amount !== undefined && <strong className="sx-num">{l.amount}</strong>}</li>)}
    </ul>
  )
}
export function PreviewActions({ children, end }: { children: ReactNode; end?: boolean }) {
  return <div className={cx(s.actions, end && s.actionsEnd)}>{children}</div>
}

/* ---------------- Celdas de estado ---------------- */
export interface Tile { label: string; value: ReactNode; progress?: number; tone?: 'blue' | 'green' }
export function StatusTiles({ tiles, columns = 2 }: { tiles: Tile[]; columns?: number }) {
  return (
    <dl className={s.tiles} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))` }}>
      {tiles.map((t) => (
        <div key={t.label} className={s.tile}>
          <dt>{t.label}</dt><dd>{t.value}</dd>
          {t.progress !== undefined && <div className={s.bar} data-tone={t.tone} aria-hidden><span style={{ width: `${Math.round(t.progress * 100)}%` }} /></div>}
        </div>
      ))}
    </dl>
  )
}

/* ---------------- Gráficos simples ---------------- */
export function RankBars({ items, format }: { items: Array<{ label: string; value: number }>; format: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className={s.ranks}>
      {items.map((i) => (
        <div key={i.label} className={s.rank}>
          <div><span>{i.label}</span><strong>{format(i.value)}</strong></div>
          <div className={s.rankBar} aria-hidden><i style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  )
}
export function ColumnBars({ items, format }: { items: Array<{ label: string; value: number }>; format: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  const style = { '--n': items.length } as CSSProperties
  return (
    <figure aria-label="Gráfico de columnas">
      <div className={s.columns} style={style}>
        {items.map((i) => <div key={i.label} className={s.column} title={`${i.label}: ${format(i.value)}`}><i style={{ height: `${(i.value / max) * 100}%` }} /></div>)}
      </div>
      <figcaption className={s.columnLabels} style={style}>{items.map((i) => <span key={i.label}>{i.label}</span>)}</figcaption>
    </figure>
  )
}

/* ---------------- Tabla de datos ---------------- */
export interface DataColumn<T> { label: string; cell: (row: T) => ReactNode; numeric?: boolean; strong?: boolean }
export function DataTable<T>({ columns, rows, rowKey, label }: { columns: DataColumn<T>[]; rows: T[]; rowKey: (row: T) => string; label: string }) {
  return (
    <div className={s.scroll}>
      <table className={s.data} aria-label={label}>
        <thead><tr>{columns.map((c) => <th key={c.label} className={c.numeric ? s.num : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={rowKey(r)}>{columns.map((c) => <td key={c.label} className={cx(c.numeric && s.num, c.strong && s.strong)}>{c.cell(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
export function TextLink({ children, onClick, href, label }: { children: ReactNode; onClick: () => void; /** Enlace real: Ctrl+clic abre otra pestaña. */ href?: string; label?: string }) {
  if (href) {
    return <a className={s.link} href={href} aria-label={label} onClick={(e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      onClick()
    }}>{children}</a>
  }
  return <button type="button" className={s.link} onClick={onClick}>{children}</button>
}
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <div className={s.pager}>
      <span>Página {page} de {pages}</span>
      <div>
        <Button iconOnly size="lg" icon={ChevronLeft} aria-label="Página anterior" disabled={page <= 1} onClick={() => onPage(page - 1)} />
        <Button iconOnly size="lg" icon={ChevronRight} aria-label="Página siguiente" disabled={page >= pages} onClick={() => onPage(page + 1)} />
      </div>
    </div>
  )
}

/* ---------------- KPI con encabezado ---------------- */
export function KpiRow({ children, columns = 4 }: { children: ReactNode; columns?: number }) {
  return <div className={s.kpis} style={{ '--cols': columns } as CSSProperties}>{children}</div>
}
export function Kpi({ icon: Icon, label, value, note, dark }: { icon: LucideIcon; label: string; value: ReactNode; note?: string; dark?: boolean }) {
  return (
    <div className={cx(s.kpi, dark && s.kpiDark)}>
      <div className={s.kpiHead}><span aria-hidden><Icon /></span><span>{label}</span></div>
      <strong className="sx-num">{value}</strong>
      {note && <small>{note}</small>}
    </div>
  )
}
