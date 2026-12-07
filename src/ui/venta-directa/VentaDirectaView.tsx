import { useEffect, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import {
  Ban, Check, ChevronDown, Clock3, ClipboardList, FileX, HandCoins, History, MapPin, PackageCheck, Plus, Printer, RefreshCw,
  Send, SlidersHorizontal, TriangleAlert, Warehouse, X,
} from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState, Glyph, MetricCard, Notice, Surface, TotalBand } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Dialog } from '../primitives/Dialog'
import { Control, QtyStepper, Segmented, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { money, plural } from '../format'
import { TextArea } from '../shared/Forms'
import { EndCell, LineItems, MainCell, MetricsRow, RowChevron, SectionTitle, StatusTiles, TableList, TrayLayout, TrayPanel } from '../shared/Tray'
import { VTD_PAYMENT, VTD_STAGE, vtdTotal, type VtdSale } from './types'
import s from './VentaDirecta.module.css'

export type VtdScope = 'current' | 'previous'
export type VtdAction = 'pay' | 'adjust' | 'delivery' | 'later' | 'reject' | 'cancel' | 'ticket'

export interface VentaDirectaViewProps {
  sales: VtdSale[]
  scope: VtdScope
  onScope: (s: VtdScope) => void
  counts: { current: number; previous: number }
  metrics: { open: number | string; toCollect: number | null; toCollectCount: number; shortages: number | string }
  deliveryOptions?: Option[]
  refreshing?: boolean
  /** Hay una acción en curso sobre la venta seleccionada. */
  busy?: boolean
  emptyState?: ReactNode
  search: string
  onSearch: (v: string) => void
  payment: string
  onPayment: (v: string) => void
  delivery: string
  onDelivery: (v: string) => void
  onlyShortage: boolean
  onOnlyShortage: (v: boolean) => void
  selectedId?: string
  onSelect: (id: string) => void
  onAction: (id: string, action: VtdAction) => void
  onRefresh: () => void
  onNew?: () => void
  syncLabel: string
  shiftLabel: string
  headerExtra?: ReactNode
}

const PAYMENT_OPTIONS: Option[] = [{ value: '', label: 'Cobro' }, ...Object.entries(VTD_PAYMENT).map(([value, v]) => ({ value, label: v.label }))]
const DELIVERY_OPTIONS: Option[] = [{ value: '', label: 'Entrega' }, ...Object.entries(VTD_STAGE).map(([value, v]) => ({ value, label: v.label }))]
const entregaDe = (sale: VtdSale) => (sale.delivery === undefined ? VTD_STAGE[sale.stage] : sale.delivery)

/** Venta Directa: Caja registra el cobro, Almacén verifica y autoriza la salida. */
export function VentaDirectaView(p: VentaDirectaViewProps) {
  const sale = p.sales.find((x) => x.id === p.selectedId)
  return (
    <>
      <PageHeader title="Venta Directa" description="Caja registra el cobro. Almacén verifica y autoriza la salida." actions={
        <div className={s.headTools}>
          <div className={s.sync}>{p.syncLabel}<Button size="lg" icon={RefreshCw} disabled={p.refreshing} onClick={p.onRefresh}>{p.refreshing ? 'Actualizando…' : 'Actualizar'}</Button>{p.onNew && <Button size="lg" variant="primary" icon={Plus} onClick={p.onNew}>Nueva venta</Button>}</div>
          {p.headerExtra}
        </div>} />
      <MetricsRow>
        <MetricCard icon={ClipboardList} value={p.metrics.open} label="Abiertas en este turno" onClick={() => p.onScope('current')} />
        <MetricCard icon={HandCoins} tone="violet" value={p.metrics.toCollect === null ? '—' : money(p.metrics.toCollect)} label={`${plural(p.metrics.toCollectCount, 'venta')} por cobrar`} onClick={() => p.onPayment('unpaid')} />
        <MetricCard icon={TriangleAlert} tone="amber" value={p.metrics.shortages} label="Con faltante de Almacén" onClick={() => p.onOnlyShortage(true)} />
      </MetricsRow>
      <TrayLayout variant="wide" side={sale ? <SaleSummary sale={sale} busy={p.busy} onAction={(a) => p.onAction(sale.id, a)} /> : <Surface><EmptyState icon={Warehouse} tone="green" title="Elige una venta directa" /></Surface>}>
        <TrayPanel title="Bandeja de ventas" fillSearch
          headExtra={<Segmented size="sm" label="Turno" value={p.scope} onChange={p.onScope}
            items={[{ key: 'current', label: 'Turno actual', icon: Clock3, count: p.counts.current }, { key: 'previous', label: 'Otros turnos', icon: History, count: p.counts.previous }]} />}
          search={{ value: p.search, onChange: p.onSearch, placeholder: 'Buscar VTD, cliente o producto' }}
          filters={<>
            <SelectField autoWidth aria-label="Cobro" options={PAYMENT_OPTIONS} value={p.payment} onChange={(e) => p.onPayment(e.target.value)} />
            <SelectField autoWidth aria-label="Entrega" options={p.deliveryOptions ?? DELIVERY_OPTIONS} value={p.delivery} onChange={(e) => p.onDelivery(e.target.value)} />
            <Button size="lg" icon={TriangleAlert} aria-pressed={p.onlyShortage} variant={p.onlyShortage ? 'soft' : 'default'} onClick={() => p.onOnlyShortage(!p.onlyShortage)}>Con faltante</Button>
          </>}
          footer={<><span>{plural(p.sales.length, 'venta')}</span><span>{p.shiftLabel}</span></>}>
          <TableList label="Ventas directas" rows={p.sales} rowKey={(x) => x.id} selectedKey={p.selectedId} onSelect={(x) => p.onSelect(x.id)} rowLabel={(x) => `${x.number ?? x.id} · ${x.customer}`}
            template="minmax(0,1.5fr) minmax(110px,.8fr) minmax(130px,1fr) minmax(90px,.7fr) 16px"
            columns={[{ label: 'Venta / cliente' }, { label: 'Cobro' }, { label: 'Entrega', hideSm: true }, { label: 'Total', align: 'end' }, { label: '', hideSm: true }]}
            cells={(x) => [
              <MainCell title={x.customer} subtitle={`${x.number ?? x.id} · ${x.created}`} />,
              <Badge dot tone={VTD_PAYMENT[x.payment].tone}>{VTD_PAYMENT[x.payment].label}</Badge>,
              <span className={s.cellStack}>{entregaDe(x) ? <Badge dot tone={entregaDe(x)!.tone}>{entregaDe(x)!.label}</Badge> : <span>—</span>}{(x.shortage || x.shortageText) && <span className={s.shortageNote}><TriangleAlert aria-hidden />Faltante reportado</span>}</span>,
              <EndCell value={money(vtdTotal(x))} />, <RowChevron />,
            ]}
            empty={p.emptyState ?? <EmptyState icon={Warehouse} title="Sin ventas para estos filtros" />} />
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

function SaleSummary({ sale, busy, onAction }: { sale: VtdSale; busy?: boolean; onAction: (a: VtdAction) => void }) {
  const total = vtdTotal(sale)
  const due = sale.payment === 'paid' ? 0 : total - sale.paid
  const short = sale.shortage && sale.lines.find((l) => l.key === sale.shortage!.lineKey)
  const billable = sale.payment !== 'paid' && sale.payment !== 'historical'
  const adjustable = !sale.previous && sale.stage === 'requested'
  const can = sale.actions ?? {
    pay: billable, adjust: Boolean(sale.shortage) && adjustable, later: billable && sale.payment !== 'later',
    reject: sale.stage !== 'delivered', delivery: true, ticket: true, cancel: true, cancelLabel: 'Solicitar anulación',
  }
  const shortage = Boolean(sale.shortage || sale.shortageText)
  const primary: [string, VtdAction, typeof HandCoins] = shortage && can.adjust ? ['Ajustar cantidades', 'adjust', SlidersHorizontal] : can.pay ? ['Cobrar', 'pay', HandCoins] : ['Ver ticket', 'ticket', Printer]
  const delivery = entregaDe(sale)
  const showPrimary = primary[1] !== 'ticket' || can.ticket
  return (
    <Surface aria-label="Resumen rápido">
      <div className={s.summary}>
        <div className={s.summaryHead}><div><small>Resumen rápido</small><h3>{sale.customer}</h3><small>{sale.number ?? sale.id}{sale.shift ? ' · ' + sale.shift : ''}</small></div><Glyph icon={Warehouse} tone="green" /></div>
        <div className={s.money}>
          <div><span>Total de la venta</span><strong className="sx-num">{money(total)}</strong></div>
          {sale.payment !== 'historical' && <>
            <div><span>Cobrado</span><strong className="sx-num">{money(sale.payment === 'paid' ? total : sale.paid)}</strong></div>
            <div><span>Saldo pendiente</span><strong className="sx-num">{money(due)}</strong></div>
          </>}
        </div>
        <StatusTiles tiles={[
          { label: 'Cobro', value: <Badge tone={VTD_PAYMENT[sale.payment].tone} icon={HandCoins}>{VTD_PAYMENT[sale.payment].label}</Badge> },
          ...(delivery ? [{ label: 'Entrega', value: <Badge tone={delivery.tone} icon={PackageCheck}>{delivery.label}</Badge> }] : []),
        ]} />
        {short && sale.shortage && <div className={s.shortage} role="status"><strong><TriangleAlert aria-hidden />Almacén tiene {sale.shortage.available} de {short.qty}</strong><span>{short.name} · {short.pack}</span></div>}
        {sale.shortageText && <div className={s.shortage} role="status"><strong><TriangleAlert aria-hidden />{sale.shortageText}</strong></div>}
        {sale.later && <Notice icon={Clock3}>Pago posterior · {sale.later.reason}{sale.later.contact ? ` Se lo lleva ${sale.later.contact}.` : ''}</Notice>}
        {sale.cancelRequested && <Notice tone="amber" icon={FileX}>Anulación solicitada · {sale.cancelRequested}</Notice>}
        {sale.lines.length > 0 && <>
          <SectionTitle>Productos de la venta</SectionTitle>
          <LineItems label="Productos" items={sale.lines.filter((l) => l.qty > 0).map((l) => ({ key: l.key, name: `${l.qty} × ${l.name}`, detail: l.pack, amount: money(l.qty * l.price) }))} />
        </>}
        {sale.ageLabel && <span className={s.age}><Clock3 aria-hidden />{sale.ageLabel}</span>}
      </div>
      <div className={s.actions}>
        {showPrimary && <Button variant="primary" size="lg" icon={primary[2]} disabled={busy} onClick={() => onAction(primary[1])}>{primary[0]}</Button>}
        {can.ticket && primary[1] !== 'ticket' && <Button size="lg" icon={Printer} disabled={busy} onClick={() => onAction('ticket')}>Ver ticket</Button>}
        {can.delivery && <Button size="lg" icon={PackageCheck} disabled={busy} onClick={() => onAction('delivery')}>Consultar entrega</Button>}
      </div>
      {(can.adjust || can.later || can.reject || can.cancel || (can.pay && primary[1] !== 'pay')) && <details className={s.more}>
        <summary>Más acciones<ChevronDown aria-hidden /></summary>
        <div>
          {can.pay && primary[1] !== 'pay' && <Button icon={HandCoins} disabled={busy} onClick={() => onAction('pay')}>Cobrar</Button>}
          {can.adjust && primary[1] !== 'adjust' && <Button icon={SlidersHorizontal} disabled={busy} onClick={() => onAction('adjust')}>Ajustar cantidades</Button>}
          {can.later && <Button icon={Clock3} disabled={busy} onClick={() => onAction('later')}>Pago posterior</Button>}
          {can.reject && <Button variant="danger" icon={Ban} disabled={busy} onClick={() => onAction('reject')}>Rechazar</Button>}
          {can.cancel && <Button variant="danger" icon={FileX} disabled={busy} onClick={() => onAction('cancel')}>{can.cancelLabel}</Button>}
        </div>
      </details>}
    </Surface>
  )
}

/* ============================ Diálogos ============================ */
export interface VtdAdjustDialogProps { sale?: VtdSale; onClose: () => void; onConfirm: (quantities: Record<string, number>, reason: string) => void }
/** Reduce cantidades a lo que Almacén puede preparar. */
export function VtdAdjustDialog(p: VtdAdjustDialogProps) {
  return p.sale ? <AdjustForm key={p.sale.id} {...p} sale={p.sale} /> : null
}
function AdjustForm({ sale, onClose, onConfirm }: VtdAdjustDialogProps & { sale: VtdSale }) {
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(sale.lines.map((l) => [l.key, sale.shortage?.lineKey === l.key ? sale.shortage.available : l.qty])))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const short = sale.shortage && sale.lines.find((l) => l.key === sale.shortage!.lineKey)
  const total = sale.lines.reduce((a, l) => a + (qty[l.key] ?? 0) * l.price, 0)
  return (
    <Dialog open onClose={onClose} title="Ajustar cantidades" subtitle={`${sale.id} · ${sale.customer}`} icon={SlidersHorizontal} error={error}
      onSubmit={() => (reason.trim().length < 3 ? setError('Escribe el motivo del ajuste.') : onConfirm(qty, reason.trim()))}
      footer={<><Button size="lg" icon={X} onClick={onClose}>Cancelar</Button><Button size="lg" type="submit" variant="primary" icon={Check}>Confirmar ajuste</Button></>}>
      {short && sale.shortage && <div className={s.shortage}><strong><TriangleAlert aria-hidden />Almacén tiene {sale.shortage.available} de {short.qty}</strong><span>{short.name} · {short.pack}</span></div>}
      <p style={{ color: 'var(--sx-muted)', fontSize: 13 }}>Reduce las cantidades según las presentaciones que Almacén pueda preparar.</p>
      <div>{sale.lines.map((l) => (
        <div key={l.key} className={s.adjust}>
          <span><strong>{l.name}</strong><small>{l.pack}</small></span>
          <div><QtyStepper value={qty[l.key]} max={l.qty} label={l.name} onChange={(n) => setQty({ ...qty, [l.key]: Math.max(0, n) })} /><small>de {l.qty}</small></div>
        </div>
      ))}</div>
      <TotalBand label="Total ajustado" value={money(total)} />
      <Control label="Motivo" large><TextArea value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined) }} /></Control>
    </Dialog>
  )
}

