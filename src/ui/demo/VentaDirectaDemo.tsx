import { useState } from 'react'
import { Ban, Clock3, FileX } from 'lucide-react'
import { NewVtdDialog, VentaDirectaView, VtdAdjustDialog, VtdDeliveryDialog, VtdTicketDialog, type VtdAction, type VtdScope } from '../venta-directa/VentaDirectaView'
import { vtdTotal, type VtdLine, type VtdSale } from '../venta-directa/types'
import { CheckoutDialog } from '../venta/CheckoutDialog'
import type { CheckoutMethod } from '../venta/types'
import { ConfirmDialog } from '../shared/Forms'
import { Control, PrefixSelect, TextInput } from '../primitives/Inputs'
import { money } from '../format'
import type { ModuleKey } from '../shell/navigation'

interface DemoProps { notify: (m: string) => void; onGo: (m: ModuleKey) => void }
const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const CATALOG = [
  { key: 'PAP-CAR-75', name: 'Papel bond carta', sku: 'PAP-CAR-75', pack: 'Resma × 500 hojas', price: 5300 },
  { key: 'LAP-HB-012', name: 'Lápiz negro HB', sku: 'LAP-HB-012', pack: 'Caja × 12', price: 2800 },
  { key: 'TUK-CAR-100', name: 'Cuaderno Tuki Carta', sku: 'TUK-CAR-100', pack: 'Caja × 24', price: 18200 },
  { key: 'MAR-PER-N', name: 'Marcador permanente negro', sku: 'MAR-PER-N', pack: 'Caja × 12', price: 7200 },
]
const line = (i: number, qty: number): VtdLine => ({ ...CATALOG[i], qty })
const created = (at: string) => [{ label: 'Venta registrada en Caja', at }]
const SALES: VtdSale[] = [
  { id: 'VTD-2026-00147', customer: 'Sofía Méndez', created: '09:08', ageLabel: 'Abierta hace 4 min', stage: 'atCash', payment: 'paid', paid: 36400, method: 'Efectivo', lines: [line(2, 2)], timeline: [...created('09:08'), { label: 'Almacén envió el material a Caja', at: '09:11' }] },
  { id: 'VTD-2026-00146', customer: 'Elena Rojas', created: '08:53', ageLabel: 'Abierta hace 19 min', stage: 'requested', payment: 'unpaid', paid: 0, shortage: { lineKey: 'PAP-CAR-75', available: 5, at: '09:05' }, lines: [line(0, 6), line(1, 2)], timeline: [...created('08:53'), { label: 'Almacén reportó faltante', at: '09:05' }] },
  { id: 'VTD-2026-00145', customer: 'Marcos Flores', created: '08:49', ageLabel: 'Abierta hace 23 min', stage: 'requested', payment: 'paid', paid: 21600, method: 'QR', lines: [line(3, 3)], timeline: created('08:49') },
  { id: 'VTD-2026-00144', customer: 'Mostrador', created: '08:43', ageLabel: 'Abierta hace 29 min', stage: 'atCash', payment: 'later', paid: 0, later: { reason: 'El cliente vuelve a Caja al terminar su diligencia.', contact: 'Lucía Pinto' }, lines: [line(0, 4), line(1, 1)], timeline: [...created('08:43'), { label: 'Almacén envió el material a Caja', at: '08:57' }] },
  { id: 'VTD-2026-00143', customer: 'Andrea Salvatierra', created: '08:40', ageLabel: 'Abierta hace 32 min', stage: 'requested', payment: 'unpaid', paid: 0, lines: [line(1, 3), line(3, 1)], timeline: created('08:40') },
  { id: 'VTD-2026-00142', customer: 'Mostrador', created: '08:35', ageLabel: 'Abierta hace 37 min', stage: 'requested', payment: 'historical', paid: 0, lines: [line(0, 1)], timeline: created('08:35') },
  { id: 'VTD-2026-00138', customer: 'Natalia Vargas', created: '17:21', stage: 'delivered', payment: 'later', paid: 0, previous: true, shift: '03 dic · Turno tarde', later: { reason: 'Recogerá efectivo al día siguiente.', contact: '' }, lines: [line(0, 3), line(1, 2)], timeline: [...created('17:21'), { label: 'Entregada', at: '17:33' }] },
  { id: 'VTD-2026-00135', customer: 'Diego Limpias', created: '16:40', stage: 'atCash', payment: 'unpaid', paid: 0, previous: true, shift: '03 dic · Turno tarde', lines: [line(2, 2), line(3, 1)], timeline: [...created('16:40'), { label: 'Almacén envió el material a Caja', at: '16:52' }] },
]

