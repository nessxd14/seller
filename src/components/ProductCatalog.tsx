import { presentacionAlAgregar } from '../lib/presentacionAlAgregar'
import { ChevronDown, LoaderCircle, PackageOpen, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getPrice, products } from '../data/products'
import { usePos } from '../context/PosContext'
import { ProductVisual } from './ProductVisual'
import { productRepository, listBrands, getStockBySucursalBatch, listFrecuentes } from '../infrastructure/services'
import { featureFlags } from '../config/featureFlags'
import { catalogoLocal } from '../infrastructure/supabase/CatalogoLocal.supabase'
import type { Product } from '../types'
import type { CSSProperties, ReactNode } from 'react'
import { ProductInfoPopover } from './ProductInfoPopover'
import { isLineUnpriced } from '../domain/sales/priceCheck'
import { agruparPorFamilia, esGrupoSinFamilia } from '../domain/catalog/agruparPorFamilia'
import { ESTADOS_STOCK, ESTADO_STOCK_CONFIG, estadoStock, type EstadoStock } from '../domain/sales/stockIndicator'
import { isExactProductCode, matchesProductQuery } from '../domain/catalog/productSearch'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// TAREA 6: not the literal string 'Sin marca' as a filter VALUE colliding with a
// real brand — a sentinel that can never equal a real `marca` value.
const SIN_MARCA = '__sin_marca__'

// TAREA 2 (Tanda 3): producto.categoria no existe en el esquema y no hay tabla de
// categorías — familia (32% de cobertura) y marca (una sola marca cubre más de la
// mitad del catálogo) tampoco sirven como navegación. Solo quedan dos chips reales:
// Todos y Frecuentes (este último resuelto de verdad contra ventas, ver listFrecuentes).
// El filtro por marca sigue existiendo aparte (el <select> más abajo).
const CATEGORIAS = ['Todos', 'Frecuentes']

// Patch (2026-08-05): con pocas ventas en la ventana de 30 días el ranking puede volver
// flaco — un chip que muestra una grilla de tres ítems invita a pensar que el catálogo
// está roto. Por debajo de este umbral, se oculta el chip en vez de mostrarlo vacío.
const MIN_FRECUENTES = 8

// Sin catálogo en memoria cada tecla es una consulta a la red: se espera a que el usuario pare.
// Con el catálogo local la respuesta es inmediata y no hace falta esperar.
const DEBOUNCE_BUSQUEDA_RED_MS = 300
// El stock sí es en vivo: se pide solo lo que falta o está viejo, y tras una pausa al escribir.
const STOCK_VIGENCIA_MS = 30_000
const STOCK_DEBOUNCE_MS = 250

// Las cantidades "vendible" son lo que el cajero puede vender de verdad (el indicador usa esas).
interface StockEnCache { tienda: number; almacen: number; tiendaVendible: number; almacenVendible: number; leidoEn: number }
const MAX_DELAY_ENTRADA_MS = 400
const DELAY_ENTRADA_PASO_MS = 50

