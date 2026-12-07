import { useMemo, useState } from 'react'
import { Banknote, Boxes, CircleCheck, ClipboardList, FilePenLine, FileText, LayoutGrid, Package, PackageX, ReceiptText, ShoppingBag, TriangleAlert, Wallet, X } from 'lucide-react'
import { InventarioView, ProductSheetDialog, ProductosView, type InventoryFilter } from '../operaciones/StockViews'
import { TrasladosView, TransferRequestDialog, type TransferFilter } from '../operaciones/TrasladosView'
import { ReportesView, type ReportChart, type ReportKpi, type ReportTab } from '../operaciones/ReportesView'
import { ConfiguracionView, type CompanyValue, type ConfigSection } from '../operaciones/ConfiguracionView'
import type { StockProduct, StockState, TransferRecord } from '../operaciones/types'
import type { DataColumn } from '../shared/Tray'
import { TextLink } from '../shared/Tray'
import { ConfirmDialog } from '../shared/Forms'
import { money } from '../format'
import { DEMO_PRODUCTS } from './data'
import type { ModuleKey } from '../shell/navigation'

interface DemoProps { notify: (m: string) => void; onGo: (m: ModuleKey) => void }
const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const matches = (q: string, ...f: Array<string | undefined>) => norm(f.join(' ')).includes(norm(q.trim()))

const STOCK: StockProduct[] = DEMO_PRODUCTS.map((p) => ({ id: p.id, name: p.name, sku: p.sku, detail: p.detail, barcode: p.code, imageUrl: p.imageUrl, prices: p.prices, shop: p.shop, warehouse: p.warehouse }))
const stateOf = (p: StockProduct): StockState => (p.shop + p.warehouse === 0 ? 'out' : p.shop + p.warehouse < 10 ? 'low' : 'ok')

/* ============================ Productos ============================ */
export function ProductosDemo() {
  const [search, setSearch] = useState('')
  const [availability, setAvailability] = useState('all')
  const [open, setOpen] = useState<string>()
  const shown = STOCK.filter((p) => matches(search, p.name, p.sku, p.barcode) &&
    (availability === 'all' || (availability === 'shop' ? p.shop > 0 : availability === 'warehouse' ? p.shop === 0 && p.warehouse > 0 : p.shop + p.warehouse === 0)))
  return (
    <>
      <ProductosView products={shown} search={search} onSearch={setSearch} availability={availability} onAvailability={setAvailability} onOpen={setOpen}
        availabilityOptions={[{ value: 'all', label: 'Toda la disponibilidad' }, { value: 'shop', label: 'Disponible en tienda' }, { value: 'warehouse', label: 'Solo almacén' }, { value: 'none', label: 'Sin stock' }]} />
      <ProductSheetDialog product={STOCK.find((p) => p.id === open)} onClose={() => setOpen(undefined)}
        history={open === 'PAP-CAR-75' ? [{ date: '2 dic 2026', channel: 'Retail', from: 5100, to: 5300, by: 'Ness' }, { date: '15 nov 2026', channel: 'Mayoreo', from: 4650, to: 4800, by: 'Ness' }] : []} />
    </>
  )
}

/* ============================ Inventario ============================ */
export function InventarioDemo({ onGo }: DemoProps) {
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('all')
  const [filter, setFilter] = useState<InventoryFilter>('all')
  const [selected, setSelected] = useState(STOCK[0].id)
  const rows = STOCK.map((p) => ({ ...p, state: stateOf(p) }))
  const shown = rows.filter((p) => matches(search, p.name, p.sku, p.barcode) && (filter === 'all' || p.state === filter) &&
    (location === 'all' || (location === 'shop' ? p.shop > 0 : p.warehouse > 0)))
  return (
    <InventarioView products={shown} search={search} onSearch={setSearch} location={location} onLocation={setLocation}
      locationOptions={[{ value: 'all', label: 'Todas las ubicaciones' }, { value: 'shop', label: 'Tienda' }, { value: 'warehouse', label: 'Almacén Central' }]}
      filter={filter} onFilter={setFilter} selectedId={selected} onSelect={setSelected} onGoTransfers={() => onGo('Traslados')}
      totals={{ units: rows.reduce((a, p) => a + p.shop + p.warehouse, 0), withStock: rows.filter((p) => p.state !== 'out').length, low: rows.filter((p) => p.state === 'low').length, lowRange: 'De 1 a 9 unidades', out: rows.filter((p) => p.state === 'out').length }} />
  )
}

