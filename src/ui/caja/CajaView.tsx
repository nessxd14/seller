import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight, ClipboardList, Clock3, Lock, ReceiptText, Store, Wallet } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, DataPair, EmptyState, Glyph, Surface, SurfaceHead, type Tone } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Segmented, SelectField, type Option } from '../primitives/Inputs'
import { cx, money } from '../format'
import { CashCountForm, type CashCountFormProps } from './CashCountForm'
import type { AuditStatus, AuditView, BreakdownGroup, CashStage, ChargeKind, ChargeView, RegisterView, RequestStatus, RequestType, RequestView, ShiftView } from './types'
import s from './Caja.module.css'

export { CashCountForm } from './CashCountForm'
export type { CashCountFormProps } from './CashCountForm'
export { CloseShiftDialog, AuditDialog } from './CajaDialogs'
export type { CloseShiftDialogProps, AuditDialogProps, CloseStep } from './CajaDialogs'

export type ChargeFilter = 'all' | ChargeKind
export type RequestFilter = 'all' | RequestType
export type CajaTab = 'charges' | 'requests'

export interface CajaViewProps {
  /** «Mi turno de caja» / «Vista de administración». */
  profileLabel: string
  /** Selector «Totales V2/V3», si aplica. */
  headerExtra?: ReactNode
  stage: CashStage

  /* stage: idle */
  register: RegisterView
  onDeclare: () => void

  /* stage: opening */
  opening?: Omit<CashCountFormProps, 'totalLabel'> & { onCancel: () => void; onSubmit: () => void; canSubmit: boolean; busy?: boolean; error?: string; note?: string }

  /* stage: open */
  shift?: ShiftView
  onCloseShift?: () => void
  /** Acciones del turno (gasto, remesa, inyección) dentro de la tarjeta de estado. */
  turnActions?: ReactNode
  /** Totales por método (admin) y grupos del desglose. Vacío = no se muestra el panel. */
  methodTotals?: Array<{ label: string; amount: number }>
  breakdown?: BreakdownGroup[]
  audits?: AuditView[]
  /** Arqueo que toca ahora (alerta ámbar con botón). */
  dueAudit?: { number: number; of: number; late: boolean }
  auditTimer?: string
  onRegisterAudit?: () => void

  tab: CajaTab
  onTab: (tab: CajaTab) => void
  charges: ChargeView[]
  chargesTitle?: string
  chargeFilter: ChargeFilter
  onChargeFilter: (value: ChargeFilter) => void
  methodFilter: string
  onMethodFilter: (value: string) => void
  methodOptions: Option[]
  onOpenCharge: (id: string) => void
  onGoVenta: () => void
  onGoVentaDirecta: () => void

  requests: RequestView[]
  requestFilter: RequestFilter
  onRequestFilter: (value: RequestFilter) => void
  requestStatus: 'all' | RequestStatus
  onRequestStatus: (value: 'all' | RequestStatus) => void
  onOpenRequest: (id: string) => void
}

/** Pantalla Caja (sin el marco): iniciar caja → contar apertura → turno abierto. */
export function CajaView(p: CajaViewProps) {
  return (
    <>
      <PageHeader title="Caja" description={p.profileLabel} actions={p.stage === 'open' ? p.headerExtra : undefined} />
      {p.stage === 'idle' && <StartCard register={p.register} onDeclare={p.onDeclare} />}
      {p.stage === 'opening' && p.opening && <OpeningSection register={p.register} opening={p.opening} />}
      {p.stage === 'open' && p.shift && <OpenShift {...p} shift={p.shift} />}
    </>
  )
}

