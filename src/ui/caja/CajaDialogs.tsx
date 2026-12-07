import type { ReactNode } from 'react'
import { Clock3, Lock } from 'lucide-react'
import { Dialog } from '../primitives/Dialog'
import { Button } from '../primitives/Button'
import { DataPair, TotalBand } from '../primitives/Display'
import { Control, TextInput } from '../primitives/Inputs'
import { money } from '../format'
import { CashCountForm } from './CashCountForm'
import { countTotal, type CashCounts } from './types'
import s from './Caja.module.css'

export type CloseStep = 'count' | 'deliver' | 'confirm'
const STEPS: Array<[CloseStep, string, string]> = [
  ['count', 'Contar', 'Cuenta el efectivo del cajón por denominación.'],
  ['deliver', 'Entregar', 'Registra los billetes y monedas que entregas.'],
  ['confirm', 'Confirmar', 'Revisa el conteo antes de cerrar tu turno.'],
]

export interface CloseShiftDialogProps {
  open: boolean
  onClose: () => void
  step: CloseStep
  counted: CashCounts
  onCounted: (denomination: number, qty: number) => void
  drawerEmpty: boolean
  onDrawerEmpty: (value: boolean) => void
  delivered: CashCounts
  onDelivered: (denomination: number, qty: number) => void
  receiver: string
  onReceiver: (value: string) => void
  onBack: () => void
  onNext: () => void
  onSkipDeliver: () => void
  onConfirm: () => void
  canContinue: boolean
  busy?: boolean
  error?: string
  /** Aviso arriba del paso actual (p. ej. una entrega ya registrada). */
  notice?: ReactNode
  /** Contenido extra del paso «Confirmar». */
  confirmExtra?: ReactNode
  /** Cuando ya hubo una entrega, el paso 2 no se ofrece. */
  skipDeliverStep?: boolean
  backDisabled?: boolean
}

/** Cierre de turno en tres pasos: Contar → Entregar → Confirmar. */
export function CloseShiftDialog(p: CloseShiftDialogProps) {
  const index = STEPS.findIndex(([key]) => key === p.step)
  const counted = countTotal(p.counted)
  const delivered = countTotal(p.delivered)
  return (
    <Dialog open={p.open} onClose={p.onClose} title="Cerrar turno" subtitle={STEPS[index][2]} icon={Lock} error={p.error}
      onSubmit={() => (p.step === 'confirm' ? p.onConfirm() : p.onNext())}
      footer={<>
        {p.step === 'count' ? <Button onClick={p.onClose}>Cancelar</Button> : <Button disabled={p.busy || p.backDisabled} onClick={p.onBack}>Volver</Button>}
        {p.step === 'deliver' && <Button onClick={p.onSkipDeliver}>No entrego nada</Button>}
        <Button type="submit" variant="primary" disabled={!p.canContinue || p.busy}>{p.step === 'confirm' ? (p.busy ? 'Cerrando…' : 'Confirmar cierre') : 'Continuar'}</Button>
      </>}>
      <ol className={s.steps} aria-label="Pasos del cierre">
        {STEPS.filter(([key]) => !p.skipDeliverStep || key !== 'deliver').map(([key, label], i) => <li key={key} aria-current={key === p.step ? 'step' : undefined}>{i + 1}. {label}</li>)}
      </ol>
      {p.notice}
      {p.step === 'count' && <CashCountForm counts={p.counted} onCount={p.onCounted} drawerEmpty={p.drawerEmpty} onDrawerEmpty={p.onDrawerEmpty} totalLabel="Total contado" />}
      {p.step === 'deliver' && <>
        <CashCountForm counts={p.delivered} onCount={p.onDelivered} limits={p.counted} verb="Entregar" hideZero drawerEmpty={false} onDrawerEmpty={() => undefined} totalLabel="Total que entregas" />
        <Control label="Quién recibe" large><TextInput value={p.receiver} onChange={(e) => p.onReceiver(e.target.value)} placeholder="Nombre de quien recibe" /></Control>
      </>}
      {p.step === 'confirm' && <div className={s.summaryList}>
        <dl className={s.summaryList}>
          <DataPair label="Contaste en el cajón" value={money(counted)} />
          {delivered > 0 && <DataPair label={`Entregas a ${p.receiver || '—'}`} value={money(delivered)} />}
        </dl>
        <TotalBand label="Queda en el cajón" value={money(counted - delivered)} />
        {p.confirmExtra}
      </div>}
    </Dialog>
  )
}

export interface AuditDialogProps {
  open: boolean
  onClose: () => void
  number: number
  late: boolean
  counts: CashCounts
  onCount: (denomination: number, qty: number) => void
  drawerEmpty: boolean
  onDrawerEmpty: (value: boolean) => void
  onSubmit: () => void
  canSubmit: boolean
  busy?: boolean
  error?: string
}

/** Arqueo periódico: conteo ciego del cajón (no muestra el esperado al cajero). */
export function AuditDialog(p: AuditDialogProps) {
  return (
    <Dialog open={p.open} onClose={p.onClose} title={`Arqueo ${p.number}`} icon={Clock3} tone="amber" error={p.error}
      subtitle={'Cuenta todo el efectivo del cajón.' + (p.late ? ' El arqueo quedará registrado fuera de hora.' : '')}
      onSubmit={p.onSubmit}
      footer={<><Button onClick={p.onClose}>Más tarde</Button><Button type="submit" variant="primary" disabled={!p.canSubmit || p.busy}>Registrar arqueo</Button></>}>
      <CashCountForm counts={p.counts} onCount={p.onCount} drawerEmpty={p.drawerEmpty} onDrawerEmpty={p.onDrawerEmpty} totalLabel="Total contado" />
    </Dialog>
  )
}
