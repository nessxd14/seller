import type { ReactNode } from 'react'
import {
  ArrowUpRight, Boxes, Building2, ClipboardList, Coins, Columns3, FilePenLine, FileText, Globe, Image, Landmark, List, Package,
  Paperclip, Printer, RefreshCw, Store, Timer, Truck, TriangleAlert, Check, Ban, type LucideIcon,
} from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState, MetricCard, Surface } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Segmented, SelectField, type Option } from '../primitives/Inputs'
import { money, plural } from '../format'
import { DataPair } from '../primitives/Display'
import { EndCell, LineItems, MainCell, MetricsRow, StatusTiles, StackCell, TableList, TrayLayout, TrayPanel } from '../shared/Tray'
import { CHANNEL_TONE, ONLINE_STAGES, STATUS_TONE, type OnlineOrder, type OrderChannel, type OrderRecord } from './types'
import s from './Pedidos.module.css'

export const CHANNEL_ICON: Record<OrderChannel, LucideIcon> = { Institucional: Landmark, Mayoreo: Boxes, Online: Globe, Tienda: Store, Corporativo: Building2 }
export type OrdersTab = 'all' | 'online' | 'retail' | 'wholesale'
export type SummaryTab = 'overview' | 'documents'

export function ChannelBadge({ channel }: { channel: OrderChannel }) {
  return <Badge tone={CHANNEL_TONE[channel]} icon={CHANNEL_ICON[channel]}>{channel === 'Tienda' ? 'Tienda' : channel === 'Mayoreo' ? 'Mayoreo' : channel}</Badge>
}

/** Estado de cobro de la fila, con el color del semáforo (pagado / parcial / por pagar…). */
export function PaymentBadge({ payment }: { payment: OrderRecord['payment'] }) {
  return <Badge compact dot tone={payment.tone} className={s.payBadge}>{payment.label}</Badge>
}

export interface OrderFilters {
  search: string
  status: string
  payment: string
  sort: string
  onlyIssues: boolean
}

export interface PedidosBaseProps {
  tab: OrdersTab
  onTab: (t: OrdersTab) => void
  syncLabel: string
  onRefresh: () => void
  headerExtra?: ReactNode
  /* Pedidos (Todos/Retail/Wholesale) */
  orders: OrderRecord[]
  metrics: { orders: number | string; withIssues: number | string; onlineToVerify: number | string }
  /** Rótulo y destino de la tercera cifra cuando no es la de pagos online. */
  verifyMetric?: { label: string; onClick: () => void }
  sortOptions?: Option[]
  extraFilters?: ReactNode
  showIssuesFilter?: boolean
  rowLabel?: (order: OrderRecord) => string
  emptyState?: ReactNode
  /** Contenido de la pestaña Documentos del resumen cuando la lista no trae los archivos. */
  summaryDocuments?: ReactNode
  filters: OrderFilters
  onFilters: (patch: Partial<OrderFilters>) => void
  statusOptions: Option[]
  paymentOptions: Option[]
  selectedId?: string
  onSelect: (id: string) => void
  summaryTab: SummaryTab
  onSummaryTab: (t: SummaryTab) => void
  onOpenDetail: (id: string) => void
  onAttach: (id: string) => void
  onAdvance?: (id: string) => void
  onEdit?: (id: string) => void
  onPrint?: (id: string) => void
  onReviewIssues: (id: string) => void
}

/** Pestaña Online: sin estas props no se ofrece. */
export interface PedidosOnlineProps {
  online: OnlineOrder[]
  onlineMetrics: { toVerify: number; expiring: number; inWarehouse: number; ready: number }
  onlineView: 'list' | 'board'
  onOnlineView: (v: 'list' | 'board') => void
  onlineSelectedId?: string
  onOnlineSelect: (id: string) => void
  onVerify: (id: string) => void
  onExtend: (id: string) => void
  onReject: (id: string) => void
  onProof: (id: string) => void
  onAdvanceOnline: (id: string) => void
}

export type PedidosViewProps = PedidosBaseProps & Partial<PedidosOnlineProps>
type OnlineSectionProps = PedidosBaseProps & PedidosOnlineProps

