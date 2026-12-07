import { useState } from 'react'
import { AuditDialog, CajaView, CloseShiftDialog, type CajaTab, type ChargeFilter, type CloseStep, type RequestFilter } from '../caja/CajaView'
import { countTotal, type AuditView, type CashCounts, type CashStage, type RequestStatus } from '../caja/types'
import { PrefixSelect } from '../primitives/Inputs'
import { formatDateTime, money } from '../format'
import { DEMO_AUDITS, DEMO_CHARGES, DEMO_REQUESTS } from './data'

const METHOD_OPTIONS = ['Efectivo', 'QR', 'Transferencia', 'Depósito', 'SIGEP', 'Cheque', 'Pago mixto'].map((m) => ({ value: m, label: m }))

/** Estado de demostración de Caja. Muestra cómo alimentar <CajaView> y sus diálogos. */
export function CajaDemo({ notify, onGo, onShiftChange }: { notify: (m: string) => void; onGo: (to: 'Venta' | 'Venta Directa') => void; onShiftChange: (open: boolean) => void }) {
  const [stage, setStage] = useState<CashStage>('open')
  const [openedAt, setOpenedAt] = useState(() => Date.now() - 2.5 * 3600 * 1000)
  const [opening, setOpening] = useState<CashCounts>({})
  const [openingZero, setOpeningZero] = useState(false)
  const [tab, setTab] = useState<CajaTab>('charges')
  const [chargeFilter, setChargeFilter] = useState<ChargeFilter>('all')
  const [methodFilter, setMethodFilter] = useState('all')
  const [requestFilter, setRequestFilter] = useState<RequestFilter>('all')
  const [requestStatus, setRequestStatus] = useState<'all' | RequestStatus>('all')
  const [audits, setAudits] = useState<AuditView[]>(DEMO_AUDITS)
  const [fiscal, setFiscal] = useState('V2')

  const [auditOpen, setAuditOpen] = useState(false)
  const [auditCounts, setAuditCounts] = useState<CashCounts>({})
  const [auditZero, setAuditZero] = useState(false)

  const [closeOpen, setCloseOpen] = useState(false)
  const [step, setStep] = useState<CloseStep>('count')
  const [counted, setCounted] = useState<CashCounts>({})
  const [countedZero, setCountedZero] = useState(false)
  const [delivered, setDelivered] = useState<CashCounts>({})
  const [receiver, setReceiver] = useState('')

  const due = audits.find((a) => a.status === 'Pendiente' || a.status === 'Vencido')
  const charges = DEMO_CHARGES.filter((c) => (chargeFilter === 'all' || c.kind === chargeFilter) && (methodFilter === 'all' || c.method === methodFilter))
  const requests = DEMO_REQUESTS.filter((r) => (requestFilter === 'all' || r.type === requestFilter) && (requestStatus === 'all' || r.status === requestStatus))
  const sum = (kinds: string[]) => DEMO_CHARGES.filter((c) => kinds.includes(c.kind) && !c.voided)
  const group = (title: string, kinds: string[]) => {
    const rows = sum(kinds)
    const methods = [...new Set(rows.map((r) => r.method))].map((method) => ({ method, amount: rows.filter((r) => r.method === method).reduce((a, r) => a + r.amount, 0) }))
    return { title, amount: rows.reduce((a, r) => a + r.amount, 0), count: rows.length, methods }
  }

  return (
    <>
      <CajaView
        profileLabel="Mi turno de caja"
        headerExtra={<PrefixSelect prefix="Totales" aria-label="Modo de totales" value={fiscal} onChange={(e) => setFiscal(e.target.value)}
          options={[{ value: 'V2', label: 'V2 · IVA incluido' }, { value: 'V3', label: 'V3 · IVA transparente' }]} />}
        stage={stage}
        register={{ name: 'Caja Tienda', branch: 'Sucursal Central', available: true }}
        onDeclare={() => setStage('opening')}
        opening={{
          counts: opening, onCount: (d, q) => setOpening({ ...opening, [d]: q }), drawerEmpty: openingZero, onDrawerEmpty: setOpeningZero,
          canSubmit: countTotal(opening) > 0 || openingZero,
          onCancel: () => setStage('idle'),
          onSubmit: () => { setOpenedAt(Date.now()); setStage('open'); onShiftChange(true); notify('Turno abierto.') },
        }}
        shift={{ registerName: 'Caja Tienda', openedLabel: `Abierta el ${formatDateTime(openedAt)}`, number: '#01' }}
        onCloseShift={() => { setStep('count'); setCounted({}); setDelivered({}); setReceiver(''); setCountedZero(false); setCloseOpen(true) }}
        breakdown={[group('Mostrador (VTA)', ['VTA']), group('Ventas directas (VTD)', ['VTD']), group('Pagos y anticipos de clientes', ['Pedido', 'Anticipo'])]}
        audits={audits}
        dueAudit={due && { number: due.number, of: audits.length, late: due.status === 'Vencido' }}
        auditTimer={due ? 'Quedan 18 min' : undefined}
        onRegisterAudit={() => { setAuditCounts({}); setAuditZero(false); setAuditOpen(true) }}
        tab={tab} onTab={setTab}
        charges={charges} chargeFilter={chargeFilter} onChargeFilter={setChargeFilter}
        methodFilter={methodFilter} onMethodFilter={setMethodFilter} methodOptions={[{ value: 'all', label: 'Todos los métodos' }, ...METHOD_OPTIONS]}
        onOpenCharge={(id) => notify(`Detalle del cobro ${DEMO_CHARGES.find((c) => c.id === id)?.reference}.`)}
        onGoVenta={() => onGo('Venta')} onGoVentaDirecta={() => onGo('Venta Directa')}
        requests={requests} requestFilter={requestFilter} onRequestFilter={setRequestFilter}
        requestStatus={requestStatus} onRequestStatus={setRequestStatus}
        onOpenRequest={(id) => notify(`Detalle de la solicitud ${id}.`)}
      />

      <AuditDialog open={auditOpen} onClose={() => setAuditOpen(false)} number={due?.number ?? 0} late={due?.status === 'Vencido'}
        counts={auditCounts} onCount={(d, q) => setAuditCounts({ ...auditCounts, [d]: q })} drawerEmpty={auditZero} onDrawerEmpty={setAuditZero}
        canSubmit={countTotal(auditCounts) > 0 || auditZero}
        onSubmit={() => {
          setAudits(audits.map((a) => a === due ? { ...a, status: 'Registrado', counted: countTotal(auditCounts), expected: null, result: 'Lo revisa administración' } : a))
          setAuditOpen(false); notify('El arqueo ya no está pendiente.')
        }} />

      <CloseShiftDialog open={closeOpen} onClose={() => setCloseOpen(false)} step={step}
        counted={counted} onCounted={(d, q) => setCounted({ ...counted, [d]: q })} drawerEmpty={countedZero} onDrawerEmpty={setCountedZero}
        delivered={delivered} onDelivered={(d, q) => setDelivered({ ...delivered, [d]: q })} receiver={receiver} onReceiver={setReceiver}
        canContinue={step === 'count' ? countTotal(counted) > 0 || countedZero : step === 'deliver' ? countTotal(delivered) === 0 || receiver.trim().length > 1 : true}
        onBack={() => setStep(step === 'confirm' ? 'deliver' : 'count')}
        onNext={() => setStep(step === 'count' ? 'deliver' : 'confirm')}
        onSkipDeliver={() => { setDelivered({}); setStep('confirm') }}
        onConfirm={() => { setCloseOpen(false); setStage('idle'); setOpening({}); onShiftChange(false); notify(`Turno cerrado · quedan ${money(countTotal(counted) - countTotal(delivered))} en el cajón.`) }} />
    </>
  )
}
