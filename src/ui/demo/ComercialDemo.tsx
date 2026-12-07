import { useMemo, useState } from 'react'
import { BorradoresView, SuspendidasView, type DraftFilter, type SuspendedFilter } from '../comercial/OperationTrays'
import { CotizacionesView, QuoteEditorView } from '../comercial/CotizacionesView'
import { ClientesView, CustomerFormDialog } from '../comercial/ClientesView'
import type { CustomerFormValue, CustomerRecord, OperationRecord, QuoteEditorValue } from '../comercial/types'
import { ConfirmDialog } from '../shared/Forms'
import { PrefixSelect } from '../primitives/Inputs'
import { RotateCcw, Trash2 } from 'lucide-react'
import { DEMO_PRODUCTS } from './data'
import type { ModuleKey } from '../shell/navigation'

const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const matches = (q: string, ...fields: Array<string | undefined>) => norm(fields.join(' ')).includes(norm(q.trim()))
interface DemoProps { notify: (m: string) => void; onGo: (m: ModuleKey) => void }

/* ============================ Suspendidas ============================ */
const SUSPENDED: OperationRecord[] = [
  { id: 'COT-2026-00453', kind: 'quote', title: 'U.E. San José', subtitle: 'Cotización en borrador · COT-2026-00453', amount: 6300, countLabel: '1 línea',
    status: { label: 'Cotización en borrador', tone: 'blue' },
    preview: { title: 'U.E. San José', subtitle: 'Útiles para dirección académica', facts: [['Canal', 'Institucional'], ['Cotización', 'COT-2026-00453'], ['Unidad solicitante', 'Dirección Académica']],
      lines: [{ key: 'l', name: 'Lápiz grafito HB', detail: '30 unidades', amount: 6300 }], linesNote: '1 línea', totalLabel: 'Total de la cotización' } },
  { id: 'SUS-0007', kind: 'sale', title: 'Mostrador', subtitle: 'Venta suspendida · 7 dic, 09:44', amount: 3700, countLabel: '2 unidades',
    preview: { title: 'Mostrador', subtitle: 'Venta suspendida por Rony', facts: [['Canal', 'Retail'], ['Suspendida', '7 dic, 09:44'], ['Vendedor', 'Rony']],
      lines: [{ key: 'c', name: 'Cuaderno espiral A4', detail: '2 × Bs 18,50 · Tienda', amount: 3700 }], linesNote: '2 unidades', totalLabel: 'Total de la venta' } },
]

export function SuspendidasDemo({ notify, onGo }: DemoProps) {
  const [records, setRecords] = useState(SUSPENDED)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<SuspendedFilter>('all')
  const [selected, setSelected] = useState(SUSPENDED[0].id)
  const [confirm, setConfirm] = useState<'restore' | 'delete'>()
  const shown = records.filter((r) => (filter === 'all' || r.kind === filter) && matches(search, r.title, r.subtitle))
  return (
    <>
      <SuspendidasView records={shown} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} selectedId={selected} onSelect={setSelected}
        onGoVenta={() => onGo('Venta')} onRestore={() => setConfirm('restore')} onDelete={() => setConfirm('delete')}
        onOpenQuote={() => onGo('Cotizaciones')} />
      <ConfirmDialog open={Boolean(confirm)} onClose={() => setConfirm(undefined)} icon={confirm === 'delete' ? Trash2 : RotateCcw}
        title={confirm === 'delete' ? 'Eliminar venta suspendida' : 'Restaurar venta suspendida'} subtitle={records.find((r) => r.id === selected)?.title}
        message={confirm === 'delete' ? 'La venta se quitará de la bandeja.' : 'La venta vuelve al carrito de Venta con sus líneas y su cliente.'}
        danger={confirm === 'delete'} confirmLabel={confirm === 'delete' ? 'Eliminar' : 'Restaurar en Venta'}
        onConfirm={() => {
          const rest = records.filter((r) => r.id !== selected)
          setRecords(rest); setSelected(rest[0]?.id ?? ''); setConfirm(undefined)
          if (confirm === 'restore') { notify('Venta restaurada en el carrito.'); onGo('Venta') } else notify('Venta suspendida eliminada.')
        }} />
    </>
  )
}

