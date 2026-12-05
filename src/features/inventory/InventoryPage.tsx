import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Product } from '../../types'
import { featureFlags } from '../../config/featureFlags'
import { productRepository, getStockByProduct, getStockByProductsBatch } from '../../infrastructure/services'
import type { StockByLocation } from '../../infrastructure/supabase/ProductRepository.supabase'
import { FeatureShell, FeatureState, statusChipClass } from '../shared/FeatureShell'
import { Modal } from '../../components/Modal'
import { aggregateStockBySucursal } from './stockAggregation'

const PAGE_SIZE = 50
// No stock_min/punto_reorden column is exposed on Product yet — using a fixed low-stock
// heuristic (total < 10) as a pragmatic threshold until a real reorder point exists.
const LOW_STOCK_THRESHOLD = 10

type RowStock = { tienda: number; almacen: number; total: number; hasSucursalSplit: boolean }

// Item 4: on-demand stock, per visible page only (never bulk-queries stock_actual, per Brief
// A's constraint) — for a real Supabase-backed 1000+ row catalog this means Tienda/Almacén/
// Total columns are only populated for the 50 rows currently on screen, refetched on page
// change. Mock mode skips the fetch entirely: Product already carries stockTienda/stockAlmacen.
export function InventoryPage({ notify }: { notify: (message: string) => void }) {
  const [products, setProducts] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [rowStock, setRowStock] = useState<Record<number, RowStock>>({})
  const [stockFilter, setStockFilter] = useState<'all' | 'no-stock' | 'low-stock'>('all')
  const [errorStockPagina, setErrorStockPagina] = useState(false)
  const [revisionStock, setRevisionStock] = useState(0)
  const solicitudLista = useRef(0)
  const solicitudDetalle = useRef(0)
  const [selected, setSelected] = useState<Product | null>(null)
  const [detailStock, setDetailStock] = useState<{ onHand: StockByLocation[]; saldoDisponible: number } | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const runSearch = (value: string, pageNumber: number) => {
    const solicitud = ++solicitudLista.current
    setStatus('loading')
    return productRepository.search({ query: value, active: true, page: { page: pageNumber, pageSize: PAGE_SIZE } }).then((result) => {
      if (solicitud !== solicitudLista.current) return
      setRowStock({})
      setErrorStockPagina(false)
      setProducts(result.items)
      setTotal(result.total)
      setStatus('ready')
    }).catch(() => { if (solicitud === solicitudLista.current) setStatus('error') })
  }

  useEffect(() => {
    let cancelled = false
    const handle = setTimeout(() => { if (!cancelled) { setPage(1); void runSearch(query, 1) } }, 300)
    return () => { cancelled = true; clearTimeout(handle); solicitudLista.current += 1 }
  }, [query])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const goToPage = (next: number) => { const clamped = Math.min(totalPages, Math.max(1, next)); setPage(clamped); void runSearch(query, clamped) }

  // Fetch (or read locally, in mock mode) the current page's per-row stock breakdown.
  useEffect(() => {
    if (!products.length) return
    if (!featureFlags.supabase) {
      const next: Record<number, RowStock> = {}
      products.forEach((product) => { next[product.id] = { tienda: product.stockTienda, almacen: product.stockAlmacen, total: product.stockTienda + product.stockAlmacen, hasSucursalSplit: true } })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mock mode reads stock straight off the already-loaded Product fields, no async fetch to defer to a callback
      setRowStock(next)
      return
    }
    let cancelled = false
    void getStockByProductsBatch(products.map(({ id }) => id)).then((stock) => {
      if (cancelled) return
      const entries = Array.from(stock, ([id, ubicaciones]) => [id, aggregateStockBySucursal(ubicaciones)] as const)
      setRowStock(Object.fromEntries(entries))
    }).catch(() => { if (!cancelled) setErrorStockPagina(true) })
    return () => { cancelled = true }
  }, [products, revisionStock])

  const rows = useMemo(() => products.map((product) => {
    const stock = rowStock[product.id]
    const state = stock ? stock.total <= 0 ? 'no-stock' : stock.total < LOW_STOCK_THRESHOLD ? 'low-stock' : 'ok' : null
    return { product, stock, state }
  }).filter((row) => stockFilter === 'all' || row.state === stockFilter), [products, rowStock, stockFilter])
  const consultandoStock = products.length > 0 && !Object.keys(rowStock).length && !errorStockPagina

  const openProduct = (product: Product) => {
    const solicitud = ++solicitudDetalle.current
    setSelected(product)
    setDetailStock(null)
    setDetailLoading(true)
    void getStockByProduct(product.id)
      .then((result) => { if (solicitud === solicitudDetalle.current) setDetailStock(result) })
      .catch(() => { if (solicitud === solicitudDetalle.current) notify('No se pudo cargar el stock') })
      .finally(() => { if (solicitud === solicitudDetalle.current) setDetailLoading(false) })
  }
  const detailSummary = useMemo(() => detailStock ? aggregateStockBySucursal(detailStock.onHand) : null, [detailStock])
  const stateLabel: Record<string, string> = { 'no-stock': 'Sin stock', 'low-stock': 'Stock bajo', ok: 'OK' }

  return <FeatureShell className="inventory-workspace" eyebrow="OPERACIONES" title="Inventario" subtitle="Disponibilidad por producto y ubicación">
    <div className="feature-toolbar"><label><Search /><input aria-label="Buscar inventario por nombre o SKU" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); void runSearch(query, 1) } }} placeholder="Buscar producto por nombre o SKU... (Enter para buscar de inmediato)" /></label></div>
    <div className="filter-toggle-row" role="group" aria-label="Stock en esta página">
      {(['all', 'no-stock', 'low-stock'] as const).map((tipo) => <button type="button" key={tipo}
        aria-pressed={stockFilter === tipo} className={`filter-toggle ${stockFilter === tipo ? 'active' : ''}`}
        onClick={() => setStockFilter(tipo)}
      >{tipo === 'all' ? 'Todos' : stateLabel[tipo]}</button>)}
    </div>
    {errorStockPagina && <p className="line-stock-error" role="alert">
      No se pudo consultar el stock de esta página. <button type="button" className="secondary-button" onClick={() => {
        setErrorStockPagina(false); setRevisionStock((value) => value + 1)
      }}>Reintentar</button>
    </p>}
    {status === 'loading' ? <FeatureState type="skeleton" text="Cargando productos" /> : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar" /> : stockFilter !== 'all' && consultandoStock ? <FeatureState type="loading" text="Consultando stock" /> : !rows.length
      ? <FeatureState type={products.length ? 'no-results' : 'empty'} text={errorStockPagina ? 'Stock sin verificar' : 'No hay productos para esta vista'} /> : <div className="feature-table inventory-table sticky-head">
      <div className="table-head"><span>Producto</span><span>Tienda</span><span>Almacén</span><span>Total</span><span>Estado</span></div>
      {rows.map(({ product, stock, state }) => <article key={product.id} className="clickable-row" onClick={() => openProduct(product)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') openProduct(product) }}>
        <div><strong>{product.nombre}</strong><small>{product.sku}</small></div>
        <span>{stock?.hasSucursalSplit ? stock.tienda : '—'}</span>
        <span>{stock?.hasSucursalSplit ? stock.almacen : '—'}</span>
        <span>{stock ? stock.total : '…'}</span>
        {state ? <span className={`status-chip ${statusChipClass(state)}`}>{state === 'low-stock' && <AlertTriangle size={10} />} {stateLabel[state]}</span>
          : <span>{errorStockPagina ? 'Sin verificar' : 'Consultando…'}</span>}
      </article>)}
    </div>}
    {status === 'ready' && total > 0 && <div className="pagination-bar inventory-pagination">
      <span>Página {page} de {totalPages} · {total} productos</span>
      <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={14} /></button>
      <button type="button" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => goToPage(page + 1)}><ChevronRight size={14} /></button>
    </div>}
    {selected && <Modal title={selected.nombre} subtitle={`SKU ${selected.sku}`} onClose={() => { solicitudDetalle.current += 1; setSelected(null) }} side><div className="modal-body">
      {detailLoading ? <FeatureState type="loading" text="Cargando stock" /> : !detailSummary ? <FeatureState type="error" text="No se pudo cargar el stock" /> : <div className="stock-breakdown">
        <div className="stock-total"><span>Saldo disponible</span><strong>{detailStock?.saldoDisponible ?? 0}</strong></div>
        {detailSummary.hasSucursalSplit
          ? <div className="customer-metrics"><div><span>Tienda</span><strong>{detailSummary.tienda}</strong></div><div><span>Almacén</span><strong>{detailSummary.almacen}</strong></div></div>
          : <div className="customer-metrics"><div><span>Disponible</span><strong>{detailSummary.total}</strong></div></div>}
        <h3>Por ubicación</h3>
        <div className="stock-by-location">{detailStock?.onHand.length ? detailStock.onHand.map((row) => <div key={row.ubicacionId}><span>{row.sucursalId === 2 ? 'Tienda' : row.sucursalId === 1 ? 'Almacén Central' : 'Sucursal'} · Ubicación {row.ubicacionId}</span><strong>{row.cantidadBase}</strong></div>) : <span className="empty-hint">Sin stock registrado</span>}</div>
      </div>}
    </div></Modal>}
  </FeatureShell>
}
