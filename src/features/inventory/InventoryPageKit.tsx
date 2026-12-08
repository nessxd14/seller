import { Package } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Button, EmptyState, Notice, TotalBand } from '../../ui'
import { InventarioView, type InventoryFilter } from '../../ui/operaciones/StockViews'
import { KeyValues, LineItems, Pager, SectionTitle } from '../../ui/shared/Tray'
import { cantidad, toInventoryRow } from './inventarioKitMappers'
import { InventoryPage, type BandejaInventario } from './InventoryPage'

const opcionesUbicacion = [
  { value: 'todas', label: 'Todas las ubicaciones' },
  { value: 'tienda', label: 'Tienda con stock' },
  { value: 'almacen', label: 'Almacén con stock' },
]
const filtros = { all: 'all', 'low-stock': 'low', 'no-stock': 'out' } as const
const estados = { all: 'all', low: 'low-stock', out: 'no-stock' } as const

function Detalle({ b }: { b: BandejaInventario }) {
  const fila = b.seleccionada
  if (!fila) return null
  const detalle = b.detalle
  return <>
    <TotalBand label="Saldo disponible" value={detalle ? cantidad(detalle.saldoDisponible) : '—'} />
    {fila.stock?.hasSucursalSplit && <KeyValues rows={[['Tienda', cantidad(fila.stock.tienda)], ['Almacén Central', cantidad(fila.stock.almacen)]]} />}
    {detalle === undefined ? <p role="status">Consultando ubicaciones…</p> : detalle === null ? <p role="alert">No se pudo cargar el detalle de stock.</p> : <>
      <SectionTitle>Por ubicación</SectionTitle>
      {detalle.onHand.length ? <LineItems label="Stock por ubicación" items={detalle.onHand.map((row) => ({
        key: String(row.ubicacionId), name: b.nombreUbicacion(row),
        detail: `Ubicación ${row.ubicacionId}${row.excluyeDisponible ? ' · Fuera del disponible' : ''}`, amount: cantidad(row.cantidadBase),
      }))} /> : <p>Sin stock registrado.</p>}
    </>}
    {fila.product.codigoBarra && <KeyValues rows={[['Código de barras', fila.product.codigoBarra]]} />}
  </>
}

function BandejaKit({ bandeja: b }: { bandeja: BandejaInventario }) {
  const listo = b.estado === 'ready'
  const filtrado = b.ubicacion !== 'todas' || b.filtro !== 'all'
  const consultando = filtrado && b.consultandoStock
  const filas = listo && !consultando ? b.filas : []
  const titulo = b.estado === 'loading' ? 'Cargando productos'
    : b.estado === 'error' ? 'No se pudieron cargar los productos'
      : consultando ? 'Consultando stock'
        : b.errorStock ? 'Stock sin verificar' : 'No hay productos para esta vista'
  const resumen = (valor: number) => b.resumen ? cantidad(valor) : '—'

  return <InventarioView
    products={filas.map((fila) => toInventoryRow(fila, b.errorStock))}
    totals={{
      units: resumen(b.resumen?.unidades ?? 0), withStock: resumen(b.resumen?.conStock ?? 0),
      low: resumen(b.resumen?.bajo ?? 0), lowRange: `Menos de ${b.umbralBajo}`, out: resumen(b.resumen?.sinStock ?? 0),
    }}
    unitsLabel="Unidades en esta página"
    unitsNote="Todas las ubicaciones"
    search={b.query}
    onSearch={b.setQuery}
    onSearchSubmit={b.buscarYa}
    location={b.ubicacion}
    onLocation={(value) => b.setUbicacion(value as BandejaInventario['ubicacion'])}
    locationOptions={opcionesUbicacion}
    filter={filtros[b.filtro]}
    onFilter={(filter: InventoryFilter) => b.setFiltro(estados[filter])}
    selectedId={b.seleccionada ? String(b.seleccionada.id) : undefined}
    onSelect={(id) => b.seleccionar(Number(id))}
    onGoTransfers={b.irTraslados}
    count={listo ? `${filas.length} en esta página` : ''}
    notice={b.errorStock ? <Notice tone="amber"><span role="alert">No se pudo consultar el stock de esta página.</span> <Button size="sm" onClick={b.reintentarStock}>Reintentar</Button></Notice> : undefined}
    emptyState={<EmptyState icon={Package} title={titulo} />}
    footer={listo && b.total > 0 ? <Pager page={b.pagina} pages={b.paginas} onPage={b.irAPagina} /> : undefined}
    detailContent={<Detalle b={b} />}
  />
}

/** Inventario con las vistas del kit de interfaz; las consultas de stock siguen en InventoryPage. */
export function InventoryPageKit(props: Omit<ComponentProps<typeof InventoryPage>, 'Bandeja'>) {
  return <InventoryPage {...props} Bandeja={BandejaKit} />
}
