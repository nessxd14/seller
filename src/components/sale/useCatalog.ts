import { presentacionAlAgregar } from '../../lib/presentacionAlAgregar'
import { useEffect, useRef, useState } from 'react'
import { products } from '../../data/products'
import { usePos } from '../../context/PosContext'
import { productRepository, listBrands, getStockBySucursalBatch, listFrecuentes } from '../../infrastructure/services'
import { featureFlags } from '../../config/featureFlags'
import { catalogoLocal } from '../../infrastructure/supabase/CatalogoLocal.supabase'
import type { Product } from '../../types'
import { agruparPorFamilia } from '../../domain/catalog/agruparPorFamilia'
import { ESTADOS_STOCK, estadoStock, type EstadoStock } from '../../domain/sales/stockIndicator'
import { matchesProductQuery } from '../../domain/catalog/productSearch'


// TAREA 6: not the literal string 'Sin marca' as a filter VALUE colliding with a
// real brand — a sentinel that can never equal a real `marca` value.
export const SIN_MARCA = '__sin_marca__'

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
export const MAX_DELAY_ENTRADA_MS = 400
export const DELAY_ENTRADA_PASO_MS = 50

/** Reglas del catálogo de Venta: búsqueda, frecuentes, marca, stock y agregado. Las comparten el catálogo anterior y el del kit. */
export function useCatalog(search: string, category: string) {
  const { channel, cart, addProduct, updateQuantity, removeItem, mode, updateItem } = usePos()
  // Solo se agrega si el producto tiene alguna presentación habilitada para vender en tienda.
  const [avisoAgregar, setAvisoAgregar] = useState('')
  /** `almacen`: la línea queda marcada como VTD (se pide a almacén al cobrar). */
  const agregar = async (product: Product, origen: 'tienda' | 'almacen' = 'tienda') => {
    const permiso = mode === 'traslado' ? { ok: true as const } : await presentacionAlAgregar(product.id, 'tienda')
    if (!permiso.ok) { setAvisoAgregar(permiso.mensaje); return }
    setAvisoAgregar('')
    addProduct(product)
    if (origen === 'almacen' && mode === 'venta') updateItem(product.id, { ubicacion: 'Almacén', origenManual: true })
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

  return { channel, cart, addProduct, updateQuantity, removeItem, mode, avisoAgregar, setAvisoAgregar, agregar, query, brand, setBrand, brandOptions, setBrandOptions, remoteProducts, setRemoteProducts, searchStatus, setSearchStatus, searchRetry, setSearchRetry, searchIdRef, frecuentes, setFrecuentes, categoriasVisibles, stockByProduct, setStockByProduct, stockCacheRef, montadoRef, matchesBrand, matchesQuery, sourceItems, needsClientTextFilter, filtered, estadoFiltro, setEstadoFiltro, stockVendible, estadoDe, stockCargando, conteos, visibles, grupos, quitarDelCarrito, mostrarSinFamilia, setMostrarSinFamilia }
}