const TABS = [
  { key: 'all' as const, label: 'Todos', icon: List }, { key: 'online' as const, label: 'Online', icon: Globe },
  { key: 'retail' as const, label: 'Retail', icon: Store }, { key: 'wholesale' as const, label: 'Wholesale', icon: Boxes },
]

/** Pedidos: bandeja con resumen rápido; en la pestaña Online, lista o tablero con verificación de pagos. */
export function PedidosView(p: PedidosViewProps) {
  const hasOnline = p.online !== undefined
  const online = hasOnline && p.tab === 'online'
  return (
    <>
      <PageHeader title={online ? 'Pedidos Online' : 'Pedidos'} description="Seguimiento de pedidos, despacho y cobros." actions={
        <div className={s.headTools}>
          <div className={s.sync}>{online ? 'WhatsApp · demo' : p.syncLabel}<Button size="lg" icon={RefreshCw} onClick={p.onRefresh}>{online ? 'Actualizar pedidos' : 'Actualizar cobros'}</Button></div>
          {p.headerExtra}
        </div>} />
      <Segmented className={s.channels} label="Canal" value={p.tab} onChange={p.onTab} items={TABS.filter((t) => hasOnline || t.key !== 'online')} />
      {online ? <OnlineSection {...(p as OnlineSectionProps)} /> : <OrdersSection {...p} />}
    </>
  )
}