/* ============================ Traslados ============================ */
const TRANSFERS: TransferRecord[] = [
  { id: 'TRA-2026-00448', reason: 'Reposición', subject: 'Reposición de útiles de mostrador', from: 'Almacén Central', to: 'Tienda', status: 'pending', note: 'Entregar en recepción de Tienda.',
    lines: [{ key: 'a', name: 'Cuaderno espiral A4', sku: 'CUA-A4-100', requested: 8, atOrigin: 92 }, { key: 'b', name: 'Papel bond carta', sku: 'PAP-CAR-75', requested: 4, atOrigin: 84 }, { key: 'c', name: 'Lápiz grafito HB', sku: 'LAP-HB-001', requested: 24, atOrigin: 120 }],
    timeline: [{ label: 'Solicitud registrada', at: '7 dic, 10:26 a. m.' }] },
  { id: 'TRA-2026-00447', reason: 'Venta directa', subject: 'Material para retiro en Tienda', from: 'Almacén Central', to: 'Tienda', status: 'transit',
    lines: [{ key: 'a', name: 'Pegamento escolar', sku: 'PEG-120', requested: 6, atOrigin: 38 }, { key: 'b', name: 'Marcador permanente negro', sku: 'MAR-PER-N', requested: 12, atOrigin: 43 }],
    timeline: [{ label: 'Solicitud registrada', at: '7 dic, 09:10 a. m.' }, { label: 'Salida registrada por Ivar', at: '7 dic, 09:32 a. m.' }] },
  { id: 'TRA-2026-00446', reason: 'Devolución', subject: 'Devolución de material al almacén', from: 'Tienda', to: 'Almacén Central', status: 'received',
    lines: [{ key: 'a', name: 'Papel bond carta', sku: 'PAP-CAR-75', requested: 2, atOrigin: 12 }, { key: 'b', name: 'Cuaderno espiral A4', sku: 'CUA-A4-100', requested: 5, atOrigin: 32 }],
    timeline: [{ label: 'Solicitud registrada', at: '6 dic, 05:40 p. m.' }, { label: 'Salida registrada', at: '6 dic, 05:52 p. m.' }, { label: 'Recepción confirmada', at: '6 dic, 06:10 p. m.' }] },
]
const LOCATIONS = [{ value: 'Almacén Central', label: 'Almacén Central' }, { value: 'Tienda', label: 'Tienda' }]

export function TrasladosDemo({ notify }: DemoProps) {
  const [records, setRecords] = useState(TRANSFERS)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<TransferFilter>('all')
  const [selected, setSelected] = useState(TRANSFERS[0].id)
  const [creating, setCreating] = useState(false)
  const [cancelId, setCancelId] = useState<string>()
  const shown = records.filter((r) => matches(search, r.id, r.subject, r.from, r.to, ...r.lines.map((l) => l.name)) &&
    (filter === 'all' || (filter === 'closed' ? r.status === 'received' || r.status === 'cancelled' : r.status === filter)))
  const stamp = () => new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date())
  return (
    <>
      <TrasladosView records={shown} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} selectedId={selected} onSelect={setSelected}
        onNew={() => setCreating(true)} onCancel={setCancelId}
        onAdvance={(id) => {
          setRecords(records.map((r) => (r.id !== id ? r : r.status === 'pending'
            ? { ...r, status: 'transit', timeline: [...r.timeline, { label: 'Salida registrada', at: stamp() }] }
            : { ...r, status: 'received', timeline: [...r.timeline, { label: 'Recepción confirmada', at: stamp() }] })))
          notify('Traslado actualizado.')
        }} />
      <TransferRequestDialog open={creating} onClose={() => setCreating(false)} locations={LOCATIONS}
        reasons={['Reposición', 'Venta directa', 'Devolución', 'Ajuste'].map((r) => ({ value: r, label: r }))}
        search={(q, from) => STOCK.filter((p) => matches(q, p.name, p.sku, p.barcode)).map((p) => ({ key: p.id, name: p.name, sku: p.sku, atOrigin: from === 'Tienda' ? p.shop : p.warehouse }))}
        onCreate={(d) => {
          const id = `TRA-2026-00${449 + records.length - 3}`
          setRecords([{ id, reason: d.reason, subject: d.subject, from: d.from, to: d.to, status: 'pending', note: d.note || undefined,
            lines: d.lines.map((l) => ({ key: l.key, name: l.name, sku: l.sku, requested: l.quantity, atOrigin: l.atOrigin })), timeline: [{ label: 'Solicitud registrada', at: stamp() }] }, ...records])
          setSelected(id); setCreating(false); notify('Solicitud creada.')
        }} />
      <ConfirmDialog open={Boolean(cancelId)} onClose={() => setCancelId(undefined)} icon={X} title="Cancelar solicitud" subtitle={cancelId}
        reasonLabel="Motivo" danger confirmLabel="Cancelar solicitud"
        onConfirm={() => { setRecords(records.map((r) => (r.id === cancelId ? { ...r, status: 'cancelled', timeline: [...r.timeline, { label: 'Solicitud cancelada', at: stamp() }] } : r))); setCancelId(undefined); notify('Solicitud cancelada.') }} />
    </>
  )
}

