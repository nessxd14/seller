import { Boxes, ChevronLeft, ChevronRight, Info, LayoutGrid, Search, TrendingUp } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { locationLabel } from './productStockLabels'
import type { Product } from '../../types'
import { productRepository, getStockByProduct, getStockBySucursalBatch } from '../../infrastructure/services'
import type { StockByLocation } from '../../infrastructure/supabase/ProductRepository.supabase'
import { FeatureShell, FeatureState } from '../shared/FeatureShell'
import { Modal } from '../../components/Modal'
import { ProductVisual } from '../../components/ProductVisual'
import { featureFlags } from '../../config/featureFlags'

// Precios tab (ECharts + historial/resumen RPCs) is lazy — no reason to pay for the
// chart library in the main bundle when most modal opens never touch this tab.
const PreciosTab = lazy(() => import('./PreciosTab').then((m) => ({ default: m.PreciosTab })))

const bs = (value: number) => `Bs ${value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const PAGE_SIZE = 50
const canalesPrecio = [
  ['Retail', 'precioRetail'], ['Mayoreo', 'precioMayoreo'],
  ['Institucional', 'precioInstitucional'], ['Corporativo', 'precioCorporativo'],
] as const
type Disponibilidad = Awaited<ReturnType<typeof getStockBySucursalBatch>>

/** Lo que la bandeja del kit necesita de la página: la página de resultados, la ficha abierta y sus acciones. */
export interface BandejaProductos {
  productos: Product[]
  /** Los que pasan el filtro de disponibilidad. */
  visibles: Product[]
  total: number
  pagina: number
  paginas: number
  irAPagina: (pagina: number) => void
  estado: 'loading' | 'ready' | 'error'
  query: string
  setQuery: (value: string) => void
  /** Enter: busca sin esperar (lector de códigos de barras). */
  buscarYa: () => void
  filtroStock: string
  setFiltroStock: (value: string) => void
  /** undefined mientras se consulta la disponibilidad de esta página. */
  consulta?: { datos?: Disponibilidad; error?: true }
  reintentarDisponibilidad: () => void
  ficha: Product | null
  stock: { onHand: StockByLocation[]; saldoDisponible: number } | null
  cargandoStock: boolean
  abrir: (product: Product) => void
  cerrarFicha: () => void
}

export function ProductsPage({ notify, Bandeja }: { notify: (message: string) => void; Bandeja?: ComponentType<{ bandeja: BandejaProductos }> }) {
  const [products, setProducts] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [filtroStock, setFiltroStock] = useState('')
  const [consultaDisponibilidad, setConsultaDisponibilidad] = useState<{ paginados: Product[]; datos?: Disponibilidad; error?: true }>()
  const [intentoStock, setIntentoStock] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selected, setSelected] = useState<Product | null>(null)
  const [stock, setStock] = useState<{ onHand: StockByLocation[]; saldoDisponible: number } | null>(null)
  const [stockLoading, setStockLoading] = useState(false)
  const [modalTab, setModalTab] = useState<'general' | 'precios'>('general')
  const stockRequestRef = useRef(0)
  const searchRequestRef = useRef(0)

  const runSearch = (value: string, pageNumber: number) => {
    const request = ++searchRequestRef.current
    setStatus('loading')
    return productRepository.search({ query: value, active: true, page: { page: pageNumber, pageSize: PAGE_SIZE } }).then((result) => { if (request === searchRequestRef.current) { setProducts(result.items); setTotal(result.total); setStatus('ready') } }).catch(() => { if (request === searchRequestRef.current) setStatus('error') })
  }

  // Debounced search on typing; Enter bypasses the debounce for barcode-scanner input.
  // Any query change resets back to page 1.
  useEffect(() => {
    let cancelled = false
    const handle = setTimeout(() => { if (!cancelled) { setPage(1); void runSearch(query, 1) } }, 300)
    return () => { cancelled = true; clearTimeout(handle); searchRequestRef.current += 1 }
  }, [query])

  useEffect(() => {
    if (!products.length) return
    let vigente = true
    void getStockBySucursalBatch(products.map(({ id }) => id)).then(
      (datos) => { if (vigente) setConsultaDisponibilidad({ paginados: products, datos }) },
      () => { if (vigente) setConsultaDisponibilidad({ paginados: products, error: true }) },
    )
    return () => { vigente = false }
  }, [products, intentoStock])

  const consultaActual = consultaDisponibilidad?.paginados === products ? consultaDisponibilidad : undefined
  const visibles = products.filter(({ id }) => {
    if (!filtroStock) return true
    const fila = consultaActual?.datos?.get(id)
    if (!fila) return false
    const tipo = fila.tiendaVendible > 0 ? 'tienda' : fila.almacenVendible > 0 ? 'almacen' : 'sin_stock'
    return filtroStock === tipo
  })
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const goToPage = (next: number) => { const clamped = Math.min(totalPages, Math.max(1, next)); setPage(clamped); void runSearch(query, clamped) }

  const openProduct = (product: Product) => {
    const requestId = ++stockRequestRef.current
    setSelected(product)
    setModalTab('general')
    setStock(null)
    setStockLoading(true)
    void getStockByProduct(product.id).then((result) => { if (stockRequestRef.current === requestId) setStock(result) }).catch(() => { if (stockRequestRef.current === requestId) notify('No se pudo cargar el stock') }).finally(() => { if (stockRequestRef.current === requestId) setStockLoading(false) })
  }

  if (Bandeja) return <Bandeja bandeja={{
    productos: products, visibles, total, pagina: page, paginas: totalPages, irAPagina: goToPage, estado: status,
    query, setQuery, buscarYa: () => { setPage(1); void runSearch(query, 1) }, filtroStock, setFiltroStock,
    consulta: consultaActual, reintentarDisponibilidad: () => { setConsultaDisponibilidad(undefined); setIntentoStock((n) => n + 1) },
    ficha: selected, stock, cargandoStock: stockLoading, abrir: openProduct, cerrarFicha: () => setSelected(null),
  }} />

  return <FeatureShell className="products-workspace" eyebrow="CATÁLOGO" title="Productos" subtitle="Compara precios por canal y consulta las existencias por ubicación.">
    <section className="productos-bandeja" aria-labelledby="productos-bandeja-titulo">
      <header className="productos-bandeja-cabecera">
        <h2 id="productos-bandeja-titulo"><span><LayoutGrid size={18} aria-hidden /></span>Catálogo</h2>
        {status === 'ready' && <small role="status">{filtroStock ? `${visibles.length} en esta página` : `${total} ${total === 1 ? 'producto' : 'productos'}`}</small>}
      </header>
      <div className="feature-toolbar">
        <label><Search size={16} aria-hidden /><input type="search" aria-label="Buscar producto por nombre, SKU o código de barras" value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { setPage(1); void runSearch(query, 1) } }}
          placeholder="Nombre, SKU o código de barras" /></label>
        <select aria-label="Filtrar por disponibilidad" title="Filtra la página actual" value={filtroStock} onChange={(e) => setFiltroStock(e.target.value)}>
          <option value="">Toda la disponibilidad</option>
          <option value="tienda">Disponible en tienda</option>
          <option value="almacen">Solo almacén</option>
          <option value="sin_stock">Sin stock</option>
        </select>
      </div>
      {consultaActual?.error && status === 'ready' && <p className="line-stock-error" role="alert">No se pudo consultar la disponibilidad.
        {' '}<button type="button" className="secondary-button" onClick={() => { setConsultaDisponibilidad(undefined); setIntentoStock((n) => n + 1) }}>Reintentar</button>
      </p>}
      {status === 'loading' ? <FeatureState type="skeleton" text="Cargando productos" />
        : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar los productos" />
          : filtroStock && products.length > 0 && !consultaActual ? <FeatureState type="loading" text="Consultando disponibilidad" />
            : !visibles.length ? <FeatureState type={query || filtroStock ? 'no-results' : 'empty'} text={consultaActual?.error ? 'Disponibilidad sin verificar' : 'No hay productos para esta búsqueda'} />
              : <>
                <div className="productos-columnas productos-columnas-encabezado" aria-hidden="true">
                  <span>Producto</span>{canalesPrecio.map(([canal]) => <span key={canal}>{canal}</span>)}<span>Disponibilidad</span><span />
                </div>
                <div className="productos-filas">
                  {visibles.map((product) => {
                    const disponibilidad = consultaActual?.datos?.get(product.id)
                    return <article key={product.id} className="productos-columnas">
                      <button type="button" className="productos-ficha-link" aria-label={`Ver ficha de ${product.nombre}`} onClick={() => openProduct(product)} />
                      <div className="productos-identidad">
                        <ProductVisual type={product.imagen} color={product.color} small imagenUrl={product.imagenUrl} miniaturaUrl={product.imagenMiniaturaUrl} />
                        <span><strong>{product.nombre}</strong><small>{[product.sku, product.codigoBarra].filter(Boolean).join(' · ')}</small></span>
                      </div>
                      {canalesPrecio.map(([canal, precio]) => <span className="productos-columna-precio" key={precio}><small>{canal}</small><strong>{bs(product[precio])}</strong></span>)}
                      <span className="productos-existencias">{disponibilidad ? <>
                        <span data-tono={disponibilidad.tiendaVendible > 0 ? 'verde' : undefined}>Tienda {Math.max(0, disponibilidad.tiendaVendible).toLocaleString('es-BO')}</span>
                        <span data-tono={disponibilidad.almacenVendible > 0 ? 'azul' : undefined}>Almacén {Math.max(0, disponibilidad.almacenVendible).toLocaleString('es-BO')}</span>
                      </> : <small>{consultaActual?.error ? 'Sin verificar' : 'Consultando…'}</small>}</span>
                      <ChevronRight className="productos-flecha" size={15} aria-hidden />
                    </article>
                  })}
                </div>
              </>}
      {status === 'ready' && total > 0 && <div className="pagination-bar"><span>Página {page} de {totalPages} · {total} productos</span>
        <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={14} /></button>
        <button type="button" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => goToPage(page + 1)}><ChevronRight size={14} /></button>
      </div>}
    </section>
    {selected && <Modal title="Ficha del producto" subtitle="Consulta sus precios y disponibilidad." onClose={() => setSelected(null)} wide className="commercial-modal product-detail-modal">
      {featureFlags.supabase && <div className="channel-tabs product-modal-tabs" aria-label="Vista de producto">
        <button type="button" aria-pressed={modalTab === 'general'} className={modalTab === 'general' ? 'active' : ''} onClick={() => setModalTab('general')}><Boxes /><span>Información general</span></button>
        <button type="button" aria-pressed={modalTab === 'precios'} className={modalTab === 'precios' ? 'active' : ''} onClick={() => setModalTab('precios')}><TrendingUp /><span>Historial de precios</span></button>
      </div>}
      {modalTab === 'precios' && featureFlags.supabase ? <div className="modal-body">
        <Suspense fallback={<FeatureState type="loading" text="Cargando gráfico de precios" />}>
          <PreciosTab productId={selected.id} productName={selected.nombre} />
        </Suspense>
      </div> : <div className="modal-body">
        <div className="product-detail-hero">
          <ProductVisual type={selected.imagen} color={selected.color} imagenUrl={selected.imagenUrl} miniaturaUrl={selected.imagenMiniaturaUrl} />
          <div><p>{selected.categoria || 'Catálogo de productos'}</p><h3>{selected.nombre}</h3><div className="product-identity-tags"><span>SKU {selected.sku}</span>{selected.codigoBarra && <span>{selected.codigoBarra}</span>}</div></div>
        </div>
        <div className="commercial-section-heading"><span className="section-icon"><TrendingUp /></span><div><h3>Precios por canal</h3><p>Importes en bolivianos por unidad base.</p></div></div>
        <div className="product-price-grid">
          {([
            ['retail', 'Retail', selected.precioRetail], ['mayoreo', 'Mayoreo', selected.precioMayoreo],
            ['institucional', 'Institucional', selected.precioInstitucional], ['corporativo', 'Corporativo', selected.precioCorporativo],
          ] as const).map(([channel, label, price]) => <div className="product-price-card" key={channel}><span>{label}</span><strong>{bs(price)}</strong>{channel !== 'retail' && selected.preciosHeredados?.[channel] && <small className="price-heredado-badge" title="Se utiliza el precio de Retail para este canal">Precio de Retail</small>}</div>)}
        </div>
        <div className="product-detail-columns">
          <section className="commercial-section">
            <div className="commercial-section-heading"><span className="section-icon"><Boxes /></span><div><h3>Disponibilidad</h3><p>Existencias en unidades base.</p></div></div>
            {stockLoading ? <FeatureState type="loading" text="Cargando stock" /> : stock ? <div className="stock-breakdown"><div className="stock-total"><span>Saldo disponible</span><strong>{stock.saldoDisponible.toLocaleString('es-BO')}</strong></div><div className="stock-by-location">{stock.onHand.length ? stock.onHand.map((row) => <div key={row.ubicacionId}><span>{locationLabel(row)}</span><strong>{row.cantidadBase.toLocaleString('es-BO')}</strong></div>) : <span className="empty-hint">Sin stock registrado</span>}</div></div> : <p className="product-info-empty" role="status">No se pudo consultar la disponibilidad. <button className="secondary-button" onClick={() => openProduct(selected)}>Reintentar</button></p>}
          </section>
          <section className="commercial-section">
            <div className="commercial-section-heading"><span className="section-icon"><Info /></span><div><h3>Identificación</h3><p>Datos de referencia del catálogo.</p></div></div>
            <dl className="product-meta-list"><div><dt>SKU</dt><dd>{selected.sku || 'Sin código'}</dd></div><div><dt>Código de barras</dt><dd>{selected.codigoBarra || 'No registrado'}</dd></div><div><dt>Marca / categoría</dt><dd>{selected.categoria || 'No registrada'}</dd></div><div><dt>Producto</dt><dd>{selected.nombre}</dd></div></dl>
          </section>
        </div>
      </div>}
      <footer className="modal-actions"><button className="secondary-button" onClick={() => setSelected(null)}>Cerrar ficha</button></footer>
    </Modal>}
  </FeatureShell>
}
