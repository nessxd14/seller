import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { ChevronDown, PackageOpen, RotateCcw } from 'lucide-react'
import { EmptyState, Notice } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { plural } from '../format'
import { ProductCard } from './ProductCard'
import type { CartMode, CatalogProduct, CatalogTab, LineOrigin, PriceChannel, StockFilter } from './types'
import s from './CatalogPanel.module.css'

const CHANNELS: Array<{ value: PriceChannel; label: string }> = [
  { value: 'retail', label: 'Retail' }, { value: 'mayoreo', label: 'Mayoreo' },
  { value: 'institucional', label: 'Institucional' }, { value: 'corporativo', label: 'Corporativo' },
]
const STOCK_FILTERS = [
  { value: '', label: 'Todo el stock' }, { value: 'shop', label: 'En tienda' },
  { value: 'warehouse', label: 'Solo almacén' }, { value: 'none', label: 'Sin existencias' },
]
const HINTS: Array<[string, string]> = [
  ['F2', 'Buscar'], ['Mayús+clic', 'Agregar como VTD'], ['Alt+clic', 'Mover línea'], ['Ctrl+clic', 'Quitar línea'],
  ['F10', 'Ítem personalizado'], ['F7', 'Descuento'], ['F8', 'Suspender'], ['F9', 'Cobrar'],
]

export interface CatalogPanelProps {
  mode: CartMode
  products: CatalogProduct[]
  /** La búsqueda se pinta en la barra superior de Venta. */
  search: string
  onSearch: (value: string) => void
  onScan: () => void
  tab: CatalogTab
  onTab: (tab: CatalogTab) => void
  stockFilter: StockFilter
  onStockFilter: (value: StockFilter) => void
  priceChannel: PriceChannel
  onPriceChannel: (channel: PriceChannel) => void
  /** Aviso bajo los filtros (p. ej. «Precios de consulta. La VTD y su carrito siguen en Retail.»). */
  notice?: string
  onAdd: (productId: string, origin: LineOrigin) => void
  onClearFilters: () => void

  /* Huecos para la integración, todos opcionales. */
  /** Productos que se están mostrando, si `products` no los refleja (grilla agrupada). */
  count?: number
  /** Reemplaza el selector de lista de precios (motivo del traslado). */
  priceControl?: ReactNode
  searchProps?: InputHTMLAttributes<HTMLInputElement> & { 'data-pos-search'?: '' }
  hideFrequent?: boolean
  stockFilterDisabled?: boolean
  filtersExtra?: ReactNode
  /** Reemplaza el contenido de la grilla (grupos, carga, error). */
  body?: ReactNode
}

/** Encabezado de grupo y fila entera dentro de la grilla. */
export function CatalogGroupHeading({ children }: { children: ReactNode }) {
  return <h3 className={s.groupHead}>{children}</h3>
}
export function CatalogRow({ children }: { children: ReactNode }) {
  return <div className={s.wide}>{children}</div>
}

/** Panel izquierdo de Venta: lista de precios, filtros, grilla de tarjetas y atajos. */
export const CatalogPanel = forwardRef<HTMLElement, CatalogPanelProps>(function CatalogPanel(props, ref) {
  const { mode, products, tab, onTab, stockFilter, onStockFilter, priceChannel, onPriceChannel, notice, onAdd, onClearFilters } = props
  const tabs: Array<{ key: CatalogTab; label: string }> = [{ key: 'all', label: 'Todos' }, ...(props.hideFrequent ? [] : [{ key: 'frequent' as const, label: 'Frecuentes' }])]
  return (
    <section ref={ref} className={s.catalog} aria-label="Catálogo">
      <div className={s.toolbar}>
        {props.priceControl ?? (mode === 'transfer' ? null : (
          <div role="group" aria-label="Lista de precios" className={s.segmented}>
            {CHANNELS.map((c) => (
              <button key={c.value} type="button" aria-pressed={c.value === priceChannel} onClick={() => onPriceChannel(c.value)}>{c.label}</button>
            ))}
          </div>
        ))}
        <span className={s.grow} />
        <small className={s.count} role="status">{plural(props.count ?? products.length, 'producto')}</small>
        {props.filtersExtra && <span className={s.selectWrap}>{props.filtersExtra}</span>}
        <label className={s.selectWrap}>
          <span className={s.srOnly}>Filtrar por disponibilidad</span>
          <select className={s.select} value={stockFilter} disabled={props.stockFilterDisabled} onChange={(e) => onStockFilter(e.target.value as StockFilter)}>
            {STOCK_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDown aria-hidden />
        </label>
      </div>
      <div className={s.chips} role="group" aria-label="Vista de catálogo">
        {tabs.map((t) => <button key={t.key} type="button" className={s.chip} aria-pressed={t.key === tab} onClick={() => onTab(t.key)}>{t.label}</button>)}
      </div>
      {notice && <Notice>{notice}</Notice>}
      <div className={s.grid}>
        {props.body !== undefined ? props.body : products.length
          ? products.map((product, i) => <ProductCard key={product.id} product={product} mode={mode} onAdd={onAdd} index={i} />)
          : <EmptyState icon={PackageOpen} title="No encontramos productos" description="Prueba con otro nombre, SKU o disponibilidad."
              action={<Button icon={RotateCcw} onClick={onClearFilters}>Limpiar filtros</Button>} />}
      </div>
      <div className={s.hints} aria-label="Atajos de teclado">
        {HINTS.map(([k, label]) => <span key={k}><kbd>{k}</kbd> {label}</span>)}
      </div>
    </section>
  )
})