/* ============================ Reportes ============================ */
interface Row { id: string; c: Array<string | number | null> }
const SALES: Row[] = [
  ['VTA-2026-DEMO-148', '7 dic', 'Lucía', 'Librería El Estudiante', 'QR', 0, 46200], ['VTA-2026-DEMO-147', '7 dic', 'Rony', 'Mostrador', 'Efectivo', 0, 19150],
  ['VTA-2026-DEMO-146', '6 dic', 'Lucía', 'Colegio San José', 'Transferencia', 1500, 146100], ['VTA-2026-DEMO-145', '5 dic', 'Rony', 'Mostrador', 'Efectivo', 0, 3200],
  ['VTA-2026-DEMO-144', '4 dic', 'Rony', 'Papelería Trinidad', 'QR', 500, 36940], ['VTA-2026-DEMO-143', '3 dic', 'Lucía', 'Oficina Central', 'QR', 0, 35320],
  ['VTA-2026-DEMO-142', '2 dic', 'Rony', 'Mostrador', 'Efectivo', 1000, 4200], ['VTA-2026-DEMO-141', '1 dic', 'Lucía', 'Mostrador', 'Efectivo', 0, 69050],
].map((r) => ({ id: String(r[0]), c: r }))
const m = (n: number) => money(n)
const num = (n: number) => String(n)

export function ReportesDemo({ notify }: DemoProps) {
  const [tab, setTab] = useState<ReportTab>('sales')
  const [from, setFrom] = useState('2026-12-01')
  const [to, setTo] = useState('2026-12-07')
  const [page, setPage] = useState(1)
  const r = useMemo(() => build(tab, (id) => notify(`Detalle de ${id}.`)), [tab, notify])
  const pages = Math.max(1, Math.ceil(r.rows.length / 6))
  const current = Math.min(page, pages)
  return (
    <ReportesView tab={tab} onTab={(t) => { setTab(t); setPage(1) }} onExport={() => notify('CSV generado con el reporte visible.')}
      range={tab === 'reorder' || tab === 'valuation' ? undefined : { from, to, label: 'Del 1 dic al 7 dic', onFrom: setFrom, onTo: setTo }}
      kpis={r.kpis} charts={r.charts}
      table={{ title: r.title, columns: r.columns, rows: r.rows.slice((current - 1) * 6, current * 6), rowKey: (x) => x.id, total: r.rows.length, page: current, pages, onPage: setPage }} />
  )
}

