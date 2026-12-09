import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { PedidosView, type OrderFilters, type OrdersTab, type SummaryTab } from '../pedidos/PedidosView'
import { OrderActionDialog, OrderDetailDialog, OrderDocumentsDialog, type DetailTab, type OrderActionKind } from '../pedidos/OrderDialogs'
import type { OnlineOrder, OrderDocument, OrderRecord } from '../pedidos/types'
import { ConfirmDialog } from '../shared/Forms'
import { PrefixSelect } from '../primitives/Inputs'
import { money } from '../format'
import type { ModuleKey } from '../shell/navigation'

interface DemoProps { notify: (m: string) => void; onGo: (m: ModuleKey) => void }
const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`
const doc = (type: string, name: string, bytes: number, reference?: string): OrderDocument => ({ key: name, type, name, size: kb(bytes), reference, isImage: !name.endsWith('.pdf') })
const payment = (total: number | null, paid: number, status: string, online = false) =>
  status === 'Cancelado' ? { label: 'Cancelado', tone: 'neutral' as const } : total == null ? { label: 'No aplica', tone: 'neutral' as const }
    : paid >= total ? { label: 'Pagado', tone: 'green' as const } : paid > 0 ? { label: 'Pago parcial', tone: 'amber' as const }
      : online ? { label: 'Por verificar', tone: 'violet' as const } : { label: 'Pendiente', tone: 'red' as const }
const order = (o: Omit<OrderRecord, 'payment' | 'payments'> & { payments?: OrderRecord['payments'] }): OrderRecord =>
  ({ payments: o.paid ? [{ key: 'p1', method: 'Anticipo · QR', amount: o.paid, at: o.date }] : [], ...o, payment: payment(o.total, o.paid, o.status, o.channel === 'Online') })

const ONLINE_LINES = [{ key: '1', name: 'Cuaderno Tuki Carta 100 h', detail: '2 und', amount: 3700 }, { key: '2', name: 'Mochila escolar azul', detail: '1 und', amount: 12000 }, { key: '3', name: 'Estuche de lápices x24', detail: '1 und', amount: 2450 }, { key: '4', name: 'Borra blanca', detail: '1 und', amount: 500 }]
const ORDERS: OrderRecord[] = [
  order({ id: 'PED-2026-00905', customer: 'U.E. Santa Ana', channel: 'Institucional', condition: 'Crédito', status: 'Preparando', date: '02 dic', total: 1264000, paid: 500000, picked: [11, 18], version: 3, quote: 'COT-2026-00455',
    subject: 'Material escolar gestión 2027', process: 'Adquisición de material escolar gestión 2027', request: { unit: 'Dirección Administrativa', responsible: 'Rosa Ibáñez', nit: '0000000002' },
    issues: ['Sustitución', 'Sin cubrir'], lines: [{ key: 'a', name: 'Cuaderno Tuki Carta 100 h', detail: '10 cajas · TUK-CAR-100', amount: 444000 }, { key: 'b', name: 'Marcador permanente azul', detail: '8 cajas · MAR-PER-AZ', amount: 62400 }, { key: 'c', name: 'Cartulina blanca A4', detail: '100 und', amount: 12000 }, { key: 'd', name: 'Otros materiales del pedido', detail: '15 líneas', amount: 745600 }],
    activity: [{ text: 'Rovin marcó 30 und sin cubrir', at: '04 dic · 08:52' }, { text: 'Ivar sustituyó 2 cajas', at: '04 dic · 08:40' }, { text: 'Pedido creado desde COT-2026-00455', at: '02 dic · 10:12' }],
    documents: [doc('Orden de compra', 'orden-compra.pdf', 245760, 'OC 145/2026'), doc('Acta de entrega / Constancia de recepción de entrega', 'acta-entrega.jpg', 489472)] }),
  order({ id: 'ONL-2026-00031', customer: 'María Fernanda Q.', channel: 'Online', condition: 'Retiro en tienda', status: 'Confirmado', date: '04 dic', total: 18650, paid: 0, picked: [0, 5], issues: [], lines: ONLINE_LINES,
    activity: [{ text: 'Cliente envió el comprobante QR', at: '04 dic · 08:58' }], documents: [doc('Voucher de pago', 'comprobante-qr.jpg', 286720)] }),
  order({ id: 'PED-2026-00912', customer: 'Librería El Estudiante', channel: 'Mayoreo', condition: 'Contado', status: 'Preparando', date: '04 dic', total: 438000, paid: 200000, picked: [7, 10], issues: [],
    lines: [{ key: 'a', name: 'Papel bond carta', detail: '40 resmas · PAP-CAR-75', amount: 192000 }, { key: 'b', name: 'Cuaderno espiral A4', detail: '150 und · CUA-A4-100', amount: 246000 }],
    activity: [{ text: 'Ivar alistó 3 líneas', at: '04 dic · 08:54' }, { text: 'Anticipo recibido por QR', at: '04 dic · 08:20' }], documents: [] }),
  order({ id: 'TKT-2026-01488', customer: 'Reposición · Estante B', channel: 'Tienda', condition: 'Pedido interno', status: 'Listo', date: '04 dic', total: null, paid: 0, picked: [5, 5], issues: [],
    lines: [{ key: 'a', name: 'Lápiz grafito HB', detail: '2 cajas', amount: 0 }], activity: [{ text: 'Reponedor retiró el pedido', at: '04 dic · 08:47' }], documents: [] }),
  order({ id: 'PED-2026-00898', customer: 'Distribuidora Beni S.R.L.', channel: 'Corporativo', condition: 'Crédito', status: 'Despachado', date: '29 nov', total: 215000, paid: 0, picked: [9, 9], version: 2, issues: [],
    lines: [{ key: 'a', name: 'Marcador permanente negro', detail: '20 cajas · MAR-PER-N', amount: 215000 }], activity: [{ text: 'Factura adjuntada', at: '03 dic · 16:10' }],
    documents: [doc('Factura', 'factura.pdf', 163840), doc('Acta de entrega / Constancia de recepción de entrega', 'entrega-firmada.pdf', 224256)] }),
  order({ id: 'PED-2026-00890', customer: 'Papelería Central', channel: 'Mayoreo', condition: 'Contado', status: 'Cancelado', date: '28 nov', total: 86000, paid: 0, picked: [0, 5], issues: [],
    lines: [{ key: 'a', name: 'Pegamento escolar', detail: '100 und · PEG-120', amount: 86000 }], activity: [{ text: 'Ness anuló el pedido por duplicado', at: '28 nov · 15:02' }], documents: [] }),
]
const ONLINE: OnlineOrder[] = [
  { id: 'ONL-2026-00031', customer: 'María Fernanda Q.', total: 18650, delivery: 'Retiro en tienda', stage: 0, deadline: '18:42', proof: { total: 18650, time: '08:52', bank: 'QR interbancario' }, lines: ONLINE_LINES },
  { id: 'ONL-2026-00030', customer: 'Jorge A.', total: 54000, delivery: 'Delivery', stage: 0, deadline: '06:10', urgent: true },
  { id: 'ONL-2026-00028', customer: 'Paola V.', total: 4800, delivery: 'Retiro en tienda', stage: 0, deadline: '24:05', proof: { total: 4800, time: '08:49', bank: 'QR interbancario' } },
  { id: 'ONL-2026-00032', customer: 'Diego L.', total: 26300, delivery: 'Retiro en tienda', stage: 1 },
  { id: 'ONL-2026-00026', customer: 'Andrea S.', total: 19000, delivery: 'Delivery', stage: 2, picked: [5, 8] },
  { id: 'ONL-2026-00024', customer: 'Natalia G.', total: 8750, delivery: 'Retiro en tienda', stage: 2, picked: [1, 5] },
  { id: 'ONL-2026-00029', customer: 'Carlos M.', total: 31600, delivery: 'Retiro en tienda', stage: 3 },
  { id: 'ONL-2026-00025', customer: 'Rodrigo T.', total: 24800, delivery: 'Delivery', stage: 3 },
  { id: 'ONL-2026-00027', customer: 'Lucía R.', total: 31200, delivery: 'Retiro en tienda', stage: 4 },
  { id: 'ONL-2026-00022', customer: 'Iván C.', total: 7850, delivery: 'Delivery', stage: 4 },
]

export function PedidosDemo({ notify }: DemoProps) {
  const [orders, setOrders] = useState(ORDERS)
  const [online, setOnline] = useState(ONLINE)
  const [tab, setTab] = useState<OrdersTab>('all')
  const [filters, setFilters] = useState<OrderFilters>({ search: '', status: '', payment: '', sort: 'activity', onlyIssues: false })
  const [selected, setSelected] = useState(ORDERS[0].id)
  const [onlineSelected, setOnlineSelected] = useState(ONLINE[0].id)
  const [summaryTab, setSummaryTab] = useState<SummaryTab>('overview')
  const [onlineView, setOnlineView] = useState<'list' | 'board'>('list')
  const [fiscal, setFiscal] = useState('V2')
  const [detail, setDetail] = useState<string>()
  const [detailTab, setDetailTab] = useState<DetailTab>('items')
  const [docs, setDocs] = useState<string>()
  const [action, setAction] = useState<{ kind: OrderActionKind; id: string; issue?: string }>()
  const [confirm, setConfirm] = useState<{ kind: 'comment' | 'reject'; id: string }>()
  const [sync, setSync] = useState('Consultado 08:58')

  const inTab = (o: OrderRecord) => tab === 'all' || (tab === 'retail' ? o.channel === 'Tienda' || o.channel === 'Online' : ['Mayoreo', 'Institucional', 'Corporativo'].includes(o.channel))
  const shown = orders.filter((o) => inTab(o) && norm(`${o.id} ${o.customer}`).includes(norm(filters.search)) && (!filters.status || o.status === filters.status) &&
    (!filters.payment || o.payment.label === filters.payment) && (!filters.onlyIssues || o.issues.length > 0))
    .sort((a, b) => (filters.sort === 'total' ? (b.total ?? 0) - (a.total ?? 0) : filters.sort === 'number' ? b.id.localeCompare(a.id) : 0))
  const onlineShown = online.filter((o) => norm(`${o.id} ${o.customer}`).includes(norm(filters.search)) && (!filters.onlyIssues || o.stage === 0))
  const byId = (id?: string) => orders.find((o) => o.id === id)
  const patch = (id: string, change: Partial<OrderRecord>) => setOrders(orders.map((o) => (o.id === id ? { ...o, ...change } : o)))
  const options = (values: string[], all: string) => [{ value: '', label: all }, ...values.map((v) => ({ value: v, label: v }))]

  return (
    <>
      <PedidosView tab={tab} onTab={(t) => { setTab(t); setFilters({ ...filters, onlyIssues: false }) }} syncLabel={sync}
        onRefresh={() => { setSync('Consultado ' + new Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())); notify('Cobros actualizados.') }}
        headerExtra={<PrefixSelect prefix="Totales" aria-label="Modo de totales" value={fiscal} onChange={(e) => setFiscal(e.target.value)} options={[{ value: 'V2', label: 'V2 · IVA incluido' }, { value: 'V3', label: 'V3 · IVA transparente' }]} />}
        orders={shown} metrics={{ orders: orders.filter(inTab).length, withIssues: orders.filter((o) => o.issues.length).length, onlineToVerify: online.filter((o) => o.stage === 0).length }}
        filters={filters} onFilters={(change) => setFilters({ ...filters, ...change })}
        statusOptions={options(['Preparando', 'Confirmado', 'Listo', 'Despachado', 'Cancelado'], 'Estado')}
        paymentOptions={options(['Pendiente', 'Pago parcial', 'Pagado', 'Por verificar', 'No aplica'], 'Cobro')}
        selectedId={selected} onSelect={setSelected} summaryTab={summaryTab} onSummaryTab={setSummaryTab}
        onOpenDetail={(id) => { setDetailTab('items'); setDetail(id) }} onAttach={setDocs}
        onAdvance={(id) => setAction({ kind: 'advance', id })} onEdit={(id) => setAction({ kind: 'edit', id })}
        onPrint={(id) => notify(`Se prepara la impresión A4 de ${id}.`)}
        onReviewIssues={(id) => { setDetailTab('items'); setDetail(id) }}
        online={onlineShown} onlineMetrics={{ toVerify: online.filter((o) => o.stage === 0).length, expiring: online.filter((o) => o.urgent).length, inWarehouse: online.filter((o) => o.stage === 2).length, ready: online.filter((o) => o.stage === 3).length }}
        onlineView={onlineView} onOnlineView={setOnlineView} onlineSelectedId={onlineSelected} onOnlineSelect={setOnlineSelected}
        onVerify={(id) => setAction({ kind: 'verify', id })} onExtend={() => notify('Reserva extendida 24 horas.')} onReject={(id) => setConfirm({ kind: 'reject', id })}
        onProof={(id) => setAction({ kind: 'verify', id })}
        onAdvanceOnline={(id) => { setOnline(online.map((o) => (o.id === id ? { ...o, stage: Math.min(4, o.stage + 1) as OnlineOrder['stage'] } : o))); notify('Pedido online actualizado.') }} />

      <OrderDetailDialog order={byId(detail)} onClose={() => setDetail(undefined)} tab={detailTab} onTab={setDetailTab}
        onPrint={() => notify('Se prepara la impresión A4.')} onComment={() => detail && setConfirm({ kind: 'comment', id: detail })}
        onAttach={() => { setDocs(detail); setDetail(undefined) }} onEdit={() => detail && setAction({ kind: 'edit', id: detail })}
        onReviewIssue={(issue) => detail && setAction({ kind: 'resolve', id: detail, issue })} />

      <OrderDocumentsDialog order={byId(docs)} onClose={() => setDocs(undefined)}
        readFiles={(files) => {
          const bad = files.find((f) => f.size > 10 * 1024 ** 2 || !/^(application\/pdf|image\/)/.test(f.type))
          return bad ? { error: bad.size > 10 * 1024 ** 2 ? 'Supera el máximo de 10 MB.' : 'Elige un PDF o una imagen compatible.', files: [] } : { files: files.map((f) => ({ key: crypto.randomUUID(), name: f.name, size: kb(f.size) })) }
        }}
        sampleFile={() => ({ key: crypto.randomUUID(), name: 'orden-compra-ejemplo.pdf', size: '240 KB' })}
        onSave={(process, staged) => {
          const o = byId(docs)!
          patch(o.id, { process, documents: [...o.documents, ...staged.flatMap((d) => d.files.map((f) => ({ key: f.key, type: d.type, name: f.name, size: f.size, reference: d.reference || undefined, isImage: !f.name.endsWith('.pdf') })))] })
          setDocs(undefined); notify('Documentos guardados.')
        }} />

      <OrderActionDialog kind={action?.kind} order={action?.kind === 'verify' ? undefined : byId(action?.id)} online={action?.kind === 'verify' ? online.find((o) => o.id === action.id) : undefined}
        issue={action?.issue} onClose={() => setAction(undefined)}
        onConfirm={(v) => {
          if (!action) return
          const o = byId(action.id)
          if (action.kind === 'advance' && o) {
            const amount = Math.round(Number(v.amount) * 100)
            const paid = o.paid + amount
            patch(o.id, { paid, payment: payment(o.total, paid, o.status), payments: [...o.payments, { key: crypto.randomUUID(), method: `Anticipo · ${v.method}`, amount, at: 'Hoy' }], activity: [{ text: `Anticipo de ${money(amount)} por ${v.method}`, at: 'Hoy' }, ...o.activity] })
            notify('Anticipo registrado.')
          } else if (action.kind === 'edit' && o) {
            patch(o.id, { subject: v.subject, request: { ...o.request, unit: v.unit, responsible: v.responsible } }); notify('Pedido actualizado.')
          } else if (action.kind === 'resolve' && o) {
            patch(o.id, { issues: o.issues.filter((i) => i !== action.issue), activity: [{ text: `${action.issue}: ${v.reason}`, at: 'Hoy' }, ...o.activity] }); notify('Decisión guardada.')
          } else if (action.kind === 'verify') {
            setOnline(online.map((x) => (x.id === action.id ? { ...x, stage: 1 } : x))); notify('Pago verificado.')
          }
          setAction(undefined)
        }} />

      <ConfirmDialog open={Boolean(confirm)} onClose={() => setConfirm(undefined)} icon={MessageSquare}
        title={confirm?.kind === 'reject' ? 'Rechazar pedido online' : 'Comentar pedido'} subtitle={confirm?.id}
        reasonLabel={confirm?.kind === 'reject' ? 'Motivo' : 'Comentario'} danger={confirm?.kind === 'reject'}
        confirmLabel={confirm?.kind === 'reject' ? 'Rechazar pedido' : 'Guardar comentario'}
        onConfirm={(text) => {
          if (confirm?.kind === 'comment') { const o = byId(confirm.id); if (o) patch(o.id, { activity: [{ text: `Comentario: ${text}`, at: 'Hoy' }, ...o.activity] }); notify('Comentario guardado.') }
          else { setOnline(online.filter((o) => o.id !== confirm?.id)); notify('Pedido online rechazado.') }
          setConfirm(undefined)
        }} />
    </>
  )
}
