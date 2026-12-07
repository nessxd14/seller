import { forwardRef } from 'react'
import { PackageOpen, RotateCcw, ScanBarcode } from 'lucide-react'
import { Surface, EmptyState, Notice } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { PrefixSelect, SearchField, Segmented, SelectField } from '../primitives/Inputs'
import { plural } from '../format'
import { ProductCard } from './ProductCard'
import type { CartMode, CatalogProduct, CatalogTab, LineOrigin, PriceChannel, StockFilter } from './types'
import s from './CatalogPanel.module.css'

const CHANNELS = [
  { value: 'retail', label: 'Retail' }, { value: 'mayoreo', label: 'Mayoreo' },
  { value: 'institucional', label: 'Institucional' }, { value: 'corporativo', label: 'Corporativo' },
]
const STOCK_FILTERS = [
  { value: '', label: 'Todo el stock' }, { value: 'shop', label: 'Disponible en tienda' },
  { value: 'warehouse', label: 'Solo almacén' }, { value: 'none', label: 'Sin stock' },
]

export interface CatalogPanelProps {
  mode: CartMode
  products: CatalogProduct[]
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
}

/** Panel izquierdo de Venta. El input de búsqueda expone su ref para el atajo F2. */
export const CatalogPanel = forwardRef<HTMLInputElement, CatalogPanelProps>(function CatalogPanel(props, searchRef) {
  const { mode, products, search, onSearch, onScan, tab, onTab, stockFilter, onStockFilter, priceChannel, onPriceChannel, notice, onAdd, onClearFilters } = props
  return (
    <Surface className={s.catalog} aria-labelledby="sx-catalog-title">
      <header className={s.toolbar}>
        <div className={s.title}>
          <h2 id="sx-catalog-title">Catálogo</h2>
          <div className={s.meta}>
            <small role="status">{plural(products.length, 'producto')}</small>
            <PrefixSelect prefix="Precios" aria-label="Lista de precios" options={CHANNELS} value={priceChannel}
              className={mode === 'transfer' ? s.hiddenPrices : undefined}
              onChange={(e) => onPriceChannel(e.target.value as PriceChannel)} />
          </div>
        </div>
        <div className={s.searchRow}>
          <SearchField ref={searchRef} kbd="F2" value={search} onChange={(e) => onSearch(e.target.value)}
            placeholder="Buscar producto, SKU o código" aria-label="Buscar producto, SKU o código" />
          <Button icon={ScanBarcode} aria-label="Buscar por código de barras" onClick={onScan}><span className={s.scanLabel}>Código de barras</span></Button>
        </div>
        <div className={s.filters}>
          <Segmented size="sm" label="Vista de catálogo" value={tab} onChange={onTab}
            items={[{ key: 'all', label: 'Todos' }, { key: 'frequent', label: 'Frecuentes' }]} />
          <SelectField autoWidth aria-label="Filtrar por disponibilidad" options={STOCK_FILTERS} value={stockFilter}
            onChange={(e) => onStockFilter(e.target.value as StockFilter)} />
        </div>
        {notice && <Notice>{notice}</Notice>}
      </header>
      <div className={s.grid}>
        {products.length
          ? products.map((product) => <ProductCard key={product.id} product={product} mode={mode} onAdd={onAdd} />)
          : <EmptyState icon={PackageOpen} title="No encontramos productos" description="Prueba con otro nombre, SKU o disponibilidad."
              action={<Button icon={RotateCcw} onClick={onClearFilters}>Limpiar filtros</Button>} />}
      </div>
    </Surface>
  )
})