export function ProductCatalog({ search, category, setCategory, desktopHeader }: { search: string; category: string; setCategory: (value: string) => void; desktopHeader?: (count: number) => ReactNode }) {
  const { channel, cart, addProduct, updateQuantity, removeItem, mode } = usePos()
  // Solo se agrega si el producto tiene alguna presentación habilitada para vender en tienda.
  const [avisoAgregar, setAvisoAgregar] = useState('')
  const agregar = async (product: Product) => {
    const permiso = mode === 'traslado' ? { ok: true as const } : await presentacionAlAgregar(product.id, 'tienda')
    if (!permiso.ok) { setAvisoAgregar(permiso.mensaje); return }
    setAvisoAgregar('')
    addProduct(product)
  }
  const query = search.trim().toLowerCase()
  const [brand, setBrand] = useState('')
  const [brandOptions, setBrandOptions] = useState<{ marcas: string[]; sinMarca: number }>({ marcas: [], sinMarca: 0 })
  useEffect(() => { void listBrands().then(setBrandOptions) }, [])

  // Supabase-sourced products, fetched async and debounced. Mock mode below keeps
  // the exact previous synchronous filtering behavior unchanged. Skipped entirely on
  // the Frecuentes chip: that data comes from listFrecuentes below instead.
  const [remoteProducts, setRemoteProducts] = useState<Product[]>([])
  const [searchStatus, setSearchStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [searchRetry, setSearchRetry] = useState(0)
  // Brief S2 — item 6: guardia por id de pedido, no solo un booleano `cancelled` —
  // protege contra respuestas que llegan fuera de orden (tipear rápido no debe hacer
  // "saltar" los resultados bajo el cursor con una respuesta vieja que llega tarde).
  const searchIdRef = useRef(0)
  useEffect(() => {
    if (!featureFlags.supabase || category === 'Frecuentes') return
    const requestId = ++searchIdRef.current
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marca la búsqueda como pendiente; los resultados anteriores se conservan en pantalla
    setSearchStatus('loading')
    const handle = setTimeout(() => {
      void productRepository.search({ query: search, active: true, page: { page: 1, pageSize: 60 } }).then((page) => { if (searchIdRef.current === requestId) { setRemoteProducts(page.items); setSearchStatus('ready') } }).catch(() => { if (searchIdRef.current === requestId) { setRemoteProducts([]); setSearchStatus('error') } })
    }, catalogoLocal.listo() ? 0 : DEBOUNCE_BUSQUEDA_RED_MS)
    return () => { clearTimeout(handle); searchIdRef.current += 1 }
  }, [search, category, searchRetry])

  // TAREA 2 (Tanda 3): los N productos más vendidos de los últimos 30 días — el único
  // chip real además de Todos. Se resuelve igual en ambos backends (mock también expone
  // listFrecuentes, ver su doc comment sobre qué aproxima ahí).
  // Patch (2026-08-05): se carga siempre al montar (no solo al seleccionar el chip),
  // porque hace falta saber el tamaño del ranking para decidir si el chip se muestra.
  const [frecuentes, setFrecuentes] = useState<Product[]>([])
  useEffect(() => {
    let cancelled = false
    void listFrecuentes().then((items) => { if (!cancelled) setFrecuentes(items) })
    return () => { cancelled = true }
  }, [])
  const categoriasVisibles = frecuentes.length >= MIN_FRECUENTES ? CATEGORIAS : CATEGORIAS.filter((item) => item !== 'Frecuentes')

  // TAREA 1: stockTienda/stockAlmacen vienen en 0 fijo desde rowToProduct (Supabase
  // no llena stock ahí, para no cargar stock_actual entero por cada producto listado).
  // Se resuelve acá, en un solo batch por lo que esté visible (página de grilla o
  // Frecuentes) — mientras carga, la píldora muestra "—" en vez de un 0 falso.
  // Los resultados cambian con cada tecla: el stock se guarda por producto mientras viva el
  // componente y solo se piden los ids que faltan o tienen más de 30 s.
  const [stockByProduct, setStockByProduct] = useState<Map<number, StockEnCache>>(new Map())
  const stockCacheRef = useRef<Map<number, StockEnCache>>(new Map())
  const montadoRef = useRef(true)
  useEffect(() => { montadoRef.current = true; return () => { montadoRef.current = false } }, [])
  useEffect(() => {
    if (!featureFlags.supabase) return
    const activeItems = category === 'Frecuentes' ? frecuentes : remoteProducts
    if (!activeItems.length) return
    const handle = setTimeout(() => {
      const ahora = Date.now()
      const faltantes = activeItems.map((product) => product.id).filter((id) => {
        const guardado = stockCacheRef.current.get(id)
        return !guardado || ahora - guardado.leidoEn > STOCK_VIGENCIA_MS
      })
      if (!faltantes.length) return
      void getStockBySucursalBatch(faltantes)
        .then((stock) => {
          if (!montadoRef.current) return
          const leidoEn = Date.now()
          const siguiente = new Map(stockCacheRef.current)
          stock.forEach((entry, id) => siguiente.set(id, { tienda: entry.tienda, almacen: entry.almacen, tiendaVendible: entry.tiendaVendible, almacenVendible: entry.almacenVendible, leidoEn }))
          stockCacheRef.current = siguiente
          setStockByProduct(siguiente)
        })
        .catch(() => undefined)
    }, STOCK_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [remoteProducts, frecuentes, category])

  // Brand ANDs with search + category (all three combined), never a replacement for
  // either. `descripcion` doubles as `marca` on the Supabase adapter's mapped Product
  // shape (see rowToProduct) — mock mode has no marca concept, so the brand filter is
  // effectively a no-op there (brandOptions.marcas is always empty in mock mode).
  const matchesBrand = (product: Product) => {
    if (!brand) return true
    if (brand === SIN_MARCA) return !product.descripcion
    return product.descripcion === brand
  }

  // Frecuentes y modo mock filtran texto en el cliente (listFrecuentes no toma query,
  // y el mock nunca llamó a productRepository.search); el resto ya viene filtrado por
  // texto del lado del servidor en productRepository.search.
  const matchesQuery = (product: Product) => matchesProductQuery(product, query)
  const sourceItems = category === 'Frecuentes' ? frecuentes : featureFlags.supabase ? remoteProducts : products
  const needsClientTextFilter = category === 'Frecuentes' || !featureFlags.supabase
  const filtered = sourceItems.filter((product) => matchesBrand(product) && (!needsClientTextFilter || matchesQuery(product)))

  // Indicador de stock: solo informa, nunca bloquea. Sin dato (cargando o producto sin entrada)
  // no hay estado: tarjeta neutra, nunca se pinta rojo por falta de datos.
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoStock | null>(null)
  const stockVendible = (product: Product): { tienda: number; almacen: number } | null => {
    if (!featureFlags.supabase) return { tienda: product.stockTienda, almacen: product.stockAlmacen }
    const entrada = stockByProduct.get(product.id)
    return entrada ? { tienda: entrada.tiendaVendible, almacen: entrada.almacenVendible } : null
  }
  const estadoDe = (product: Product): EstadoStock | null => {
    const stock = stockVendible(product)
    return stock ? estadoStock(stock.tienda, stock.almacen) : null
  }
  const stockCargando = filtered.some((product) => stockVendible(product) === null)
  const conteos = Object.fromEntries(ESTADOS_STOCK.map((e) => [e, 0])) as Record<EstadoStock, number>
  filtered.forEach((product) => { const e = estadoDe(product); if (e) conteos[e] += 1 })
  const visibles = estadoFiltro ? filtered.filter((product) => estadoDe(product) === estadoFiltro) : filtered
  // Brief S2 — item 3: agrupar por familia cuando hay una búsqueda activa (el caso "goma
  // eva" es justamente eso: escribís y las variantes de un mismo artículo aparecen
  // dispersas). Sin búsqueda (catálogo completo) agrupar no aporta — la mayoría de los
  // 1518 productos activos no tiene familia_id, así que un solo balde "Otros" no dice nada.
  const grupos = query ? agruparPorFamilia(visibles) : [{ key: '__todo__', nombre: '', productos: visibles }]
  const quitarDelCarrito = (item: { id: number; cantidad: number }) => { if (item.cantidad <= 1) removeItem(item.id); else updateQuantity(item.id, item.cantidad - 1) }
  // Dato de producción (Ness, 2026-08-18): de 1.518 productos activos, solo 472 tienen
  // familia_id — los 1.046 restantes ("sin familia") son la MAYORÍA, no la excepción. La
  // agrupación es correcta, pero mostrarla expandida por default dejaría ese balde
  // dominando visualmente cualquier búsqueda. Colapsado por default, con encabezado
  // neutro y conteo — un click lo despliega si hace falta.
  const [mostrarSinFamilia, setMostrarSinFamilia] = useState(false)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- resetea el colapso cada vez que cambia la búsqueda, no un fetch que difiera
  useEffect(() => { setMostrarSinFamilia(false) }, [query])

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