function build(tab: ReportTab, open: (id: string) => void): { kpis: ReportKpi[]; charts: ReportChart[]; title: string; columns: DataColumn<Row>[]; rows: Row[] } {
  const col = (label: string, i: number, fmt: (v: never) => string = String, extra: Partial<DataColumn<Row>> = {}): DataColumn<Row> => ({ label, cell: (r) => fmt(r.c[i] as never), ...extra })
  const linkCol = (label: string): DataColumn<Row> => ({ label, cell: (r) => <TextLink onClick={() => open(String(r.c[0]))}>{r.c[0]}</TextLink> })
  if (tab === 'sales') return {
    kpis: [{ icon: Banknote, label: 'Total vendido', value: m(359160) }, { icon: ReceiptText, label: 'Operaciones', value: '8' }, { icon: ShoppingBag, label: 'Ticket promedio', value: m(44895) }, { icon: FileText, label: 'Descuentos', value: m(3000) }],
    charts: [{ title: 'Ventas por fecha', kind: 'columns', format: m, items: [['1 dic', 69050], ['2 dic', 4200], ['3 dic', 35320], ['4 dic', 36940], ['5 dic', 3200], ['6 dic', 146100], ['7 dic', 65350]].map(([label, value]) => ({ label: String(label), value: Number(value) })) },
      { title: 'Por canal', kind: 'ranks', format: m, items: [{ label: 'Institucional', value: 206900 }, { label: 'Mayoreo', value: 83140 }, { label: 'Corporativo', value: 35320 }, { label: 'Retail', value: 33800 }] }],
    title: 'Ventas', rows: SALES,
    columns: [linkCol('Venta'), col('Fecha', 1), col('Vendedor', 2), col('Cliente', 3), col('Método', 4), col('Descuento', 5, m, { numeric: true }), col('Total', 6, m, { numeric: true, strong: true })],
  }
  if (tab === 'products') {
    const rows = [['Cuaderno espiral A4', 'CUA-A4-100', 'Institucional', 70, 118175], ['Lápiz grafito HB', 'LAP-HB-001', 'Institucional', 50, 10330], ['Lápiz grafito HB', 'LAP-HB-001', 'Mayoreo', 36, 6840],
      ['Cuaderno espiral A4', 'CUA-A4-100', 'Mayoreo', 24, 39360], ['Papel bond carta', 'PAP-CAR-75', 'Institucional', 16, 78395], ['Cuaderno espiral A4', 'CUA-A4-100', 'Corporativo', 16, 28000],
      ['Papel bond carta', 'PAP-CAR-75', 'Retail', 11, 58300], ['Marcador permanente negro', 'MAR-PER-N', 'Mayoreo', 17, 9180], ['Pegamento escolar', 'PEG-120', 'Retail', 15, 12750],
      ['Lápiz grafito HB', 'LAP-HB-001', 'Retail', 6, 1500]].map((c, i) => ({ id: 'p' + i, c }))
    return {
      kpis: [{ icon: Boxes, label: 'Unidades vendidas', value: '261' }, { icon: Banknote, label: 'Importe vendido', value: m(359160) }, { icon: ShoppingBag, label: 'Productos vendidos', value: '5' }],
      charts: [{ title: 'Más vendidos por cantidad', kind: 'ranks', format: num, items: [{ label: 'Cuaderno espiral A4', value: 110 }, { label: 'Lápiz grafito HB', value: 92 }, { label: 'Papel bond carta', value: 27 }, { label: 'Marcador permanente negro', value: 17 }, { label: 'Pegamento escolar', value: 15 }] },
        { title: 'Importe por canal', kind: 'ranks', format: m, items: [{ label: 'Institucional', value: 206900 }, { label: 'Mayoreo', value: 83140 }, { label: 'Corporativo', value: 35320 }, { label: 'Retail', value: 33800 }] }],
      title: 'Productos vendidos', rows,
      columns: [col('Producto', 0, String, { strong: true }), col('SKU', 1), col('Canal', 2), col('Unidades', 3, String, { numeric: true }), col('Importe', 4, m, { numeric: true, strong: true })],
    }
  }
  if (tab === 'cash') {
    const rows = [['Caja 01', '7 dic', 'Abierta', 15000, 19150, null, null], ['Caja 01', '6 dic', 'Cerrada', 15000, 0, 15000, 0], ['Caja 01', '4 dic', 'Cerrada', 15000, 0, 14850, -150],
      ['Caja 01', '2 dic', 'Cerrada', 15000, 11450, 26450, 0], ['Caja 01', '1 dic', 'Cerrada', 15000, 0, 15000, 0]].map((c, i) => ({ id: 'c' + i, c }))
    const opt = (v: number | null) => (v == null ? '—' : m(v))
    return {
      kpis: [{ icon: Wallet, label: 'Ingresos en efectivo', value: m(30600) }, { icon: Wallet, label: 'Turnos', value: '5' }, { icon: CircleCheck, label: 'Turnos cerrados', value: '4' }, { icon: TriangleAlert, label: 'Diferencia de caja', value: m(-150) }],
      charts: [{ title: 'Ingresos en efectivo por fecha', kind: 'columns', format: m, items: [['1 dic', 0], ['2 dic', 11450], ['3 dic', 0], ['4 dic', 0], ['5 dic', 0], ['6 dic', 0], ['7 dic', 19150]].map(([label, value]) => ({ label: String(label), value: Number(value) })) }],
      title: 'Caja', rows,
      columns: [col('Caja', 0, String, { strong: true }), col('Fecha', 1), col('Estado', 2), col('Apertura', 3, m, { numeric: true }), col('Ingresos en efectivo', 4, m, { numeric: true }), col('Cierre contado', 5, opt as never, { numeric: true }), col('Diferencia', 6, opt as never, { numeric: true, strong: true })],
    }
  }
  if (tab === 'quotes') {
    const rows = [['COT-2026-00455', '6 dic', 'U.E. Santa Ana', 'Institucional', 'Convertida', '13 dic', 99000], ['COT-2026-00454', '4 dic', 'Librería El Estudiante', 'Mayoreo', 'Emitida', '12 dic', 19680],
      ['COT-2026-00453', '2 dic', 'U.E. San José', 'Institucional', 'Borrador', '14 dic', 6300]].map((c, i) => ({ id: 'q' + i, c }))
    return {
      kpis: [{ icon: FileText, label: 'Valor cotizado', value: m(124980) }, { icon: ClipboardList, label: 'Cotizaciones', value: '3' }, { icon: FilePenLine, label: 'Emitidas', value: '1' }, { icon: CircleCheck, label: 'Convertidas en pedido', value: '1' }],
      charts: [{ title: 'Cotizaciones por estado', kind: 'ranks', format: num, items: [{ label: 'Convertida', value: 1 }, { label: 'Emitida', value: 1 }, { label: 'Borrador', value: 1 }] },
        { title: 'Valor por canal', kind: 'ranks', format: m, items: [{ label: 'Institucional', value: 105300 }, { label: 'Mayoreo', value: 19680 }] }],
      title: 'Cotizaciones', rows,
      columns: [linkCol('Cotización'), col('Fecha', 1), col('Cliente', 2), col('Canal', 3), col('Estado', 4), col('Vigencia', 5), col('Total', 6, m, { numeric: true, strong: true })],
    }
  }
  if (tab === 'reorder') {
    const rows = [['Cuaderno espiral A4', 'CUA-A4-100', 124, 40, 110, '33 d', 'Al día'], ['Papel bond carta', 'PAP-CAR-75', 96, 35, 27, '106 d', 'Al día'], ['Lápiz grafito HB', 'LAP-HB-001', 184, 65, 92, '60 d', 'Al día'],
      ['Marcador permanente negro', 'MAR-PER-N', 62, 30, 17, '109 d', 'Al día'], ['Pegamento escolar', 'PEG-120', 38, 40, 15, '76 d', 'Requerido'], ['Perforadora de dos huecos', 'PER-DOB-02', 0, 8, 0, '—', 'Requerido']].map((c, i) => ({ id: 'r' + i, c }))
    return {
      kpis: [{ icon: TriangleAlert, label: 'Requieren reorden', value: '2' }, { icon: Package, label: 'Unidades hasta el punto de reorden', value: '10' }, { icon: PackageX, label: 'Productos sin stock', value: '1' }],
      charts: [{ title: 'Unidades faltantes por producto', kind: 'ranks', format: num, items: [{ label: 'Perforadora de dos huecos', value: 8 }, { label: 'Pegamento escolar', value: 2 }] }],
      title: 'Analítica de reorden', rows,
      columns: [linkCol('Producto'), col('SKU', 1), col('Stock actual', 2), col('Punto de reorden', 3), col('Vendidas en 30 días', 4), col('Cobertura', 5), col('Reorden', 6, String, { strong: true })],
    }
  }
  const rows = [['Cuaderno espiral A4', 'CUA-A4-100', 124, 1190, 147560, 1850], ['Papel bond carta', 'PAP-CAR-75', 96, 3650, 350400, 5300], ['Lápiz grafito HB', 'LAP-HB-001', 184, 145, 26680, 250],
    ['Marcador permanente negro', 'MAR-PER-N', 62, 410, 25420, 650], ['Pegamento escolar', 'PEG-120', 38, 540, 20520, 850], ['Perforadora de dos huecos', 'PER-DOB-02', 0, 2630, 0, 4200]].map((c, i) => ({ id: 'v' + i, c }))
  return {
    kpis: [{ icon: Banknote, label: 'Valor del inventario', value: m(570580) }, { icon: Boxes, label: 'Unidades disponibles', value: '504' }, { icon: LayoutGrid, label: 'Productos con valor', value: '5' }],
    charts: [{ title: 'Valor por ubicación', kind: 'ranks', format: m, items: [{ label: 'Tienda', value: 98950 }, { label: 'Almacén Central', value: 471630 }] },
      { title: 'Mayor valor de inventario', kind: 'ranks', format: m, items: [{ label: 'Papel bond carta', value: 350400 }, { label: 'Cuaderno espiral A4', value: 147560 }, { label: 'Lápiz grafito HB', value: 26680 }, { label: 'Marcador permanente negro', value: 25420 }, { label: 'Pegamento escolar', value: 20520 }] }],
    title: 'Valuación de inventario', rows,
    columns: [linkCol('Producto'), col('SKU', 1), col('Cantidad', 2), col('Costo promedio', 3, m, { numeric: true }), col('Valor de inventario', 4, m, { numeric: true }), col('Precio Retail', 5, m, { numeric: true, strong: true })],
  }
}

