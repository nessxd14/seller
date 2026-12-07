import { forwardRef, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Minus, Plus, Search, type LucideIcon } from 'lucide-react'
import { Button } from './Button'
import { cx } from '../format'
import s from './Inputs.module.css'

/* ---------------- SearchField ---------------- */
export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  kbd?: string
  compact?: boolean
  /** Lo exige accesibilidad cuando no hay etiqueta visible. */
  'aria-label': string
}
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField({ kbd, compact, className, ...rest }, ref) {
  return (
    <label className={cx(s.search, compact && s.searchCompact, className)}>
      <Search aria-hidden />
      <input ref={ref} type="search" {...rest} />
      {kbd && <kbd className={s.kbd}>{kbd}</kbd>}
    </label>
  )
})

/* ---------------- Select ---------------- */
export interface Option { value: string; label: string }
export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> { options: Option[]; autoWidth?: boolean }
export function SelectField({ options, autoWidth, className, ...rest }: SelectFieldProps) {
  return (
    <select className={cx(s.field, autoWidth && s.auto, className)} {...rest}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

/** Select con grupos (<optgroup>). */
export function GroupedSelect({ groups, placeholder, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { groups: Array<{ label: string; options: string[] }>; placeholder?: string }) {
  return (
    <select className={cx(s.field, className)} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.options.map((o) => <option key={o} value={o}>{o}</option>)}</optgroup>)}
    </select>
  )
}

/** Selector con prefijo chico: «Precios Retail ▾», «Totales V2 · IVA incluido ▾». */
export function PrefixSelect({ prefix, options, className, ...rest }: SelectFieldProps & { prefix: string }) {
  return (
    <label className={cx(s.picker, className)}>
      <span>{prefix}</span>
      <select {...rest}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    </label>
  )
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(s.field, className)} {...rest} />
})

/** Etiqueta + control. `large` = 44 px (formularios de diálogo). */
export function Control({ label, hint, large, children, className }: { label: ReactNode; hint?: ReactNode; large?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cx(s.control, large && s.controlLg, className)}>
      <span>{label}</span>
      {children}
      {hint && <small className={s.hint}>{hint}</small>}
    </label>
  )
}

/* ---------------- QtyStepper ---------------- */
/** Bajar de 1 llama onChange(0): quien lo usa decide si quita la línea. */
export interface QtyStepperProps {
  value: number
  onChange: (next: number) => void
  max?: number
  label: string
  /** Permite tocar el número y escribir la cantidad. Enter confirma, Escape descarta. */
  editable?: boolean
  /** Se llama al salir de la escritura con Enter o Escape. */
  onKeyboardDone?: () => void
}
export function QtyStepper({ value, onChange, max = Number.POSITIVE_INFINITY, label, editable, onKeyboardDone }: QtyStepperProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const discarded = useRef(false)
  const commit = () => {
    const next = Math.trunc(Number(draft))
    if (!discarded.current && Number.isFinite(next) && next >= 1) onChange(Math.min(next, max))
    discarded.current = false
    setDraft(null)
  }
  const number = !editable
    ? <strong className="sx-num" aria-live="polite">{value}</strong>
    : draft === null
      ? <button type="button" className={cx(s.qtyValue, 'sx-num')} data-line-action="qty" aria-label={`Editar cantidad de ${label}: ${value}`} onClick={() => setDraft(String(value))}>{value}</button>
      : <input className={cx(s.qtyInput, 'sx-num')} type="number" inputMode="numeric" min={1} step={1} aria-label={`Cantidad escrita de ${label}`} autoFocus
          value={draft} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return
            e.preventDefault()
            discarded.current = e.key === 'Escape'
            e.currentTarget.blur()
            onKeyboardDone?.()
          }} />
  return (
    <div className={s.qty} role="group" aria-label={`Cantidad de ${label}`}>
      <Button size="sm" iconOnly icon={Minus} aria-label={`Reducir ${label}`} onClick={() => onChange(value - 1)} />
      {number}
      <Button size="sm" iconOnly icon={Plus} aria-label={`Aumentar ${label}`} onClick={() => onChange(value + 1)} disabled={value >= max} />
    </div>
  )
}

/* ---------------- Segmented ---------------- */
export interface SegmentedItem<K extends string> { key: K; label: string; icon?: LucideIcon; count?: number }
export interface SegmentedProps<K extends string> {
  items: Array<SegmentedItem<K>>
  value: K
  onChange: (key: K) => void
  label: string
  size?: 'sm' | 'md'
  className?: string
}
/**
 * Pestañas de un solo valor (Todos/Frecuentes, Cobros/Mis solicitudes, Online/Retail…).
 * El resalte blanco se desliza hasta la pestaña activa.
 */
export function Segmented<K extends string>({ items, value, onChange, label, size = 'md', className }: SegmentedProps<K>) {
  const group = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const el = group.current
    if (!el) return
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (active) setBox({ x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight })
    }
    measure()
    const frame = requestAnimationFrame(() => setReady(true))
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => { cancelAnimationFrame(frame); observer.disconnect() }
  }, [value, items.length])

  return (
    <div ref={group} role="group" aria-label={label} className={cx(s.segmented, s.track, size === 'sm' && s.trackSm, ready && s.ready, className)}>
      {box && <span className={s.highlight} aria-hidden style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }} />}
      {items.map(({ key, label: text, icon: Icon, count }) => (
        <button key={key} type="button" className={s.tab} aria-pressed={key === value} onClick={() => onChange(key)}>
          {Icon && <Icon aria-hidden />}{text}{count !== undefined && <span className={s.count}>{count}</span>}
        </button>
      ))}
    </div>
  )
}