/* ============================ Pedidos ============================ */
function OrdersSection(p: PedidosBaseProps) {
  const order = p.orders.find((o) => o.id === p.selectedId)
  const f = p.filters
  return (
    <>
      <MetricsRow>
        <MetricCard icon={ClipboardList} value={p.metrics.orders} label="Pedidos" />
        <MetricCard icon={TriangleAlert} tone="amber" value={p.metrics.withIssues} label="Con avisos de almacén" onClick={() => p.onFilters({ onlyIssues: true })} />
        <MetricCard icon={Coins} tone="violet" value={p.metrics.onlineToVerify} label={p.verifyMetric?.label ?? 'Pagos online por verificar'} onClick={p.verifyMetric?.onClick ?? (() => p.onTab('online'))} />
      </MetricsRow>
      <TrayLayout variant="wide" side={order ? <OrderSummary order={order} {...p} /> : <Surface><EmptyState icon={ClipboardList} title="Elige un pedido" /></Surface>}>
        <TrayPanel title="Bandeja de pedidos" footer={<span>{plural(p.orders.length, 'pedido')}</span>}
          search={{ value: f.search, onChange: (search) => p.onFilters({ search }), placeholder: 'Buscar pedido o cliente' }}
          filters={<>
            <SelectField autoWidth aria-label="Estado" options={p.statusOptions} value={f.status} onChange={(e) => p.onFilters({ status: e.target.value })} />
            <SelectField autoWidth aria-label="Cobro" options={p.paymentOptions} value={f.payment} onChange={(e) => p.onFilters({ payment: e.target.value })} />
            <SelectField autoWidth aria-label="Orden" options={p.sortOptions ?? [{ value: 'activity', label: 'Reciente' }, { value: 'number', label: 'Número' }, { value: 'total', label: 'Total' }]} value={f.sort} onChange={(e) => p.onFilters({ sort: e.target.value })} />
            {p.showIssuesFilter !== false && <Button size="lg" icon={TriangleAlert} aria-pressed={f.onlyIssues} variant={f.onlyIssues ? 'soft' : 'default'} onClick={() => p.onFilters({ onlyIssues: !f.onlyIssues })}>Con avisos</Button>}
            {p.extraFilters}
          </>}>
          <TableList label="Pedidos" rows={p.orders} rowKey={(o) => o.id} selectedKey={p.selectedId} onSelect={(o) => p.onSelect(o.id)} rowLabel={p.rowLabel}
            template="minmax(0,1.6fr) minmax(110px,.8fr) minmax(110px,.9fr) minmax(100px,.8fr) 40px"
            columns={[{ label: 'Pedido / cliente' }, { label: 'Canal', hideSm: true }, { label: 'Estado' }, { label: 'Total', align: 'end' }, { label: <Paperclip className={s.attachHead} aria-label="Documentos" />, align: 'end', hideSm: true }]}
            cells={(o) => [
              <MainCell title={o.customer} subtitle={`${o.number ?? o.id} · ${o.date}`} />,
              <ChannelBadge channel={o.channel} />,
              <StackCell>
                <Badge tone={o.statusTone ?? STATUS_TONE[o.status]} icon={o.issues.length ? TriangleAlert : undefined}>{o.status}</Badge>
                {o.warning && <span title={o.warning.title}><Badge tone="amber" icon={TriangleAlert}>{o.warning.label}</Badge></span>}
              </StackCell>,
              <EndCell value={o.total == null ? '—' : money(o.total)} note={<PaymentBadge payment={o.payment} />} />,
              o.canAttach === false ? <span /> : <Button size="sm" className={s.attach} icon={Paperclip} aria-label={o.attachLabel ?? `Documentos de ${o.id}`} onClick={(e) => { e.stopPropagation(); p.onAttach(o.id) }}>{(o.documentCount ?? o.documents.length) || ''}</Button>,
            ]}
            empty={p.emptyState ?? <EmptyState icon={ClipboardList} title="Sin pedidos para estos filtros" />} />
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

function OrderSummary({ order: o, ...p }: { order: OrderRecord } & PedidosBaseProps) {
  const balance = o.total == null || o.status === 'Cancelado' ? null : Math.max(0, o.total - o.paid)
  return (
    <Surface aria-label="Panel rápido del pedido">
      <div className={s.summary}>
        <div className={s.summaryHead}>
          <small>{o.number ?? o.id}</small><h3>{o.customer}</h3>
          <div><ChannelBadge channel={o.channel} />{o.condition && <Badge>{o.condition}</Badge>}{o.version && <Badge>Versión {o.version}</Badge>}</div>
        </div>
        <Segmented label="Panel del pedido" value={p.summaryTab} onChange={p.onSummaryTab}
          items={[{ key: 'overview', label: 'Resumen rápido', icon: List }, { key: 'documents', label: 'Documentos', icon: Paperclip, count: o.documentCount ?? o.documents.length }]} />
        {p.summaryTab === 'overview' ? <>
          {o.amounts ? (
            <div className={s.money}>
              <div><small>{o.amounts.label}</small><strong className="sx-num">{money(o.amounts.value)}</strong></div>
              {o.amounts.detail.length > 0 && <div>{o.amounts.detail.map((d) => <span key={d.label}><small>{d.label}</small><strong className="sx-num">{money(d.value)}</strong></span>)}</div>}
            </div>
          ) : o.total != null && (
            <div className={s.money}>
              <div><small>Saldo pendiente</small><strong className="sx-num">{balance == null ? '—' : money(balance)}</strong></div>
              <div><span><small>Total del pedido</small><strong className="sx-num">{money(o.total)}</strong></span><span><small>Pagado</small><strong className="sx-num">{money(o.paid)}</strong></span></div>
            </div>
          )}
          <StatusTiles tiles={o.tiles ?? [
            { label: 'Comercial', value: o.status === 'Cancelado' ? 'Cerrado' : 'Abierto' },
            { label: 'Surtido', value: `${o.picked[0]} de ${o.picked[1]} líneas`, progress: o.picked[1] ? o.picked[0] / o.picked[1] : 0 },
            { label: 'Cobro', value: o.payment.label, progress: o.total ? o.paid / o.total : undefined, tone: 'green' },
            { label: 'Devolución', value: 'Ninguna' },
          ]} />
          {o.request && (
            <section className={s.request} aria-label="Datos de la solicitud">
              <h4>Datos de la solicitud</h4>
              <StatusTiles tiles={[{ label: 'Unidad solicitante', value: o.request.unit ?? '—' }, { label: 'Responsable de la solicitud', value: o.request.responsible ?? '—' }, ...(o.request.nit ? [{ label: 'NIT', value: o.request.nit }] : [])]} />
            </section>
          )}
          {o.issues.length > 0 && <p className={s.alert}><TriangleAlert aria-hidden />{plural(o.issues.length, 'aviso de almacén', 'avisos de almacén')}<button type="button" onClick={() => p.onReviewIssues(o.id)}>Revisar</button></p>}
          {o.activity.length > 0 && <section><h4 className={s.eyebrow}>Última actividad</h4><ul className={s.activity}>{o.activity.slice(0, 2).map((a) => <li key={a.text}>{a.text}<small>{a.at}</small></li>)}</ul></section>}
        </> : p.summaryDocuments ?? (
          <div className={s.docs}>
            {o.documents.length ? o.documents.map((d) => (
              <div key={d.key} className={s.doc}><FileText aria-hidden style={{ width: 16, color: 'var(--sx-blue-text)' }} /><span><strong>{d.type}</strong><small>{d.name} · {d.size}{d.reference ? ` · ${d.reference}` : ''}</small></span></div>
            )) : <EmptyState icon={Paperclip} title="Sin documentos" description="Adjunta la orden de compra, el acta o la factura." />}
          </div>
        )}
      </div>
      <div className={s.summaryActions}>
        <Button variant="primary" size="lg" icon={ArrowUpRight} onClick={() => p.onOpenDetail(o.id)}>Abrir pedido completo</Button>
        {o.canAttachFromSummary !== false && <Button size="lg" variant="soft" icon={Paperclip} onClick={() => p.onAttach(o.id)}>Adjuntar</Button>}
        {p.onAdvance && <Button size="lg" icon={Coins} disabled={!balance} onClick={() => p.onAdvance?.(o.id)}>Registrar anticipo</Button>}
        {p.onEdit && <Button size="lg" icon={FilePenLine} onClick={() => p.onEdit?.(o.id)}>Editar</Button>}
        {p.onPrint && <Button size="lg" icon={Printer} onClick={() => p.onPrint?.(o.id)}>Imprimir A4</Button>}
      </div>
    </Surface>
  )
}

/* ============================ Online ============================ */
function OnlineSection(p: OnlineSectionProps) {
  const sel = p.online.find((o) => o.id === p.onlineSelectedId)
  const m = p.onlineMetrics
  const f = p.filters
  return (
    <>
      <MetricsRow columns={4}>
        <MetricCard icon={Coins} tone="amber" value={m.toVerify} label="Por verificar pago" />
        <MetricCard icon={Timer} tone="red" value={m.expiring} label="Reservas por vencer" />
        <MetricCard icon={Package} value={m.inWarehouse} label="En almacén" />
        <MetricCard icon={Truck} tone="green" value={m.ready} label="Listos para retiro o envío" />
      </MetricsRow>
      <TrayLayout variant="wide" side={sel ? <OnlineSummary order={sel} {...p} /> : <Surface><EmptyState icon={Globe} title="Elige un pedido online" /></Surface>}>
        <TrayPanel title="Bandeja de pedidos" footer={<span>{plural(p.online.length, 'pedido')}</span>}
          headExtra={<Segmented size="sm" label="Vista" value={p.onlineView} onChange={p.onOnlineView} items={[{ key: 'list', label: 'Lista', icon: List }, { key: 'board', label: 'Tablero', icon: Columns3 }]} />}
          search={{ value: f.search, onChange: (search) => p.onFilters({ search }), placeholder: 'Buscar pedido o cliente' }}
          filters={<Button size="lg" icon={Timer} aria-pressed={f.onlyIssues} variant={f.onlyIssues ? 'soft' : 'default'} onClick={() => p.onFilters({ onlyIssues: !f.onlyIssues })}>Por vencer</Button>}>
          {p.onlineView === 'list' ? (
            <TableList label="Pedidos online" rows={p.online} rowKey={(o) => o.id} selectedKey={p.onlineSelectedId} onSelect={(o) => p.onOnlineSelect(o.id)}
              template="minmax(0,1.6fr) minmax(90px,.6fr) minmax(130px,1fr) minmax(100px,.8fr) 40px"
              columns={[{ label: 'Pedido / cliente' }, { label: 'Canal', hideSm: true }, { label: 'Estado' }, { label: 'Total', align: 'end' }, { label: '', hideSm: true }]}
              cells={(o) => [
                <MainCell title={o.customer} subtitle={`${o.id} · ${o.delivery}`} />, <ChannelBadge channel="Online" />,
                <Badge tone={ONLINE_STAGES[o.stage].tone}>{ONLINE_STAGES[o.stage].label}</Badge>,
                <EndCell value={money(o.total)} note={o.stage === 0 ? `Reserva · ${o.deadline}` : 'Pagado'} />,
                o.proof ? <Button size="sm" className={s.attach} icon={Image} aria-label={`Comprobante de ${o.id}`} onClick={(e) => { e.stopPropagation(); p.onProof(o.id) }} /> : <span />,
              ]} />
          ) : (
            <section className={s.board} aria-label="Tablero de pedidos online">
              {ONLINE_STAGES.map((stage, i) => {
                const cards = p.online.filter((o) => o.stage === i)
                return (
                  <section key={stage.label} className={s.lane}>
                    <h3>{stage.label}<Badge tone={stage.tone}>{cards.length}</Badge></h3>
                    {cards.map((o) => (
                      <button key={o.id} type="button" className={s.card} aria-current={o.id === p.onlineSelectedId ? 'true' : undefined} onClick={() => p.onOnlineSelect(o.id)}>
                        <strong>{o.customer}</strong><small>{o.id} · {o.delivery}</small><strong className="sx-num">{money(o.total)}</strong>
                      </button>
                    ))}
                  </section>
                )
              })}
            </section>
          )}
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

function OnlineSummary({ order: o, ...p }: { order: OnlineOrder } & OnlineSectionProps) {
  const stage = ONLINE_STAGES[o.stage]
  return (
    <Surface aria-label="Detalle online">
      <div className={s.summary}>
        <div className={s.summaryHead}><small className={s.eyebrow}>Detalle online</small><h3>{o.customer}</h3><small>{o.id} · {o.delivery}</small></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><strong className="sx-num">{money(o.total)}</strong><Badge tone={stage.tone}>{stage.label}</Badge></div>
        {o.stage === 0 && o.deadline && <p className={s.reserve}><Timer aria-hidden />Reserva · {o.deadline} restantes</p>}
        {o.proof && <>
          <button type="button" className={s.proof} onClick={() => p.onProof(o.id)}><Image aria-hidden />Ver comprobante de ejemplo</button>
          <dl className={s.docs} style={{ gridTemplateColumns: '1fr 1fr' }}>
            {[['Monto recibido', money(o.proof.total)], ['Hora del pago', o.proof.time], ['Medio de pago', o.proof.bank], ['Monto pedido', money(o.total)]].map(([k, v]) => <div key={k} className={s.doc}><DataPair label={k} value={v} /></div>)}
          </dl>
        </>}
        {o.picked && <StatusTiles tiles={[{ label: 'Surtido', value: `${o.picked[0]} de ${o.picked[1]} líneas`, progress: o.picked[0] / o.picked[1] }]} columns={1} />}
        {o.lines && <><h4>Productos</h4><LineItems label="Productos" items={o.lines.map((l) => ({ ...l, amount: money(l.amount) }))} /></>}
      </div>
      <div className={s.summaryActions}>
        {o.stage === 0 ? <>
          <Button variant="primary" size="lg" icon={Check} disabled={!o.proof} onClick={() => p.onVerify(o.id)}>Verificar pago</Button>
          <Button size="lg" icon={Timer} onClick={() => p.onExtend(o.id)}>Extender reserva</Button>
          <Button size="lg" variant="danger" icon={Ban} onClick={() => p.onReject(o.id)}>Rechazar</Button>
        </> : o.stage < 4
          ? <Button variant="primary" size="lg" icon={ArrowUpRight} onClick={() => p.onAdvanceOnline(o.id)}>{['', 'Enviar a almacén', 'Marcar listo', 'Marcar entregado'][o.stage]}</Button>
          : <Button size="lg" disabled icon={Check}>Entregado</Button>}
      </div>
    </Surface>
  )
}