/* ============================ Borradores ============================ */
const DRAFTS: Array<OperationRecord & { expired: boolean }> = [
  { id: 'BOR-1', kind: 'sale', expired: false, title: 'Material de aula', subtitle: 'Elena Rojas · Venta · 7 dic, 10:50 a. m.', amount: 18000, status: { label: 'Vigente', tone: 'green' },
    preview: { title: 'Material de aula', subtitle: 'Venta · Retail', facts: [['Cliente', 'Elena Rojas'], ['Guardado', '7 dic, 10:50 a. m.'], ['Vence', '8 dic, 10:50 a. m.']],
      lines: [{ key: 'a', name: 'Cuaderno espiral A4', detail: '4 × Bs 18,50 · Tienda · UNIDAD', amount: 7400 }, { key: 'b', name: 'Papel bond carta', detail: '2 × Bs 53,00 · Tienda · RESMA', amount: 10600 }],
      linesNote: '6 unidades', totalLabel: 'Total del borrador' } },
  { id: 'BOR-2', kind: 'sale', expired: false, title: 'Reposición de mostrador', subtitle: 'Mostrador · Venta · 7 dic, 06:25 a. m.', amount: 5520, status: { label: 'Vigente', tone: 'green' },
    preview: { title: 'Reposición de mostrador', subtitle: 'Venta · Retail', facts: [['Cliente', 'Mostrador'], ['Guardado', '7 dic, 06:25 a. m.'], ['Vence', '8 dic, 06:25 a. m.']],
      lines: [{ key: 'a', name: 'Lápiz grafito HB', detail: '12 × Bs 2,50 · Tienda', amount: 3000 }, { key: 'b', name: 'Marcador permanente negro', detail: '4 × Bs 6,38 · Tienda', amount: 2520 }],
      linesNote: '16 unidades', totalLabel: 'Total del borrador' } },
  { id: 'BOR-3', kind: 'vtd', expired: true, title: 'Útiles para recojo en almacén', subtitle: 'Sofía Méndez · Venta Directa · 6 dic, 06:25 a. m.', amount: 14050, status: { label: 'Vencido', tone: 'amber' },
    preview: { title: 'Útiles para recojo en almacén', subtitle: 'Venta Directa · Retail', facts: [['Cliente', 'Sofía Méndez'], ['Guardado', '6 dic, 06:25 a. m.'], ['Venció', '7 dic, 06:25 a. m.']],
      lines: [{ key: 'a', name: 'Papel bond carta', detail: '2 × Bs 53,00 · Almacén', amount: 10600 }, { key: 'b', name: 'Pegamento escolar', detail: '4 × Bs 8,50 · Almacén', amount: 3400 }],
      linesNote: '6 unidades', totalLabel: 'Total del borrador' } },
]

export function BorradoresDemo({ notify, onGo }: DemoProps) {
  const [records, setRecords] = useState(DRAFTS)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<DraftFilter>('all')
  const [selected, setSelected] = useState(DRAFTS[0].id)
  const [confirm, setConfirm] = useState<'retake' | 'delete'>()
  const shown = records.filter((r) => (filter === 'all' || (filter === 'expired') === r.expired) && matches(search, r.title, r.subtitle, ...r.preview.lines.map((l) => l.name)))
  const current = records.find((r) => r.id === selected)
  return (
    <>
      <BorradoresView records={shown} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} selectedId={selected} onSelect={setSelected}
        onGoVenta={() => onGo('Venta')} onRetake={() => setConfirm('retake')} onDelete={() => setConfirm('delete')} />
      <ConfirmDialog open={Boolean(confirm)} onClose={() => setConfirm(undefined)} icon={confirm === 'delete' ? Trash2 : RotateCcw}
        title={confirm === 'delete' ? 'Eliminar borrador' : 'Retomar borrador'} subtitle={current?.title}
        message={confirm === 'delete' ? 'El borrador se quitará de la bandeja.' : 'El borrador se carga en Venta. Los precios se recalculan con la lista vigente.'}
        notice={confirm === 'retake' && current?.expired ? { tone: 'amber', text: 'Este borrador está vencido: revisa precios y stock antes de cobrar.' } : undefined}
        danger={confirm === 'delete'} confirmLabel={confirm === 'delete' ? 'Eliminar' : 'Retomar en Venta'}
        onConfirm={() => {
          const rest = records.filter((r) => r.id !== selected)
          setRecords(rest); setSelected(rest[0]?.id ?? ''); setConfirm(undefined)
          if (confirm === 'retake') { notify('Borrador cargado en Venta.'); onGo('Venta') } else notify('Borrador eliminado.')
        }} />
    </>
  )
}

