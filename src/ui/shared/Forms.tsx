import { forwardRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { Check, X, type LucideIcon } from 'lucide-react'
import { Dialog } from '../primitives/Dialog'
import { Button } from '../primitives/Button'
import { Notice, type Tone } from '../primitives/Display'
import { Control } from '../primitives/Inputs'
import { cx } from '../format'
import s from './Forms.module.css'

/** Dos columnas que pasan a una en celular. */
export function FormPair({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 | 4 }) {
  return <div className={cx(s.pair, columns === 3 && s.three, columns === 4 && s.four)}>{children}</div>
}

/** Bloque con título e ícono (Identificación fiscal, Contacto y condiciones…). */
export function FormSection({ title, icon: Icon, tone, children }: { title: string; icon?: LucideIcon; tone?: 'violet'; children: ReactNode }) {
  return (
    <section className={cx(s.section, tone === 'violet' && s.violet)}>
      <h3 className={s.sectionTitle}>{Icon && <Icon aria-hidden />}{title}</h3>
      {children}
    </section>
  )
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(s.textarea, className)} rows={3} {...rest} />
})

/** Opciones tipo radio en tarjetas (Térmico 80 mm / 58 mm). */
export function ChoiceCards<K extends string>({ name, value, onChange, options }: { name: string; value: K; onChange: (v: K) => void; options: Array<{ value: K; label: string }> }) {
  return (
    <div className={s.choices} role="radiogroup">
      {options.map((o) => (
        <label key={o.value} className={s.choice}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />{o.label}
        </label>
      ))}
    </div>
  )
}

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  icon: LucideIcon
  tone?: Tone
  /** Texto o aviso arriba del formulario. */
  message?: ReactNode
  notice?: { tone: Tone; icon?: LucideIcon; text: ReactNode }
  /** Pide un motivo (textarea obligatoria). */
  reasonLabel?: string
  confirmLabel?: string
  danger?: boolean
  /** Sin botón de confirmar (solo información). */
  blocked?: boolean
  onConfirm: (reason: string) => void
  children?: ReactNode
}
/**
 * Confirmación genérica: anular, eliminar, retomar, rechazar, comentar… Con `reasonLabel`
 * exige un texto antes de confirmar.
 */
export function ConfirmDialog(p: ConfirmDialogProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const close = () => { setReason(''); setError(undefined); p.onClose() }
  const confirm = () => {
    if (p.reasonLabel && reason.trim().length < 3) { setError(`Escribe ${p.reasonLabel.toLowerCase()}.`); return }
    p.onConfirm(reason.trim()); setReason(''); setError(undefined)
  }
  return (
    <Dialog open={p.open} onClose={close} title={p.title} subtitle={p.subtitle} icon={p.icon} tone={p.tone} onSubmit={confirm} error={error}
      footer={<>
        <Button size="lg" icon={X} onClick={close}>{p.blocked ? 'Cerrar' : 'Cancelar'}</Button>
        {!p.blocked && <Button size="lg" type="submit" variant={p.danger ? 'dangerSoft' : 'primary'} icon={Check}>{p.confirmLabel ?? 'Confirmar'}</Button>}
      </>}>
      {p.message && <p className={s.message}>{p.message}</p>}
      {p.notice && <Notice tone={p.notice.tone} icon={p.notice.icon}>{p.notice.text}</Notice>}
      {p.children}
      {p.reasonLabel && !p.blocked && (
        <Control label={p.reasonLabel} large><TextArea value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined) }} maxLength={240} data-autofocus /></Control>
      )}
    </Dialog>
  )
}