/* ----------------------------- Iniciar caja ----------------------------- */
function StartCard({ register, onDeclare }: { register: RegisterView; onDeclare: () => void }) {
  return (
    <Surface className={s.start} aria-labelledby="sx-cash-start">
      <div className={s.startIntro}>
        <Glyph icon={Store} size="lg" variant="solid" />
        <h2 id="sx-cash-start">Iniciar caja</h2>
        <p>Declara la caja y cuenta el efectivo que recibiste para abrir tu turno.</p>
      </div>
      <div className={s.startRegister}>
        <div className={s.startRow}><strong>{register.name}</strong>
          <Badge dot tone={register.available ? 'green' : 'amber'}>{register.available ? 'Disponible' : 'Ocupada'}</Badge></div>
        <p>{register.branch}</p>
        <Button variant="primary" size="lg" disabled={!register.available} onClick={onDeclare}>Declarar caja</Button>
      </div>
    </Surface>
  )
}

/* ----------------------------- Apertura ----------------------------- */
function OpeningSection({ register, opening }: { register: RegisterView; opening: NonNullable<CajaViewProps['opening']> }) {
  const { onCancel, onSubmit, canSubmit, busy, error, note, ...count } = opening
  return (
    <section className={s.opening} aria-labelledby="sx-cash-opening">
      <Surface as="div" className={s.turn}>
        <h2 id="sx-cash-opening" tabIndex={-1}>Abrir turno</h2>
        <p>Cuenta el dinero que recibes para registrar tu fondo de apertura.</p>
        {note && <p>{note}</p>}
        <dl className={s.facts}><DataPair label="Caja" value={register.name} /><DataPair label="Registro" value="Por cajero y turno" /></dl>
      </Surface>
      <Surface as="div">
        <form className={s.openingForm} onSubmit={(e) => { e.preventDefault(); if (canSubmit) onSubmit() }}>
          <SurfaceHead title="Cuenta el efectivo recibido" />
          <div className={s.openingBody}>
            <CashCountForm {...count} totalLabel="Fondo de apertura" />
            {error && <p role="alert" className={s.timer}>{error}</p>}
          </div>
          <footer className={s.openingFoot}>
            <Button size="lg" onClick={onCancel}>Cancelar</Button>
            <Button size="lg" type="submit" variant="primary" disabled={!canSubmit || busy}>{busy ? 'Abriendo…' : 'Abrir mi turno'}</Button>
          </footer>
        </form>
      </Surface>
    </section>
  )
}

/* ----------------------------- Turno abierto ----------------------------- */
function OpenShift(p: CajaViewProps & { shift: ShiftView }) {
  const hasBreakdown = Boolean(p.breakdown?.length || p.methodTotals?.length)
  return (
    <>
      <div className={cx(s.overview, !hasBreakdown && s.overviewSingle)}>
        <Surface className={s.turn} aria-label="Estado de la caja">
          <div className={s.turnTop}><Glyph icon={Wallet} variant="onDark" /><Badge dot tone="green">Turno abierto</Badge></div>
          <h2>{p.shift.registerName}</h2>
          <p>{p.shift.openedLabel}</p>
          <dl className={s.facts}>
            <DataPair label="Turno" value={p.shift.number} />
            {p.shift.openingFund !== undefined && <DataPair label="Fondo de apertura" value={money(p.shift.openingFund)} />}
          </dl>
          {p.turnActions && <div className={s.turnActions}>{p.turnActions}</div>}
          {p.onCloseShift && <Button className={s.turnAction} variant="onDark" size="lg" icon={Lock} onClick={p.onCloseShift}>Cerrar turno</Button>}
        </Surface>
        {hasBreakdown && <BreakdownPanel totals={p.methodTotals ?? []} groups={p.breakdown ?? []} />}
      </div>

      {p.audits && <AuditsPanel audits={p.audits} due={p.dueAudit} timer={p.auditTimer} onRegister={p.onRegisterAudit} />}

      <Segmented className={s.views} label="Vistas de Caja" value={p.tab} onChange={p.onTab} items={[
        { key: 'charges', label: 'Cobros' },
        { key: 'requests', label: 'Mis solicitudes', count: p.requests.filter((r) => r.status === 'pending').length },
      ]} />

      {p.tab === 'charges' ? <ChargesLedger {...p} /> : <RequestsList {...p} />}
    </>
  )
}