/* ============================ Cotizaciones ============================ */
type Quote = OperationRecord & { statusKey: string; editor: QuoteEditorValue }
const QUOTES: Quote[] = [
  { id: 'COT-2026-00455', kind: 'quote', statusKey: 'converted', title: 'Material escolar gestión 2027', subtitle: 'COT-2026-00455 · U.E. Santa Ana · Dirección Administrativa', amount: 99000, status: { label: 'Convertida', tone: 'blue' },
    preview: { title: '', facts: [], lines: [], totalLabel: '' },
    editor: { number: 'COT-2026-00455', status: { label: 'Convertida · V2', tone: 'blue' }, client: { name: 'U.E. Santa Ana', detail: 'NIT · 0000000002 · Institución / Gobierno' }, unit: 'Dirección Administrativa', responsible: 'Rosa Ibáñez',
      subject: 'Material escolar gestión 2027', channel: 'institucional', condition: 'Crédito', validUntil: '2026-12-13', lines: [{ key: 'p', name: 'Papel bond carta', sku: 'PAP-CAR-75', quantity: 20, price: 4950 }] } },
  { id: 'COT-2026-00454', kind: 'quote', statusKey: 'issued', title: 'Reposición de papelería', subtitle: 'COT-2026-00454 · Librería El Estudiante', amount: 19680, status: { label: 'Emitida', tone: 'green' },
    preview: { title: '', facts: [], lines: [], totalLabel: '' },
    editor: { number: 'COT-2026-00454', status: { label: 'Emitida · V2', tone: 'green' }, client: { name: 'Librería El Estudiante', detail: 'NIT · 0000000005 · Mayorista' }, unit: '', responsible: '',
      subject: 'Reposición de papelería', channel: 'mayoreo', condition: 'Contado', validUntil: '2026-12-12', lines: [{ key: 'c', name: 'Cuaderno espiral A4', sku: 'CUA-A4-100', quantity: 12, price: 1640 }] } },
  { id: 'COT-2026-00453', kind: 'quote', statusKey: 'draft', title: 'Útiles para dirección académica', subtitle: 'COT-2026-00453 · U.E. San José · Dirección Académica', amount: 6300, status: { label: 'Borrador', tone: 'neutral' },
    preview: { title: '', facts: [], lines: [], totalLabel: '' },
    editor: { number: 'COT-2026-00453', status: { label: 'Borrador · V2', tone: 'neutral' }, client: { name: 'U.E. San José', detail: 'NIT · 0000000001 · Institución / Gobierno' }, unit: 'Dirección Académica', responsible: '',
      subject: 'Útiles para dirección académica', channel: 'institucional', condition: 'Crédito', validUntil: '2026-12-14', lines: [{ key: 'l', name: 'Lápiz grafito HB', sku: 'LAP-HB-001', quantity: 30, price: 210 }] } },
]
const CHANNELS = [{ value: 'retail', label: 'Retail' }, { value: 'mayoreo', label: 'Mayoreo' }, { value: 'institucional', label: 'Institucional' }, { value: 'corporativo', label: 'Corporativo' }]
const totalsPicker = (value: string, onChange: (v: string) => void) => (
  <PrefixSelect prefix="Totales" aria-label="Modo de totales" value={value} onChange={(e) => onChange(e.target.value)}
    options={[{ value: 'V2', label: 'V2 · IVA incluido' }, { value: 'V3', label: 'V3 · IVA transparente' }]} />
)

