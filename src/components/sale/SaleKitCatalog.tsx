import { useRef, useState } from 'react'
import { Info, LoaderCircle, Maximize2, PackageOpen, RotateCcw } from 'lucide-react'
import { Button, CatalogGroupHeading, CatalogRow, CartMessage, EmptyState, PrefixSelect, ProductCard, SelectField, type CatalogPanelProps, type StockFilter } from '../../ui'
import { usePos } from '../../context/PosContext'
import { featureFlags } from '../../config/featureFlags'
import type { Product, SalesChannel } from '../../types'
import type { TransferMotivo } from '../../application/shared/models'
import { agruparPorFamilia, esGrupoSinFamilia } from '../../domain/catalog/agruparPorFamilia'
import { isExactProductCode } from '../../domain/catalog/productSearch'
import { SUCURSAL_ALMACEN_ID } from '../../infrastructure/supabase/mappers'
import { ProductInfoPopover } from '../ProductInfoPopover'
import { ProductImageViewer } from '../ProductVisual'
import { useCatalog, SIN_MARCA } from './useCatalog'
import { matchesStockFilter, toCartMode, toCatalogProduct } from './saleKitMappers'

const MOTIVOS: Array<{ value: TransferMotivo; label: string }> = [
  { value: 'REPOSICION', label: 'Reposición' }, { value: 'VENTA_DIRECTA', label: 'Venta directa' }, { value: 'DEVOLUCION', label: 'Devolución' },
]