export function VentaDirectaDemo({ notify }: DemoProps) {
  const [sales, setSales] = useState(SALES)
  const [scope, setScope] = useState<VtdScope>('current')
  const [search, setSearch] = useState('')
  const [payment, setPayment] = useState('')
  const [delivery, setDelivery] = useState('')
  const [onlyShortage, setOnlyShortage] = useState(false)
  const [selected, setSelected] = useState('VTD-2026-00146')
  const [action, setAction] = useState<{ id: string; kind: VtdAction; confirmation?: string }>()
  const [creating, setCreating] = useState(false)
  const [fiscal, setFiscal] = useState('V2')
  const [method, setMethod] = useState<CheckoutMethod['key']>('cash')
  const [received, setReceived] = useState('')
  const [contact, setContact] = useState('')

  const inScope = (x: VtdSale) => (scope === 'previous' ? Boolean(x.previous) : !x.previous)
  const shown = sales.filter((x) => inScope(x) && norm(`${x.id} ${x.customer} ${x.lines.map((l) => l.name).join(' ')}`).includes(norm(search)) &&
    (!payment || x.payment === payment) && (!delivery || x.stage === delivery) && (!onlyShortage || x.shortage))
  const current = sales.filter((x) => !x.previous)
  const toCollect = current.filter((x) => x.payment === 'unpaid')
  const sale = sales.find((x) => x.id === action?.id)
  const update = (id: string, change: Partial<VtdSale>) => setSales(sales.map((x) => (x.id === id ? { ...x, ...change } : x)))
  const close = () => setAction(undefined)
  const total = sale ? vtdTotal(sale) : 0

  return (
    <>
      <VentaDirectaView sales={shown} scope={scope} onScope={setScope} counts={{ current: current.length, previous: sales.filter((x) => x.previous).length }}
        metrics={{ open: current.length, toCollect: toCollect.reduce((a, x) => a + vtdTotal(x), 0), toCollectCount: toCollect.length, shortages: current.filter((x) => x.shortage).length }}
        search={search} onSearch={setSearch} payment={payment} onPayment={setPayment} delivery={delivery} onDelivery={setDelivery}
        onlyShortage={onlyShortage} onOnlyShortage={setOnlyShortage} selectedId={selected} onSelect={setSelected}
        onAction={(id, kind) => { setMethod('cash'); setReceived(''); setContact(''); setAction({ id, kind }) }}
        onRefresh={() => notify('Bandeja actualizada.')} onNew={() => setCreating(true)} syncLabel="Actualizado 09:12" shiftLabel="Caja 01 · Turno mañana"
        headerExtra={<PrefixSelect prefix="Totales" aria-label="Modo de totales" value={fiscal} onChange={(e) => setFiscal(e.target.value)} options={[{ value: 'V2', label: 'V2 · IVA incluido' }, { value: 'V3', label: 'V3 · IVA transparente' }]} />} />

      <VtdAdjustDialog sale={action?.kind === 'adjust' ? sale : undefined} onClose={close}
        onConfirm={(qty, reason) => { update(sale!.id, { lines: sale!.lines.map((l) => ({ ...l, qty: qty[l.key] })), shortage: undefined, timeline: [...sale!.timeline, { label: `Cantidades ajustadas · ${reason}`, at: 'Ahora' }] }); close(); notify('Cantidades ajustadas.') }} />
      <VtdDeliveryDialog sale={action?.kind === 'delivery' ? sale : undefined} onClose={close} />
      <VtdTicketDialog sale={action?.kind === 'ticket' ? sale : undefined} company="Cation · Trinidad" confirmation={action?.confirmation} onClose={close} onPrint={() => notify('Ticket enviado a la impresora.')} />
      <CheckoutDialog open={action?.kind === 'pay'} onClose={close} title="Cobrar venta directa" subtitle={sale ? `${sale.id} · ${sale.customer}` : ''}
        total={total} method={method} onMethod={setMethod} received={received} onReceived={setReceived}
        change={Math.max(0, Math.round(Number(received || 0) * 100) - total)} confirmDisabled={method === 'cash' && Math.round(Number(received || 0) * 100) < total}
        mixedFields={<p>Aquí van los campos de PagoMixtoFields.</p>}
        onConfirm={() => { const m = { cash: 'Efectivo', qr: 'QR', transfer: 'Transferencia', mixed: 'Pago mixto' }[method]; update(sale!.id, { payment: 'paid', paid: total, method: m, later: undefined }); setAction({ id: sale!.id, kind: 'ticket', confirmation: `Cobro registrado · ${money(total)} por ${m}.` }) }} />
      <ConfirmDialog open={action?.kind === 'later'} onClose={close} icon={Clock3} title="Marcar pago posterior" subtitle={sale && `${sale.id} · ${sale.customer}`}
        notice={{ tone: 'blue', icon: Clock3, text: 'Registra por qué se entregará antes de cobrar.' }} reasonLabel="Motivo" confirmLabel="Marcar pago posterior"
        onConfirm={(reason) => { update(sale!.id, { payment: 'later', later: { reason, contact } }); close(); notify('Venta marcada con pago posterior.') }}>
        <Control label="Se lleva el material (nombre o contacto)" large><TextInput value={contact} onChange={(e) => setContact(e.target.value)} /></Control>
      </ConfirmDialog>
      <ConfirmDialog open={action?.kind === 'reject'} onClose={close} icon={Ban} danger title="Rechazar entrega de Almacén" subtitle={sale && `${sale.id} · ${sale.customer}`}
        notice={{ tone: 'red', icon: Ban, text: sale?.stage === 'atCash' ? 'El material quedará en retorno a Almacén.' : 'Se cancelará la solicitud de preparación.' }}
        reasonLabel="Motivo" confirmLabel="Confirmar rechazo"
        onConfirm={() => { setSales(sales.filter((x) => x.id !== sale!.id)); close(); notify('Venta directa rechazada.') }} />
      <ConfirmDialog open={action?.kind === 'cancel'} onClose={close} icon={FileX} title="Solicitar anulación" subtitle={sale && `${sale.id} · ${sale.customer}`}
        blocked={Boolean(sale?.cancelRequested)}
        notice={sale?.cancelRequested ? { tone: 'amber', icon: FileX, text: `Solicitud registrada · ${sale.cancelRequested}` } : { tone: 'blue', text: 'La venta queda en la bandeja mientras gerencia revisa la solicitud.' }}
        reasonLabel="Motivo" confirmLabel="Enviar solicitud"
        onConfirm={(reason) => { update(sale!.id, { cancelRequested: reason }); close(); notify('Solicitud de anulación enviada.') }} />
      <NewVtdDialog open={creating} onClose={() => setCreating(false)} location="Almacén Central · Ventas Directas" catalog={CATALOG}
        onSubmit={(customer, qty) => {
          const id = `VTD-2026-00${148 + sales.length - SALES.length}`
          setSales([{ id, customer, created: 'Ahora', ageLabel: 'Abierta hace 0 min', stage: 'requested', payment: 'unpaid', paid: 0, lines: CATALOG.map((c) => ({ ...c, qty: qty[c.key] ?? 0 })).filter((l) => l.qty > 0), timeline: created('Ahora') }, ...sales])
          setSelected(id); setScope('current'); setCreating(false); notify('Solicitud enviada a Almacén.')
        }} />
    </>
  )
}