export function CotizacionesDemo({ notify, onGo }: DemoProps) {
  const [quotes, setQuotes] = useState(QUOTES)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [fiscal, setFiscal] = useState('V2')
  const [editing, setEditing] = useState<{ id?: string; value: QuoteEditorValue }>()
  const [clientSearch, setClientSearch] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [error, setError] = useState<string>()
  const shown = quotes.filter((q) => (status === 'all' || q.statusKey === status) && matches(search, q.title, q.subtitle))
  const clientResults = clientSearch.trim() ? CUSTOMERS.filter((c) => matches(clientSearch, c.name, c.document)).slice(0, 5).map((c) => ({ id: c.id, name: c.name, detail: `${c.document} · ${c.typeLabel}` })) : []
  const channel = editing?.value.channel ?? 'retail'
  const productResults = productSearch.trim() ? DEMO_PRODUCTS.filter((p) => matches(productSearch, p.name, p.sku, p.code)).map((p) => ({ id: p.id, name: p.name, detail: `${p.sku} · ${p.detail}`, price: p.prices[channel as 'retail'] })) : []

  if (editing) {
    const v = editing.value
    const set = (patch: Partial<QuoteEditorValue>) => { setEditing({ ...editing, value: { ...v, ...patch } }); setError(undefined) }
    const converted = v.status.label.startsWith('Convertida')
    const save = (issued: boolean) => {
      if (!v.client) { setError('Elige un cliente.'); return }
      if (!v.lines.length) { setError('Agrega al menos un producto.'); return }
      const id = editing.id ?? `COT-2026-00${456 + quotes.length - 3}`
      const amount = v.lines.reduce((a, l) => a + l.price * l.quantity, 0)
      const record: Quote = { id, kind: 'quote', statusKey: issued ? 'issued' : 'draft', title: v.subject || 'Sin asunto', subtitle: `${id} · ${v.client.name}${v.unit ? ' · ' + v.unit : ''}`, amount,
        status: issued ? { label: 'Emitida', tone: 'green' } : { label: 'Borrador', tone: 'neutral' }, preview: { title: '', facts: [], lines: [], totalLabel: '' },
        editor: { ...v, number: id, status: issued ? { label: 'Emitida · ' + fiscal, tone: 'green' } : { label: 'Borrador · ' + fiscal, tone: 'neutral' } } }
      setQuotes([record, ...quotes.filter((q) => q.id !== id)]); setEditing(undefined)
      notify(issued ? 'Cotización emitida.' : 'Borrador guardado.')
    }
    return (
      <QuoteEditorView value={v} onChange={set} readOnly={converted} channelOptions={CHANNELS}
        headerExtra={totalsPicker(fiscal, setFiscal)}
        clientSearch={clientSearch} onClientSearch={setClientSearch} clientResults={clientResults}
        onPickClient={(id) => { const c = CUSTOMERS.find((x) => x.id === id)!; set({ client: { name: c.name, detail: `${c.document} · ${c.typeLabel}` }, condition: c.condition }); setClientSearch('') }}
        onClearClient={() => set({ client: undefined })} onNewClient={() => notify('Aquí abre «Nuevo cliente».')}
        productSearch={productSearch} onProductSearch={setProductSearch} productResults={productResults}
        onAddProduct={(id) => { const p = DEMO_PRODUCTS.find((x) => x.id === id)!; set({ lines: [...v.lines.filter((l) => l.key !== id), { key: id, name: p.name, sku: p.sku, quantity: (v.lines.find((l) => l.key === id)?.quantity ?? 0) + 1, price: p.prices[channel as 'retail'] }] }); setProductSearch('') }}
        onLineQuantity={(key, q) => set({ lines: v.lines.map((l) => (l.key === key ? { ...l, quantity: q } : l)) })}
        onRemoveLine={(key) => set({ lines: v.lines.filter((l) => l.key !== key) })}
        onBack={() => setEditing(undefined)} onSaveDraft={() => save(false)} onIssue={() => save(true)}
        onViewOrder={converted ? () => onGo('Pedidos') : undefined} error={error} />
    )
  }
  return (
    <CotizacionesView records={shown} search={search} onSearch={setSearch} status={status} onStatus={setStatus}
      headerExtra={totalsPicker(fiscal, setFiscal)}
      statusOptions={[{ value: 'all', label: 'Todos los estados' }, { value: 'draft', label: 'Borrador' }, { value: 'issued', label: 'Emitida' }, { value: 'converted', label: 'Convertida' }]}
      onOpen={(id) => { const q = quotes.find((x) => x.id === id)!; setEditing({ id, value: q.editor }) }}
      onNew={() => setEditing({ value: { status: { label: 'Borrador · ' + fiscal, tone: 'neutral' }, unit: '', responsible: '', subject: '', channel: 'mayoreo', condition: 'Contado', validUntil: '2026-12-14', lines: [] } })} />
  )
}