function BreakdownPanel({ totals, groups }: { totals: Array<{ label: string; amount: number }>; groups: BreakdownGroup[] }) {
  return (
    <Surface aria-labelledby="sx-cash-breakdown">
      <SurfaceHead titleId="sx-cash-breakdown" title="Desglose del turno" />
      {totals.length > 0 && <dl className={s.methodTotals}>{totals.map((t) => <DataPair key={t.label} label={t.label} value={money(t.amount)} />)}</dl>}
      <div className={s.groups}>
        {groups.map((g) => (
          <details key={g.title} className={s.group}>
            <summary><span>{g.title}</span><span><b className="sx-num">{money(g.amount)}</b><ChevronDown aria-hidden /></span></summary>
            <dl className={s.groupBody}>
              {g.count !== undefined && <DataPair label="Cobros registrados" value={g.count} />}
              {g.methods.map((m) => <DataPair key={m.method} label={m.method} value={money(m.amount)} />)}
            </dl>
          </details>
        ))}
      </div>
    </Surface>
  )
}

const AUDIT_TONE: Partial<Record<AuditStatus, Tone>> = { Registrado: 'green', 'Registrado tarde': 'amber', Pendiente: 'amber', Vencido: 'red', 'No realizado': 'red' }

function AuditsPanel({ audits, due, timer, onRegister }: { audits: AuditView[]; due?: CajaViewProps['dueAudit']; timer?: string; onRegister?: () => void }) {
  return (
    <Surface className={s.audits} aria-labelledby="sx-cash-audits">
      <SurfaceHead titleId="sx-cash-audits" icon={Clock3} title="Arqueos periódicos" actions={timer && <span className={s.timer}>{timer}</span>} />
      {due && (
        <div className={s.auditAlert} role="alert">
          <div><strong>Arqueo {due.number} de {due.of}{due.late ? ' · Fuera de hora' : ' pendiente'}</strong><p>Cuenta el efectivo del cajón por denominación.</p></div>
          <Button variant="primary" icon={Clock3} onClick={onRegister}>Registrar arqueo</Button>
        </div>
      )}
      <ol className={s.auditList} aria-label="Arqueos del turno">
        {audits.map((a) => (
          <li key={a.number} className={s.audit}>
            <div className={s.auditTop}><strong>Arqueo {a.number}</strong><Badge dot tone={AUDIT_TONE[a.status]}>{a.status}</Badge></div>
            {a.window && <small>{a.window}</small>}
            {a.counted !== undefined && (
              <dl className={s.auditResult}>
                <DataPair label="Contado" value={money(a.counted)} />
                <DataPair label="Esperado" value={a.expected == null ? '—' : money(a.expected)} />
                {a.result && <DataPair label="Resultado" value={a.result} />}
              </dl>
            )}
          </li>
        ))}
      </ol>
    </Surface>
  )
}

const KINDS: Array<{ key: ChargeFilter; label: string }> = [
  { key: 'all', label: 'Todos' }, { key: 'VTA', label: 'Mostrador' }, { key: 'VTD', label: 'Ventas directas' },
  { key: 'Pedido', label: 'Pagos de pedidos' }, { key: 'Anticipo', label: 'Anticipos' },
]

