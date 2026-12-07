import { TotalBand } from '../primitives/Display'
import { cx, money } from '../format'
import { DENOMINATIONS, countTotal, type CashCounts } from './types'
import s from './Caja.module.css'

export interface CashCountFormProps {
  counts: CashCounts
  onCount: (denomination: number, quantity: number) => void
  /** Casilla «El cajón está en cero» (permite confirmar con total 0). */
  drawerEmpty: boolean
  onDrawerEmpty: (value: boolean) => void
  /** «Fondo de apertura», «Total contado», «Total que entregas». */
  totalLabel: string
  /** Si se pasa, limita cada denominación (paso «Entregar» del cierre). */
  limits?: CashCounts
  /** Verbo del aria-label: «Cantidad de» / «Entregar». */
  verb?: string
  hideZero?: boolean
}

const label = (cents: number) => 'Bs ' + (cents % 100 ? (cents / 100).toFixed(2).replace('.', ',') : cents / 100)

/** Conteo de efectivo por denominación. Se usa en apertura, arqueo y cierre. */
export function CashCountForm({ counts, onCount, drawerEmpty, onDrawerEmpty, totalLabel, limits, verb = 'Cantidad de', hideZero }: CashCountFormProps) {
  return (
    <div className={s.countBody}>
      <div className={s.countGroups}>
        {DENOMINATIONS.map(({ group, values }) => {
          const available = limits ? values.filter((v) => (limits[v] ?? 0) > 0) : values
          if (!available.length) return null
          return (
            <fieldset key={group} className={s.countGroup}>
              <legend>{group}</legend>
              <div className={cx(s.countColumns, s.countHead)} aria-hidden><span>Valor</span><span>{limits ? 'Entregas' : 'Cantidad'}</span><span>Subtotal</span></div>
              {available.map((value) => {
                const qty = counts[value] ?? 0
                return (
                  <div key={value} className={s.countColumns}>
                    <span>{label(value)}</span>
                    <input className={s.countInput} type="number" inputMode="numeric" min={0} max={limits?.[value]} step={1}
                      aria-label={`${verb} ${group.toLowerCase()} de ${label(value)}`}
                      value={qty || ''} placeholder="0"
                      onChange={(e) => onCount(value, Math.max(0, Math.min(limits?.[value] ?? Infinity, Math.floor(Number(e.target.value) || 0))))} />
                    <strong className="sx-num">{money(value * qty)}</strong>
                  </div>
                )
              })}
            </fieldset>
          )
        })}
      </div>
      {!hideZero && (
        <label className={s.zero}>
          <input type="checkbox" checked={drawerEmpty} onChange={(e) => onDrawerEmpty(e.target.checked)} />
          El cajón está en cero
        </label>
      )}
      <TotalBand label={totalLabel} value={money(countTotal(counts))} />
    </div>
  )
}