/* ============================ Clientes ============================ */
const pending = { label: 'Pendiente', tone: 'amber' as const }
const CUSTOMERS: CustomerRecord[] = [
  { id: 'san-jose', name: 'U.E. San José', type: 'institutional', typeLabel: 'Institución / Gobierno', document: 'NIT · 0000000001', condition: 'Crédito', usualChannel: 'Institucional', balanceDue: 6300, credit: 0, openOrders: 0, status: pending },
  { id: 'santa-ana', name: 'U.E. Santa Ana', type: 'institutional', typeLabel: 'Institución / Gobierno', document: 'NIT · 0000000002', condition: 'Crédito', usualChannel: 'Institucional', balanceDue: 764000, credit: 0, openOrders: 1, status: pending },
  { id: 'elena', name: 'Elena Rojas', type: 'retail', typeLabel: 'Minorista', document: 'CI · 0000000003', condition: 'Contado', usualChannel: 'Retail', balanceDue: 37400, credit: 0, openOrders: 0, status: pending },
  { id: 'sofia', name: 'Sofía Méndez', type: 'retail', typeLabel: 'Minorista', document: 'CI · 0000000004', condition: 'Contado', usualChannel: 'Retail', balanceDue: 14050, credit: 0, openOrders: 0, status: pending },
  { id: 'diego', name: 'Diego Limpias', type: 'retail', typeLabel: 'Minorista', document: 'CEX · DEMO-CEX-01', condition: 'Contado', usualChannel: 'Retail', balanceDue: 0, credit: 0, openOrders: 0, status: { label: 'Sin movimientos', tone: 'neutral' } },
  { id: 'estudiante', name: 'Librería El Estudiante', type: 'wholesale', typeLabel: 'Mayorista', document: 'NIT · 0000000005', condition: 'Contado', usualChannel: 'Mayoreo', balanceDue: 238000, credit: 0, openOrders: 1, status: pending },
  { id: 'beni', name: 'Distribuidora Beni S.R.L.', type: 'corporate', typeLabel: 'Corporativo', document: 'NIT · 0000000006', condition: 'Crédito', usualChannel: 'Corporativo', balanceDue: 215000, credit: 0, openOrders: 1, status: pending },
]
const TYPE_OPTIONS = [{ value: 'retail', label: 'Minorista' }, { value: 'wholesale', label: 'Mayorista' }, { value: 'institutional', label: 'Institución / Gobierno' }, { value: 'corporate', label: 'Corporativo' }]
const DOC_OPTIONS = [{ value: 'CI', label: 'CI · Cédula de identidad' }, { value: 'CEX', label: 'CEX · Cédula de extranjero' }, { value: 'PAS', label: 'PAS · Pasaporte' }, { value: 'NIT', label: 'NIT · Número de identificación tributaria' }]

export function ClientesDemo({ notify }: DemoProps) {
  const [customers, setCustomers] = useState(CUSTOMERS)
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [selected, setSelected] = useState('santa-ana')
  const [form, setForm] = useState<{ id?: string }>()
  const shown = useMemo(() => customers.filter((c) => (type === 'all' || c.type === type) && matches(search, c.name, c.document, c.phone, c.email)), [customers, type, search])
  const editing = form?.id ? customers.find((c) => c.id === form.id) : undefined
  const initial: CustomerFormValue | undefined = editing && { type: editing.type, name: editing.name, documentType: editing.document.split(' · ')[0], documentNumber: editing.document.split(' · ')[1] ?? '', phone: editing.phone ?? '', email: editing.email ?? '', city: editing.city ?? '', condition: editing.condition }
  return (
    <>
      <ClientesView customers={shown} search={search} onSearch={setSearch} type={type} onType={setType}
        typeOptions={[{ value: 'all', label: 'Todos los tipos' }, ...TYPE_OPTIONS]} selectedId={selected} onSelect={setSelected}
        onNew={() => setForm({})} onEdit={(id) => setForm({ id })} />
      <CustomerFormDialog open={Boolean(form)} onClose={() => setForm(undefined)} initial={initial} typeOptions={TYPE_OPTIONS} documentOptions={DOC_OPTIONS}
        onSave={(v) => {
          const doc = `${v.documentType || 'Sin documento'} · ${v.documentNumber || '—'}`
          if (customers.some((c) => c.id !== form?.id && v.documentNumber && c.document === doc)) return 'Ya existe un cliente con ese documento.'
          const label = TYPE_OPTIONS.find((t) => t.value === v.type)!.label
          const record: CustomerRecord = { ...(editing ?? { id: crypto.randomUUID(), balanceDue: 0, credit: 0, openOrders: 0, status: { label: 'Sin movimientos', tone: 'neutral' } }),
            name: v.name, type: v.type, typeLabel: label, document: doc, condition: v.condition, phone: v.phone, email: v.email, city: v.city, usualChannel: editing?.usualChannel ?? 'Retail' }
          setCustomers(editing ? customers.map((c) => (c.id === editing.id ? record : c)) : [record, ...customers])
          setSelected(record.id); setForm(undefined); notify('Cliente guardado.')
        }} />
    </>
  )
}