export function VtdDeliveryDialog({ sale, onClose }: { sale?: VtdSale; onClose: () => void }) {
  return (
    <Dialog open={Boolean(sale)} onClose={onClose} title="Consultar entrega" subtitle={sale && `${sale.id} · ${sale.customer}`} icon={PackageCheck}
      footer={<Button size="lg" icon={X} onClick={onClose}>Cerrar</Button>}>
      {sale && <>
        <Notice icon={PackageCheck}><strong>{VTD_STAGE[sale.stage].label}</strong> · {VTD_STAGE[sale.stage].text}</Notice>
        <ol className={s.timeline}>{sale.timeline.map((t) => <li key={t.label}><span>{t.label}</span><small>{t.at}</small></li>)}</ol>
      </>}
    </Dialog>
  )
}

function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState<string>()
  useEffect(() => { let alive = true; void QRCode.toDataURL(text, { margin: 0, width: 240 }).then((url) => { if (alive) setSrc(url) }); return () => { alive = false } }, [text])
  return src ? <img src={src} alt={`QR de ${text}`} width={120} height={120} style={{ margin: '8px auto 0', imageRendering: 'pixelated' }} /> : null
}

export function VtdTicketDialog({ sale, company, onClose, onPrint, confirmation }: { sale?: VtdSale; company: string; onClose: () => void; onPrint: () => void; confirmation?: string }) {
  return (
    <Dialog open={Boolean(sale)} onClose={onClose} title="Ticket de venta directa" subtitle={sale && `${sale.id} · ${sale.customer}`} icon={Printer}
      footer={<><Button size="lg" icon={X} onClick={onClose}>Cerrar</Button><Button size="lg" variant="primary" icon={Printer} onClick={onPrint}>Imprimir</Button></>}>
      {sale && <>
        {confirmation && <Notice tone="green" icon={Check}>{confirmation}</Notice>}
        <div className={s.receipt}>
          <strong>{company}</strong><small>{sale.id} · {sale.created}</small>
          {sale.lines.filter((l) => l.qty > 0).map((l) => <div key={l.key}><span>{l.qty} × {l.name}</span><span className="sx-num">{money(l.qty * l.price)}</span></div>)}
          <div className={s.receiptTotal}><span>Total</span><span className="sx-num">{money(vtdTotal(sale))}</span></div>
          <small>{VTD_PAYMENT[sale.payment].label}{sale.method ? ' · ' + sale.method : ''}</small>
          <Qr text={sale.id} />
          <small>Presenta este QR en Almacén</small>
        </div>
      </>}
    </Dialog>
  )
}