/* ============================ Configuración ============================ */
const COMPANY: CompanyValue = { name: 'Cation', nit: '', city: 'Trinidad', address: '', phone: '', email: '', footer: '' }
export function ConfiguracionDemo({ notify, onGo }: DemoProps) {
  const [section, setSection] = useState<ConfigSection>('company')
  const [saved, setSaved] = useState(COMPANY)
  const [company, setCompany] = useState(COMPANY)
  const [userSearch, setUserSearch] = useState('')
  const [width, setWidth] = useState<'80' | '58'>('80')
  const [totals, setTotals] = useState('V2')
  const users = [
    { id: '1', name: 'Administración', email: 'administracion@example.com', role: 'Administrador', active: true }, { id: '2', name: 'Lucía · Demo', email: 'lucia@example.com', role: 'Vendedora', active: true },
    { id: '3', name: 'Rony · Demo', email: 'rony@example.com', role: 'Cajero', active: true }, { id: '4', name: 'Almacén · Demo', email: 'almacen@example.com', role: 'Reponedor', active: false },
  ].filter((u) => matches(userSearch, u.name, u.email, u.role))
  return (
    <ConfiguracionView section={section} onSection={setSection} canEdit
      company={company} onCompany={(patch) => setCompany({ ...company, ...patch })} companyDirty={JSON.stringify(company) !== JSON.stringify(saved)}
      onSaveCompany={() => { setSaved(company); notify('Datos de la empresa guardados.') }}
      users={users} userSearch={userSearch} onUserSearch={setUserSearch}
      branches={[{ id: 'b', name: 'Sucursal Central', detail: 'Trinidad', status: { label: 'Activa', tone: 'green' } }, { id: 'c', name: 'Caja Tienda', detail: 'Sucursal Central', status: { label: 'Habilitada', tone: 'green' } }]}
      onOpenCash={() => onGo('Caja')} ticketWidth={width} onTicketWidth={setWidth}
      totalsMode={totals} onTotalsMode={setTotals} totalsOptions={[{ value: 'V2', label: 'V2 · IVA incluido' }, { value: 'V3', label: 'V3 · IVA transparente' }]}
      totalsExample={totals === 'V2' ? [['Subtotal con IVA incluido', 9000], ['Monto a pagar', 9000]] : [['Neto sin IVA', 7830], ['IVA 13 %', 1170], ['Monto a pagar', 9000]]} />
  )
}