/** Arma las props del catálogo del kit a partir de las mismas reglas que el catálogo anterior. */
export function useSaleKitCatalog(search: string, setSearch: (value: string) => void, category: string, setCategory: (value: string) => void) {
  const { mode, setChannel, trasladoMotivo, setTrasladoMotivo, trasladoOrigenId } = usePos()
  const catalog = useCatalog(search, category)
  const { channel, cart, query, filtered, stockVendible, estadoDe, stockCargando, brand, setBrand, brandOptions } = catalog
  const [stockFilter, setStockFilter] = useState<StockFilter>('')
  const [imagen, setImagen] = useState<Product | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const shown = filtered.filter((product) => matchesStockFilter(estadoDe(product), stockFilter))
  const grupos = query ? agruparPorFamilia(shown) : [{ key: '__todo__', nombre: '', productos: shown }]
  const buscando = featureFlags.supabase && category !== 'Frecuentes'
  const cartMode = toCartMode(mode)

  const vtdPorLinea = featureFlags.ventaDirectaAlmacen && channel === 'retail' && mode === 'venta'
  const card = (product: Product, index: number) => {
    const imageUrl = product.imagenUrl ?? product.imagenMiniaturaUrl
    const line = cart.find((item) => item.id === product.id && !item.isCustomItem)
    const enAlmacen = vtdPorLinea && line?.ubicacion === 'Almacén'
    return <ProductCard key={product.id} mode={cartMode} index={index}
      product={toCatalogProduct(product, {
        mode, channel, stock: stockVendible(product),
        inCart: enAlmacen ? undefined : line?.cantidad,
        inVtd: enAlmacen ? line?.cantidad : undefined,
        trasladoDesdeAlmacen: trasladoOrigenId === SUCURSAL_ALMACEN_ID,
        vtdPorLinea,
      })}
      onAdd={(_id, origin) => void catalog.agregar(product, origin === 'warehouse' && mode === 'venta' ? 'almacen' : 'tienda')}
      corner={<>
        <ProductInfoPopover product={product} trigger={(abrir) => <Button size="sm" iconOnly icon={Info} aria-label={`Más información sobre ${product.nombre}`} onClick={abrir} />} />
        {imageUrl && <Button size="sm" iconOnly icon={Maximize2} title="Agrandar imagen" aria-label={`Agrandar imagen de ${product.nombre}`} onClick={() => setImagen(product)} />}
      </>} />
  }

  const results = buscando && catalog.searchStatus === 'loading' && !catalog.remoteProducts.length
    ? <CatalogRow><div role="status"><EmptyState icon={LoaderCircle} title="Buscando productos…" description="Un momento." /></div></CatalogRow>
    : buscando && catalog.searchStatus === 'error'
      ? <CatalogRow><div role="alert"><EmptyState icon={PackageOpen} title="No se pudo cargar el catálogo" description="Revisa la conexión."
          action={<Button icon={RotateCcw} onClick={() => catalog.setSearchRetry((n) => n + 1)}>Reintentar</Button>} /></div></CatalogRow>
      : shown.length
        ? grupos.map((grupo) => {
            const sinFamilia = esGrupoSinFamilia(grupo.key)
            if (sinFamilia && !catalog.mostrarSinFamilia && grupo.productos.length > 8 && !grupo.productos.some((product) => isExactProductCode(product, query))) {
              return <CatalogRow key={grupo.key}><Button variant="ghost" onClick={() => catalog.setMostrarSinFamilia(true)}>Otros productos (sin familia asignada) · {grupo.productos.length}</Button></CatalogRow>
            }
            return [
              sinFamilia
                ? <CatalogGroupHeading key={`h-${grupo.key}`}>Otros productos (sin familia asignada) · {grupo.productos.length}</CatalogGroupHeading>
                : grupo.nombre ? <CatalogGroupHeading key={`h-${grupo.key}`}>{grupo.nombre}</CatalogGroupHeading> : null,
              ...grupo.productos.map((product, i) => card(product, i)),
            ]
          })
        : <CatalogRow><EmptyState icon={PackageOpen} title="No encontramos productos" description="Prueba con otro nombre, código o disponibilidad."
            action={<Button icon={RotateCcw} onClick={() => { setSearch(''); setBrand(''); setStockFilter(''); setCategory('Todos') }}>Limpiar filtros</Button>} /></CatalogRow>

  const props: CatalogPanelProps = {
    mode: cartMode,
    products: [],
    count: shown.length,
    search,
    onSearch: setSearch,
    searchProps: {
      'data-pos-search': '',
      onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault(); setSearch(''); event.currentTarget.blur() } },
    },
    onScan: () => searchRef.current?.focus(),
    tab: category === 'Frecuentes' ? 'frequent' : 'all',
    onTab: (tab) => setCategory(tab === 'frequent' ? 'Frecuentes' : 'Todos'),
    hideFrequent: !catalog.categoriasVisibles.includes('Frecuentes'),
    stockFilter,
    onStockFilter: setStockFilter,
    stockFilterDisabled: stockCargando,
    priceChannel: channel,
    onPriceChannel: (next: SalesChannel) => setChannel(next),
    priceControl: mode === 'traslado'
      ? <PrefixSelect prefix="Motivo" aria-label="Motivo del traslado" options={MOTIVOS} value={trasladoMotivo} onChange={(e) => setTrasladoMotivo(e.target.value as TransferMotivo)} />
      : undefined,
    filtersExtra: (brandOptions.marcas.length > 0 || brandOptions.sinMarca > 0)
      ? <SelectField autoWidth aria-label="Filtrar por marca" value={brand} onChange={(e) => setBrand(e.target.value)} options={[
          { value: '', label: 'Todas las marcas' },
          ...brandOptions.marcas.map((marca) => ({ value: marca, label: marca })),
          ...(brandOptions.sinMarca > 0 ? [{ value: SIN_MARCA, label: 'Sin marca' }] : []),
        ]} />
      : undefined,
    onAdd: () => {},
    onClearFilters: () => {},
    body: <>
      {catalog.avisoAgregar && <CatalogRow><CartMessage tone="error" role="alert">{catalog.avisoAgregar}</CartMessage></CatalogRow>}
      {results}
    </>,
  }

  const viewer = imagen && <ProductImageViewer url={(imagen.imagenUrl ?? imagen.imagenMiniaturaUrl) as string} name={imagen.nombre} onClose={() => setImagen(null)} />

  return { props, searchRef, viewer }
}
