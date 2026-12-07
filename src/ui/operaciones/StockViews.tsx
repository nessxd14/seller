import { useState } from 'react'
import { ArrowLeftRight, Boxes, CircleCheck, LayoutGrid, Package, PackageX, Store, TriangleAlert, Warehouse, X } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState, TotalBand } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Dialog } from '../primitives/Dialog'
import { Segmented, SelectField, type Option } from '../primitives/Inputs'
import { money, plural } from '../format'
import { DataTable, EndCell, KeyValues, Kpi, KpiRow, ProductCell, RowChevron, TableList, TrayLayout, TrayPanel } from '../shared/Tray'
import { STOCK_STATE, type PriceHistoryEntry, type StockProduct, type StockState } from './types'
import s from './Operaciones.module.css'

const CHANNEL_LABEL = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' } as const

function Availability({ p }: { p: StockProduct }) {
  return <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
    <Badge dot compact tone={p.shop ? 'green' : 'neutral'}>Tienda {p.shop}</Badge>
    <Badge dot compact tone={p.warehouse ? 'blue' : 'neutral'}>Almacén {p.warehouse}</Badge>
  </span>
}

/* ============================ Productos ============================ */
export interface ProductosViewProps {
  products: StockProduct[]
  search: string
  onSearch: (v: string) => void
  availability: string
  onAvailability: (v: string) => void
  availabilityOptions: Option[]
  onOpen: (id: string) => void
}
export function ProductosView(p: ProductosViewProps) {
  return (
    <>
      <PageHeader title="Productos" description="Compara precios por canal y consulta las existencias por ubicación." />
      <TrayPanel title="Catálogo" icon={LayoutGrid} count={plural(p.products.length, 'producto')}
        search={{ value: p.search, onChange: p.onSearch, placeholder: 'Nombre, SKU o código de barras' }}
        filters={<><span style={{ flex: 1 }} /><SelectField autoWidth aria-label="Disponibilidad" options={p.availabilityOptions} value={p.availability} onChange={(e) => p.onAvailability(e.target.value)} /></>}>
        <TableList label="Catálogo de productos" rows={p.products} rowKey={(r) => r.id} onSelect={(r) => p.onOpen(r.id)} rowLabel={(r) => `Abrir ficha de ${r.name}`}
          template="minmax(0,2.2fr) repeat(4, minmax(70px,.8fr)) minmax(150px,1.3fr) 16px"
          columns={[{ label: 'Producto' }, { label: 'Retail', hideSm: true }, { label: 'Mayoreo', hideSm: true }, { label: 'Institucional', hideSm: true }, { label: 'Corporativo', hideSm: true }, { label: 'Disponibilidad' }, { label: '' }]}
          cells={(r) => [<ProductCell name={r.name} subtitle={`${r.sku} · ${r.detail}`} imageUrl={r.imageUrl} />,
            <span className="sx-num">{money(r.prices.retail)}</span>, <span className="sx-num">{money(r.prices.mayoreo)}</span>,
            <span className="sx-num">{money(r.prices.institucional)}</span>, <span className="sx-num">{money(r.prices.corporativo)}</span>,
            <Availability p={r} />, <RowChevron />]}
          empty={<EmptyState icon={Package} title="Sin productos para esta búsqueda" />} />
      </TrayPanel>
    </>
  )
}

/** Ficha del producto con pestañas Información general / Historial de precios. */
export function ProductSheetDialog({ product, history, onClose }: { product?: StockProduct; history: PriceHistoryEntry[]; onClose: () => void }) {
  const [tab, setTab] = useState<'info' | 'history'>('info')
  return (
    <Dialog open={Boolean(product)} onClose={() => { setTab('info'); onClose() }} title="Ficha del producto" subtitle="Precios y existencias" icon={Package}
      footer={<Button size="lg" icon={X} onClick={() => { setTab('info'); onClose() }}>Cerrar ficha</Button>}>
      {product && <>
        <div className={s.sheetHead}>{product.imageUrl ? <img src={product.imageUrl} alt="" /> : <span className={s.ph} />}<div><strong>{product.name}</strong><small>{product.detail}</small></div></div>
        <Segmented label="Vista de la ficha" value={tab} onChange={setTab} items={[{ key: 'info', label: 'Información general' }, { key: 'history', label: 'Historial de precios' }]} />
        {tab === 'info' ? (
          <div className={s.sheetGrid}>
            <div><h4>Precios por canal</h4>
              <dl className={s.prices}>{(Object.keys(CHANNEL_LABEL) as Array<keyof typeof CHANNEL_LABEL>).map((k) => <div key={k}><dt>{CHANNEL_LABEL[k]}</dt><dd className="sx-num">{money(product.prices[k])}</dd></div>)}</dl></div>
            <div style={{ display: 'grid', gap: 10 }}>
              <div><h4>Disponibilidad</h4><KeyValues rows={[['Tienda', String(product.shop)], ['Almacén Central', String(product.warehouse)]]} /></div>
              <div><h4>Identificación</h4><KeyValues rows={[['SKU', product.sku], ['Código de barras', product.barcode]]} /></div>
            </div>
          </div>
        ) : history.length ? (
          <DataTable label="Historial de precios" rows={history} rowKey={(r) => r.date + r.channel}
            columns={[{ label: 'Fecha', cell: (r) => r.date }, { label: 'Canal', cell: (r) => r.channel }, { label: 'Antes', numeric: true, cell: (r) => money(r.from) },
              { label: 'Ahora', numeric: true, strong: true, cell: (r) => money(r.to) }, { label: 'Cambió', cell: (r) => r.by }]} />
        ) : <EmptyState icon={Package} title="Sin cambios de precio" />}
      </>}
    </Dialog>
  )
}

