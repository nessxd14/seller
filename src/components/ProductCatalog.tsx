import { ChevronDown, LoaderCircle, PackageOpen, Plus, X } from 'lucide-react'
import { getPrice } from '../data/products'
import { ProductVisual } from './ProductVisual'
import { featureFlags } from '../config/featureFlags'
import type { CSSProperties, ReactNode } from 'react'
import { ProductInfoPopover } from './ProductInfoPopover'
import { isLineUnpriced } from '../domain/sales/priceCheck'
import { esGrupoSinFamilia } from '../domain/catalog/agruparPorFamilia'
import { ESTADOS_STOCK, ESTADO_STOCK_CONFIG } from '../domain/sales/stockIndicator'
import { isExactProductCode } from '../domain/catalog/productSearch'
import { useCatalog, SIN_MARCA, DELAY_ENTRADA_PASO_MS, MAX_DELAY_ENTRADA_MS } from './sale/useCatalog'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function ProductCatalog({ search, category, setCategory, desktopHeader }: { search: string; category: string; setCategory: (value: string) => void; desktopHeader?: (count: number) => ReactNode }) {
  const { channel, cart, avisoAgregar, agregar, query, brand, setBrand, brandOptions, remoteProducts, searchStatus, setSearchRetry, categoriasVisibles, estadoFiltro, setEstadoFiltro, stockVendible, estadoDe, stockCargando, conteos, visibles, grupos, quitarDelCarrito, mostrarSinFamilia, setMostrarSinFamilia } = useCatalog(search, category)
  return <>
    {desktopHeader?.(visibles.length)}
    {avisoAgregar && <p className="scan-feedback error" role="alert">{avisoAgregar}</p>}
    {!desktopHeader && <div className="catalog-chips" aria-label="Productos agregados">{cart.length ? cart.map((item) => <span className="quick-add-chip" key={item.id}><span className="catalog-chip-name" title={item.nombre}>{item.nombre}</span><b>×{item.cantidad}</b><button type="button" onClick={() => quitarDelCarrito(item)} aria-label={`Quitar ${item.nombre}`}><X size={11} /></button></span>) : <span className="catalog-chips-hint">Selecciona productos para iniciar la venta</span>}</div>}
    <div className="category-row"><div className="category-scroll">{categoriasVisibles.map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={category === item ? 'active' : ''}>{item}</button>)}</div>
      {(brandOptions.marcas.length > 0 || brandOptions.sinMarca > 0) && (
        <select aria-label="Filtrar por marca" className="brand-filter select-skin" value={brand} onChange={(e) => setBrand(e.target.value)}>
          <option value="">Todas las marcas</option>
          {brandOptions.marcas.map((m) => <option key={m} value={m}>{m}</option>)}
          {brandOptions.sinMarca > 0 && <option value={SIN_MARCA}>Sin marca</option>}
        </select>
      )}
      {desktopHeader && <select aria-label="Filtrar por estado de stock" className="seller-stock-filter select-skin"
        value={estadoFiltro ?? ''} disabled={stockCargando}
        onChange={(event) => setEstadoFiltro((event.target.value || null) as typeof estadoFiltro)}>
        <option value="">Todo el stock</option>
        {ESTADOS_STOCK.map((estado) => <option key={estado} value={estado}>{ESTADO_STOCK_CONFIG[estado].etiqueta} ({conteos[estado]})</option>)}
      </select>}
    </div>
    {!desktopHeader && <div className="estado-filtros" role="group" aria-label="Filtrar por estado de stock">{ESTADOS_STOCK.map((e) => {
      const cfg = ESTADO_STOCK_CONFIG[e]
      return <button key={e} type="button" className={`estado-chip ${estadoFiltro === e ? 'active' : ''}`} style={{ '--estado-rgb': cfg.rgb } as CSSProperties} aria-pressed={estadoFiltro === e} disabled={stockCargando} onClick={() => setEstadoFiltro(estadoFiltro === e ? null : e)}><i aria-hidden="true" />{cfg.etiqueta} <b>{stockCargando ? '—' : conteos[e]}</b></button>
    })}</div>}
    {!desktopHeader && <div className="section-heading"><div><p>Catálogo de productos</p><span>{visibles.length} productos disponibles</span></div><small>Precios en Bs</small></div>}
    {featureFlags.supabase && category !== 'Frecuentes' && searchStatus === 'loading' && !remoteProducts.length ? <div className="empty-products" role="status"><LoaderCircle className="spin" /><h3>Buscando productos…</h3></div> : featureFlags.supabase && category !== 'Frecuentes' && searchStatus === 'error' ? <div className="empty-products" role="alert"><PackageOpen /><h3>No se pudo cargar el catálogo</h3><button className="secondary-button" onClick={() => setSearchRetry((n) => n + 1)}>Reintentar</button></div> : visibles.length ? grupos.map((grupo) => {
      const sinFamilia = esGrupoSinFamilia(grupo.key)
      if (sinFamilia && !mostrarSinFamilia && grupo.productos.length > 8 && !grupo.productos.some((product) => isExactProductCode(product, query))) {
        return <button key={grupo.key} type="button" className="catalog-sin-familia-toggle" onClick={() => setMostrarSinFamilia(true)}>
          Otros productos (sin familia asignada) · {grupo.productos.length} <ChevronDown size={13} />
        </button>
      }
      return <div key={grupo.key}>
      {!sinFamilia && grupo.nombre && <h4 className="catalog-familia-header">{grupo.nombre}</h4>}
      {sinFamilia && <h4 className="catalog-familia-header catalog-familia-header-neutro">Otros productos (sin familia asignada) · {grupo.productos.length}</h4>}
      <div className="product-grid" aria-busy={featureFlags.supabase && category !== 'Frecuentes' && searchStatus === 'loading'}>{grupo.productos.map((product, indice) => {
        const estado = estadoDe(product)
        const stock = stockVendible(product)
        const cfg = estado ? ESTADO_STOCK_CONFIG[estado] : null
        const enCarrito = cart.find((item) => item.id === product.id && !item.isCustomItem)
        return <article className="product-card" key={product.id} data-estado={estado ?? undefined} data-en-carrito={enCarrito ? "true" : undefined} style={{ '--estado-rgb': cfg?.rgb, '--entra-delay': `${Math.min(indice * DELAY_ENTRADA_PASO_MS, MAX_DELAY_ENTRADA_MS)}ms` } as CSSProperties}>
          {!desktopHeader && cfg && <div className="estado-glow" aria-hidden="true" />}
          {cfg && <span className="estado-pill" style={{ color: cfg.texto }}><i aria-hidden="true" />{cfg.etiqueta}</span>}
          <ProductVisual type={product.imagen} color={product.color} imagenUrl={product.imagenUrl} miniaturaUrl={product.imagenMiniaturaUrl} expandable name={product.nombre}>
            {desktopHeader && enCarrito && <span className="seller-product-quantity">En carrito × {enCarrito.cantidad}</span>}
          </ProductVisual>
          <div className="product-info"><div className="stock-line">
            <span className={`stock-dot ${stock && stock.tienda > 0 ? 'on' : ''}`}><i aria-hidden="true" />Tienda <b className={stock && stock.tienda > 0 ? '' : 'zero'}>{stock ? Math.max(stock.tienda, 0) : '—'}</b></span>
            <span className={`stock-dot ${stock && stock.almacen > 0 ? 'on' : ''}`}><i aria-hidden="true" />Almacén <b className={stock && stock.almacen > 0 ? '' : 'zero'}>{stock ? Math.max(stock.almacen, 0) : '—'}</b></span>
          </div><ProductInfoPopover product={product} /><h3 title={product.nombre}>{product.nombre}</h3>{desktopHeader ? <p className="seller-product-meta" title={[product.descripcion, product.sku].filter(Boolean).join(' · ')}>{[product.descripcion, product.sku].filter(Boolean).join(' · ')}</p>
            : <><p>{product.descripcion}</p><small>SKU {product.sku}</small></>}<div className="product-bottom"><div><span>Precio</span><strong>Bs {money(getPrice(product, channel))}{
            // TAREA A/three-state badges: "heredado" only means something when there's a real
            // (non-zero) price being inherited from retail — if retail itself is 0/NULL there's
            // nothing to inherit, so this shows "sin precio" instead of the misleading "heredado".
            isLineUnpriced({ precioAplicado: getPrice(product, channel) })
              ? <small className="price-heredado-badge price-overridden-badge" title="Este producto no tiene precio configurado en ningún canal.">sin precio</small>
              : channel !== 'retail' && product.preciosHeredados?.[channel] && <small className="price-heredado-badge" title="Sin precio propio para este canal: se usa el precio de mostrador.">heredado</small>
          }</strong></div><button aria-label={`Agregar ${product.nombre}`} onClick={() => void agregar(product)}><Plus /> Agregar</button></div>
          {!desktopHeader && <div className={`catalog-en-carrito ${enCarrito ? '' : 'is-empty'}`} aria-hidden={!enCarrito}>{enCarrito ? `En carrito × ${enCarrito.cantidad}` : '\u00a0'}</div>}
          </div>
        </article>
      })}</div>
    </div>
    }) : estadoFiltro ? <div className="empty-products" role="status"><PackageOpen /><h3>Ningún producto en «{ESTADO_STOCK_CONFIG[estadoFiltro].etiqueta}» en esta búsqueda</h3><button className="secondary-button" onClick={() => setEstadoFiltro(null)}>Quitar filtro</button></div> : <div className="empty-products"><PackageOpen /><h3>No encontramos productos</h3><p>Prueba con otro nombre, código o categoría.</p></div>}
  </>
}
