import { ArrowLeftRight, Boxes, ChevronLeft, ChevronRight, PackageCheck, Search, Store, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import type { Product } from '../../types'
import { featureFlags } from '../../config/featureFlags'
import { productRepository, getStockByProduct, getStockByProductsBatch } from '../../infrastructure/services'
import type { StockByLocation } from '../../infrastructure/supabase/ProductRepository.supabase'
import { FeatureShell, FeatureState } from '../shared/FeatureShell'
import { SellerTray, SellerTrayOptions, SellerTrayPreview } from '../shared/SellerTray'
import { useTraySelection } from '../shared/useTraySelection'
import { ProductVisual } from '../../components/ProductVisual'
import { useEsCelular } from '../../mobile/useEsCelular'
import { aggregateStockBySucursal } from './stockAggregation'

const PAGE_SIZE = 50
// No stock_min/punto_reorden column is exposed on Product yet — using a fixed low-stock
// heuristic (total < 10) as a pragmatic threshold until a real reorder point exists.
const LOW_STOCK_THRESHOLD = 10
const UBICACION_SUCURSAL: Record<number, string> = { 1: 'Almacén Central', 2: 'Tienda' }

function nombreUbicacion(row: StockByLocation): string {
  const sucursalId = featureFlags.supabase ? row.sucursalId : row.ubicacionId
  return sucursalId === undefined ? 'Sin sucursal' : UBICACION_SUCURSAL[sucursalId] ?? 'Sucursal ' + sucursalId
}

type RowStock = { tienda: number; almacen: number; total: number; hasSucursalSplit: boolean }

export interface FilaInventario {
  id: number
  product: Product
  stock?: RowStock
  state: 'no-stock' | 'low-stock' | 'ok' | null
}

/** Lo que la bandeja del kit necesita de la página: las filas de esta página, el detalle y sus acciones. */
export interface BandejaInventario {
  filas: FilaInventario[]
  total: number
  pagina: number
  paginas: number
  irAPagina: (pagina: number) => void
  estado: 'loading' | 'ready' | 'error'
  consultandoStock: boolean
  errorStock: boolean
  reintentarStock: () => void
  /** null hasta tener el stock de toda la página. */
  resumen: { unidades: number; conStock: number; bajo: number; sinStock: number } | null
  umbralBajo: number
  query: string
  setQuery: (value: string) => void
  buscarYa: () => void
  ubicacion: 'todas' | 'tienda' | 'almacen'
  setUbicacion: (value: 'todas' | 'tienda' | 'almacen') => void
  filtro: 'all' | 'no-stock' | 'low-stock'
  setFiltro: (value: 'all' | 'no-stock' | 'low-stock') => void
  seleccionada?: FilaInventario
  seleccionar: (id: number) => void
  /** Detalle por ubicación: undefined mientras se consulta, null si falló. */
  detalle?: { onHand: StockByLocation[]; saldoDisponible: number } | null
  nombreUbicacion: (row: StockByLocation) => string
  irTraslados: () => void
}

// Item 4: on-demand stock, per visible page only (never bulk-queries stock_actual, per Brief
// A's constraint) — for a real Supabase-backed 1000+ row catalog this means Tienda/Almacén/
// Total columns are only populated for the 50 rows currently on screen, refetched on page
// change. Mock mode skips the fetch entirely: Product already carries stockTienda/stockAlmacen.
export function InventoryPage({ onIrTraslados, Bandeja }: { onIrTraslados: () => void; Bandeja?: ComponentType<{ bandeja: BandejaInventario }> }) {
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
  const [ubicacion, setUbicacion] = useState<'todas' | 'tienda' | 'almacen'>('todas')
  const [detalle, setDetalle] = useState<{ id: number; stock: { onHand: StockByLocation[]; saldoDisponible: number } | null }>()
  const celular = useEsCelular()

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

  const filasPagina = useMemo(() => products.map((product) => {
    const stock = rowStock[product.id]
    const state: 'no-stock' | 'low-stock' | 'ok' | null = stock ? stock.total <= 0 ? 'no-stock' : stock.total < LOW_STOCK_THRESHOLD ? 'low-stock' : 'ok' : null
    return { id: product.id, product, stock, state }
  }), [products, rowStock])
  const filas = filasPagina.filter(({ state, stock }) => (stockFilter === 'all' || state === stockFilter) &&
    (ubicacion === 'todas' || (stock?.hasSucursalSplit && stock[ubicacion] > 0)))
  const consultandoStock = products.length > 0 && Object.keys(rowStock).length < products.length && !errorStockPagina
  const cargado = status === 'ready' && !consultandoStock && !errorStockPagina
  const seleccion = useTraySelection(filas)
  const seleccionado = seleccion.active
  const idDetalle = status === 'ready' && (!celular || seleccion.mobileOpen) ? seleccionado?.id : undefined

  useEffect(() => {
    if (idDetalle === undefined) return
    let vigente = true
    void getStockByProduct(idDetalle).then(
      (stock) => { if (vigente) setDetalle({ id: idDetalle, stock }) },
      () => { if (vigente) setDetalle({ id: idDetalle, stock: null }) },
    )
    return () => { vigente = false }
  }, [idDetalle])

  const detalleActual = detalle?.id === idDetalle ? detalle?.stock : undefined
  const estadoLabel = { 'no-stock': ['Sin stock', 'neutral'], 'low-stock': ['Stock bajo', 'amber'], ok: ['Disponible', 'green'] } as const
  const fmt = (valor: number) => valor.toLocaleString('es-BO', { maximumFractionDigits: 2 })
  const unidades = filasPagina.reduce((total, { stock }) => total + (stock?.total ?? 0), 0)
  const deCadaEstado = (state: (typeof filasPagina)[number]['state']) => filasPagina.filter((fila) => fila.state === state).length
  const filtrado = ubicacion !== 'todas' || stockFilter !== 'all'
  const badge = (estado: (typeof filasPagina)[number]['state']) => estado
    ? <span className="seller-tray-state" data-tone={estadoLabel[estado][1]}>{estadoLabel[estado][0]}</span>
    : <small>{errorStockPagina ? 'Sin verificar' : 'Consultando…'}</small>

  if (Bandeja) return <Bandeja bandeja={{
    filas, total, pagina: page, paginas: totalPages, irAPagina: goToPage, estado: status, consultandoStock,
    errorStock: errorStockPagina, reintentarStock: () => { setErrorStockPagina(false); setRevisionStock((value) => value + 1) },
    resumen: cargado ? { unidades, conStock: deCadaEstado('ok') + deCadaEstado('low-stock'), bajo: deCadaEstado('low-stock'), sinStock: deCadaEstado('no-stock') } : null,
    umbralBajo: LOW_STOCK_THRESHOLD,
    query, setQuery, buscarYa: () => { setPage(1); void runSearch(query, 1) },
    ubicacion, setUbicacion, filtro: stockFilter, setFiltro: setStockFilter,
    seleccionada: seleccionado, seleccionar: (id) => { const fila = filas.find((item) => item.id === id); if (fila) seleccion.select(fila) },
    detalle: detalleActual, nombreUbicacion, irTraslados: onIrTraslados,
  }} />

  return <FeatureShell className="inventory-workspace" eyebrow="OPERACIONES" title="Inventario" subtitle="Consulta cuánto hay en Tienda y Almacén Central."
    action={<div className="seller-tray-hero"><button type="button" className="secondary-button" onClick={onIrTraslados}><ArrowLeftRight size={16} /> Ir a Traslados</button></div>}>
    <div className="seller-metrics" aria-label="Resumen de esta página">
      {([
        ['Unidades en esta página', unidades, Boxes],
        ['Productos con stock', deCadaEstado('ok') + deCadaEstado('low-stock'), PackageCheck],
        ['Stock bajo', deCadaEstado('low-stock'), TriangleAlert],
        ['Sin stock', deCadaEstado('no-stock'), Store],
      ] as const).map(([label, value, Icon]) => <div key={label}>
        <span className="seller-tray-icon"><Icon size={17} aria-hidden /></span>
        <span>{label}</span><strong>{cargado ? fmt(value) : '—'}</strong>
      </div>)}
    </div>
    <div className="seller-tray-layout is-narrow-preview">
      <SellerTray title="Disponibilidad por producto" icon={Boxes} count={status === 'ready' ? `${filas.length} en esta página` : undefined}
        filters={<div className="feature-toolbar">
          <label><Search aria-hidden /><input aria-label="Buscar inventario por nombre o SKU" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { setPage(1); void runSearch(query, 1) } }} placeholder="Nombre, SKU o código de barras" /></label>
          <select aria-label="Ubicación" value={ubicacion} onChange={(e) => setUbicacion(e.target.value as typeof ubicacion)}>
            <option value="todas">Todas las ubicaciones</option><option value="tienda">Tienda con stock</option><option value="almacen">Almacén con stock</option>
          </select>
          <SellerTrayOptions label="Stock en esta página" value={stockFilter}
            options={[['all', 'Todos'], ['low-stock', 'Stock bajo'], ['no-stock', 'Sin stock']]} onChange={setStockFilter} />
        </div>}>
        {errorStockPagina && <p className="line-stock-error" role="alert">No se pudo consultar el stock de esta página. <button type="button" className="secondary-button" onClick={() => {
          setErrorStockPagina(false); setRevisionStock((value) => value + 1)
        }}>Reintentar</button></p>}
        {status === 'loading' ? <FeatureState type="skeleton" text="Cargando productos" /> : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar los productos" />
          : filtrado && consultandoStock ? <FeatureState type="loading" text="Consultando stock" />
            : !filas.length ? <FeatureState type={products.length ? 'no-results' : 'empty'} text={errorStockPagina ? 'Stock sin verificar' : 'No hay productos para esta vista'} />
              : <>
                <div className="seller-inventory-columns seller-inventory-head" aria-hidden="true"><span>Producto</span><span>Tienda</span><span>Almacén</span><span>Total</span><span>Estado</span></div>
                <ul className="seller-tray-list seller-inventory-rows">{filas.map((fila) => <li key={fila.id}>
                  <button type="button" className="seller-tray-row seller-inventory-columns" aria-current={seleccionado?.id === fila.id ? 'true' : undefined} onClick={() => seleccion.select(fila)}>
                    <span className="seller-inventory-identity">
                      <ProductVisual inline small type={fila.product.imagen} color={fila.product.color} imagenUrl={fila.product.imagenUrl} miniaturaUrl={fila.product.imagenMiniaturaUrl} />
                      <span className="seller-tray-row-main"><strong>{fila.product.nombre}</strong><small>{fila.product.sku}</small></span>
                    </span>
                    <span><small>Tienda</small>{fila.stock?.hasSucursalSplit ? fmt(fila.stock.tienda) : '—'}</span>
                    <span><small>Almacén</small>{fila.stock?.hasSucursalSplit ? fmt(fila.stock.almacen) : '—'}</span>
                    <strong><small>Total</small>{fila.stock ? fmt(fila.stock.total) : '…'}</strong>
                    {badge(fila.state)}
                  </button>
                </li>)}</ul>
              </>}
        {status === 'ready' && total > 0 && <div className="pagination-bar inventory-pagination">
          <span>Página {page} de {totalPages} · {total} productos</span>
          <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={14} /></button>
          <button type="button" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => goToPage(page + 1)}><ChevronRight size={14} /></button>
        </div>}
      </SellerTray>
      <SellerTrayPreview title="Detalle de stock" icon={Boxes} mobileOpen={seleccion.mobileOpen} onClose={seleccion.close}
        state={seleccionado && badge(seleccionado.state)}>
        {seleccionado ? <>
          <div className="seller-inventory-identity"><ProductVisual small type={seleccionado.product.imagen} color={seleccionado.product.color}
            imagenUrl={seleccionado.product.imagenUrl} miniaturaUrl={seleccionado.product.imagenMiniaturaUrl} />
            <div className="seller-preview-identity"><h3>{seleccionado.product.nombre}</h3><p>{seleccionado.product.sku}</p></div>
          </div>
          <div className="seller-preview-total"><span>Saldo disponible</span><strong>{detalleActual ? fmt(detalleActual.saldoDisponible) : '—'}</strong></div>
          {seleccionado.stock?.hasSucursalSplit && <dl className="seller-preview-meta">
            <div><dt>Tienda</dt><dd>{fmt(seleccionado.stock.tienda)}</dd></div>
            <div><dt>Almacén Central</dt><dd>{fmt(seleccionado.stock.almacen)}</dd></div>
          </dl>}
          {detalleActual === undefined ? <p role="status">Consultando ubicaciones…</p> : detalleActual === null ? <p role="alert">No se pudo cargar el detalle de stock.</p> : <section>
            <h4>Por ubicación</h4>
            {detalleActual.onHand.length ? <ul className="seller-preview-line-list">{detalleActual.onHand.map((row) => <li key={row.ubicacionId}>
              <span><strong>{nombreUbicacion(row)}</strong><small>Ubicación {row.ubicacionId}{row.excluyeDisponible && ' · Fuera del disponible'}</small></span><strong>{fmt(row.cantidadBase)}</strong>
            </li>)}</ul> : <p>Sin stock registrado.</p>}
          </section>}
          {seleccionado.product.codigoBarra && <dl className="seller-preview-meta"><div><dt>Código de barras</dt><dd>{seleccionado.product.codigoBarra}</dd></div></dl>}
        </> : <p>Selecciona un producto para ver las existencias.</p>}
      </SellerTrayPreview>
    </div>
  </FeatureShell>
}
