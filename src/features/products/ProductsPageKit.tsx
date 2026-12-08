import { Package } from 'lucide-react'
import { lazy, Suspense, type ComponentProps } from 'react'
import { LegacyBlock } from '../../components/LegacyBlock'
import { featureFlags } from '../../config/featureFlags'
import { Button, EmptyState, Notice } from '../../ui'
import { ProductosView, ProductSheetDialog } from '../../ui/operaciones/StockViews'
import { KeyValues, Pager } from '../../ui/shared/Tray'
import { notasDePrecio, toStockProduct } from './productosKitMappers'
import { locationLabel } from './productStockLabels'
import { ProductsPage, type BandejaProductos } from './ProductsPage'

// El historial de precios trae la librería de gráficos: solo se carga al abrir esa pestaña.
const PreciosTab = lazy(() => import('./PreciosTab').then((m) => ({ default: m.PreciosTab })))

const opcionesDisponibilidad = [
  { value: '', label: 'Toda la disponibilidad' },
  { value: 'tienda', label: 'Disponible en tienda' },
  { value: 'almacen', label: 'Solo almacén' },
  { value: 'sin_stock', label: 'Sin stock' },
]
const num = (value: number) => value.toLocaleString('es-BO')

function Disponibilidad({ b }: { b: BandejaProductos }) {
  if (b.cargandoStock) return <p role="status">Cargando stock</p>
  if (!b.stock) return <p role="status">No se pudo consultar la disponibilidad. <Button size="sm" onClick={() => { if (b.ficha) b.abrir(b.ficha) }}>Reintentar</Button></p>
  return <>
    <KeyValues rows={[['Saldo disponible', num(b.stock.saldoDisponible)], ...b.stock.onHand.map((row): [string, string] => [locationLabel(row), num(row.cantidadBase)])]} />
    {!b.stock.onHand.length && <p>Sin stock registrado</p>}
  </>
}

function BandejaKit({ bandeja: b }: { bandeja: BandejaProductos }) {
  const listo = b.estado === 'ready'
  const consultando = Boolean(b.filtroStock) && b.productos.length > 0 && !b.consulta
  const filas = listo && !consultando ? b.visibles : []
  const titulo = b.estado === 'loading' ? 'Cargando productos'
    : b.estado === 'error' ? 'No se pudieron cargar los productos'
      : consultando ? 'Consultando disponibilidad'
        : b.consulta?.error ? 'Disponibilidad sin verificar' : 'No hay productos para esta búsqueda'
  const ficha = b.ficha

  return <>
    <ProductosView
      products={filas.map((product) => toStockProduct(product, b.consulta?.datos?.get(product.id), b.consulta?.error))}
      search={b.query}
      onSearch={b.setQuery}
      onSearchSubmit={b.buscarYa}
      availability={b.filtroStock}
      onAvailability={b.setFiltroStock}
      availabilityOptions={opcionesDisponibilidad}
      onOpen={(id) => { const product = filas.find((item) => String(item.id) === id); if (product) b.abrir(product) }}
      count={!listo ? '' : b.filtroStock ? `${filas.length} en esta página` : `${b.total} ${b.total === 1 ? 'producto' : 'productos'}`}
      notice={listo && b.consulta?.error ? <Notice tone="amber"><span role="alert">No se pudo consultar la disponibilidad.</span> <Button size="sm" onClick={b.reintentarDisponibilidad}>Reintentar</Button></Notice> : undefined}
      emptyState={<EmptyState icon={Package} title={titulo} />}
      footer={listo && b.total > 0 ? <Pager page={b.pagina} pages={b.paginas} onPage={b.irAPagina} /> : undefined}
    />
    {ficha && <ProductSheetDialog
      key={ficha.id}
      product={toStockProduct(ficha, b.consulta?.datos?.get(ficha.id), b.consulta?.error)}
      history={[]}
      onClose={b.cerrarFicha}
      hideHistory={!featureFlags.supabase}
      historyContent={<LegacyBlock bare>
        <Suspense fallback={<p role="status">Cargando gráfico de precios</p>}><PreciosTab productId={ficha.id} productName={ficha.nombre} /></Suspense>
      </LegacyBlock>}
      priceNotes={notasDePrecio(ficha)}
      availability={<Disponibilidad b={b} />}
      identification={[['SKU', ficha.sku || 'Sin código'], ['Código de barras', ficha.codigoBarra || 'No registrado'], ['Marca / categoría', ficha.categoria || 'No registrada']]}
    />}
  </>
}

/** Productos con las vistas del kit de interfaz; la búsqueda y las consultas siguen en ProductsPage. */
export function ProductsPageKit(props: Omit<ComponentProps<typeof ProductsPage>, 'Bandeja'>) {
  return <ProductsPage {...props} Bandeja={BandejaKit} />
}