/* ============================ Inventario ============================ */
export type InventoryFilter = 'all' | 'low' | 'out'
export interface InventarioViewProps {
  products: Array<StockProduct & { state: StockState }>
  totals: { units: number; withStock: number; low: number; lowRange: string; out: number }
  search: string
  onSearch: (v: string) => void
  location: string
  onLocation: (v: string) => void
  locationOptions: Option[]
  filter: InventoryFilter
  onFilter: (f: InventoryFilter) => void
  selectedId?: string
  onSelect: (id: string) => void
  onGoTransfers: () => void
}
export function InventarioView(p: InventarioViewProps) {
  const sel = p.products.find((x) => x.id === p.selectedId)
  const total = sel ? sel.shop + sel.warehouse : 0
  return (
    <>
      <PageHeader title="Inventario" description="Consulta cuánto hay en Tienda y Almacén Central."
        actions={<Button size="lg" icon={ArrowLeftRight} onClick={p.onGoTransfers}>Ir a Traslados</Button>} />
      <KpiRow>
        <Kpi dark icon={Boxes} label="Unidades disponibles" value={p.totals.units} note="Todas las ubicaciones" />
        <Kpi icon={CircleCheck} label="Productos con stock" value={p.totals.withStock} />
        <Kpi icon={TriangleAlert} label="Stock bajo" value={p.totals.low} note={p.totals.lowRange} />
        <Kpi icon={PackageX} label="Sin stock" value={p.totals.out} />
      </KpiRow>
      <TrayLayout variant="wide" side={
        <TrayPanel title="Detalle de stock" headExtra={sel && <Badge dot tone={STOCK_STATE[sel.state].tone}>{STOCK_STATE[sel.state].label}</Badge>}>
          {sel ? (
            <div className={s.stockDetail}>
              <ProductCell name={sel.name} subtitle={`${sel.sku} · ${sel.detail}`} imageUrl={sel.imageUrl} />
              <TotalBand label="Total disponible" value={String(total)} />
              <h4>Por ubicación</h4>
              {([['Tienda', sel.shop, Store], ['Almacén Central', sel.warehouse, Warehouse]] as const).map(([label, n, Icon]) => (
                <div key={label} className={s.place}>
                  <div><span><Icon aria-hidden />{label}</span><strong className="sx-num">{n}</strong></div>
                  <div style={{ height: 4, borderRadius: 4, background: '#e8eef7' }} aria-hidden><i style={{ display: 'block', height: 4, borderRadius: 4, width: `${total ? (n / total) * 100 : 0}%`, background: 'var(--sx-blue)' }} /></div>
                </div>
              ))}
              <KeyValues rows={[['Código de barras', sel.barcode]]} />
            </div>
          ) : <EmptyState icon={Package} title="Elige un producto" />}
        </TrayPanel>
      }>
        <TrayPanel title="Disponibilidad por producto" count={plural(p.products.length, 'producto')}
          search={{ value: p.search, onChange: p.onSearch, placeholder: 'Nombre, SKU o código de barras' }} fillSearch
          filters={<SelectField autoWidth aria-label="Ubicación" options={p.locationOptions} value={p.location} onChange={(e) => p.onLocation(e.target.value)} />}>
          <div style={{ padding: '10px 12px 0' }}>
            <Segmented size="sm" label="Estado de stock" value={p.filter} onChange={p.onFilter} items={[{ key: 'all', label: 'Todos' }, { key: 'low', label: 'Stock bajo' }, { key: 'out', label: 'Sin stock' }]} />
          </div>
          <TableList label="Stock por producto" rows={p.products} rowKey={(r) => r.id} selectedKey={p.selectedId} onSelect={(r) => p.onSelect(r.id)}
            template="minmax(0,2.4fr) 60px 70px 60px 110px 16px"
            columns={[{ label: 'Producto' }, { label: 'Tienda', align: 'end', hideSm: true }, { label: 'Almacén', align: 'end', hideSm: true }, { label: 'Total', align: 'end' }, { label: 'Estado', hideSm: true }, { label: '' }]}
            cells={(r) => [<ProductCell name={r.name} subtitle={r.sku} imageUrl={r.imageUrl} />, <span className="sx-num">{r.shop}</span>, <span className="sx-num">{r.warehouse}</span>,
              <EndCell value={r.shop + r.warehouse} />, <Badge dot compact tone={STOCK_STATE[r.state].tone}>{STOCK_STATE[r.state].label}</Badge>, <RowChevron />]}
            empty={<EmptyState icon={Package} title="Sin productos para este filtro" />} />
        </TrayPanel>
      </TrayLayout>
    </>
  )
}