function ChargesLedger(p: CajaViewProps) {
  return (
    <Surface aria-labelledby="sx-cash-charges">
      <SurfaceHead titleId="sx-cash-charges" title={p.chargesTitle ?? 'Cobros registrados'} actions={<>
        <Button size="lg" onClick={p.onGoVentaDirecta}>Venta Directa</Button>
        <Button size="lg" variant="primary" onClick={p.onGoVenta}>Cobrar en Venta</Button>
      </>} />
      <div className={s.filters}>
        <Segmented label="Tipo de operación" value={p.chargeFilter} onChange={p.onChargeFilter} items={KINDS} />
        <SelectField autoWidth aria-label="Método de pago" options={p.methodOptions} value={p.methodFilter} onChange={(e) => p.onMethodFilter(e.target.value)} />
      </div>
      {p.charges.length > 0 && <div className={cx(s.columns, s.ledgerHead)} aria-hidden><span>Hora</span><span>Transacción</span><span>Método</span><span>Importe</span><span /></div>}
      <ul className={s.list} aria-label="Cobros registrados">
        {p.charges.length ? p.charges.map((c) => (
          <li key={c.id}>
            <button type="button" className={cx(s.row, s.columns)} onClick={() => p.onOpenCharge(c.id)}>
              <span className={s.hour}>{c.time}</span>
              <span className={s.identity}><Glyph icon={c.kind === 'Pedido' ? ClipboardList : ReceiptText} size="sm" /><span><strong>{c.reference}</strong><small>{c.customer}</small></span></span>
              <span className={s.method}><Badge>{c.method}</Badge>{c.voided && <Badge>Anulada</Badge>}{c.inReview && <Badge tone="amber">En revisión</Badge>}</span>
              <strong className={cx(s.amount, 'sx-num', c.voided && s.voided)}>{money(c.amount)}</strong>
              <ChevronRight aria-hidden />
            </button>
          </li>
        )) : <li><EmptyState icon={Wallet} title={p.chargeFilter === 'all' && p.methodFilter === 'all' ? 'Sin cobros en esta sesión' : 'Sin cobros para estos filtros'}
          description={p.chargeFilter === 'all' && p.methodFilter === 'all' ? undefined : 'Cambia el tipo de operación o el método de pago.'} /></li>}
      </ul>
    </Surface>
  )
}

const REQUEST_STATUS: Record<RequestStatus, [string, Tone]> = { pending: ['Pendiente de revisión', 'amber'], approved: ['Aprobada', 'green'], rejected: ['Rechazada', 'neutral'] }
const REQUEST_TYPE: Record<RequestType, string> = { method: 'Cambio de método', void: 'Anulación' }

function RequestsList(p: CajaViewProps) {
  return (
    <Surface aria-labelledby="sx-cash-requests">
      <SurfaceHead titleId="sx-cash-requests" title="Mis solicitudes" actions={<small role="status">{p.requests.length} {p.requests.length === 1 ? 'solicitud' : 'solicitudes'}</small>} />
      <div className={s.filters}>
        <Segmented label="Tipo de solicitud" value={p.requestFilter} onChange={p.onRequestFilter}
          items={[{ key: 'all', label: 'Todas' }, { key: 'void', label: 'Anulaciones' }, { key: 'method', label: 'Cambios de método' }]} />
        <SelectField autoWidth aria-label="Estado de solicitud" value={p.requestStatus} onChange={(e) => p.onRequestStatus(e.target.value as 'all' | RequestStatus)}
          options={[{ value: 'all', label: 'Todos los estados' }, { value: 'pending', label: 'Pendientes' }, { value: 'approved', label: 'Aprobadas' }, { value: 'rejected', label: 'Rechazadas' }]} />
      </div>
      <ul className={s.list} aria-label="Solicitudes">
        {p.requests.length ? p.requests.map((r) => (
          <li key={r.id}>
            <button type="button" className={cx(s.row, s.columns, s.requestRow)} onClick={() => p.onOpenRequest(r.id)}>
              <span className={s.identity}><Glyph icon={ClipboardList} tone="amber" size="sm" /><span><strong>{REQUEST_TYPE[r.type]} · {r.reference}</strong><small>{r.detail} · {r.createdLabel}</small></span></span>
              <Badge dot tone={REQUEST_STATUS[r.status][1]}>{REQUEST_STATUS[r.status][0]}</Badge>
              <strong className={cx(s.amount, 'sx-num')}>{money(r.amount)}</strong>
              <ChevronRight aria-hidden />
            </button>
          </li>
        )) : <li><EmptyState icon={ClipboardList} title="Sin solicitudes para estos filtros" description="Puedes enviar una solicitud desde el detalle de un cobro." /></li>}
      </ul>
    </Surface>
  )
}