export interface NewVtdDialogProps {
  open: boolean
  onClose: () => void
  location: string
  catalog: Array<{ key: string; name: string; pack: string; sku: string; price: number }>
  onSubmit: (customer: string, quantities: Record<string, number>) => void
}
export function NewVtdDialog(p: NewVtdDialogProps) {
  return p.open ? <NewVtdForm {...p} /> : null
}
function NewVtdForm(p: NewVtdDialogProps) {
  const [customer, setCustomer] = useState('')
  const [qty, setQty] = useState<Record<string, number>>({})
  const total = p.catalog.reduce((a, c) => a + (qty[c.key] ?? 0) * c.price, 0)
  return (
    <Dialog open onClose={p.onClose} title="Nueva venta directa" subtitle="Solicitud de Almacén desde una venta retail" icon={Warehouse} tone="green"
      onSubmit={() => total > 0 && p.onSubmit(customer.trim() || 'Mostrador', qty)}
      footer={<><Button size="lg" icon={X} onClick={p.onClose}>Cancelar</Button><Button size="lg" type="submit" variant="primary" icon={Send} disabled={total === 0}>Solicitar a Almacén</Button></>}>
      <p className={s.location}><MapPin aria-hidden />{p.location}</p>
      <Control label="Cliente retail (opcional)" large><TextInput value={customer} placeholder="Mostrador" onChange={(e) => setCustomer(e.target.value)} /></Control>
      <SectionTitle>Productos</SectionTitle>
      <div>{p.catalog.map((c) => (
        <div key={c.key} className={s.newLine}>
          <span><strong>{c.name}</strong><small>{c.pack} · {c.sku}</small></span>
          <span className="sx-num">{money(c.price)}</span>
          <TextInput type="number" min={0} inputMode="numeric" aria-label={`Cantidad de ${c.name}`} value={qty[c.key] ?? 0} onChange={(e) => setQty({ ...qty, [c.key]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
        </div>
      ))}</div>
      <TotalBand label="Total de la solicitud" value={money(total)} />
    </Dialog>
  )
}
