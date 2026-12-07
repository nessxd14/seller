import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'
import { Button } from './Button'
import { Glyph, type Tone } from './Display'
import { cx } from '../format'
import s from './Dialog.module.css'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  icon?: LucideIcon
  tone?: Tone
  /** Botones del pie. Un `<Button type="submit">` envía `onSubmit`. */
  footer?: ReactNode
  /** Contenido a la izquierda del pie (avisos, «No entrego nada»…). */
  footerStart?: ReactNode
  onSubmit?: () => void
  error?: string
  wide?: boolean
  /** Detalle completo (pedido): hasta 1040 px. */
  xl?: boolean
  /** Acciones extra en la cabecera, junto a la X. */
  headerActions?: ReactNode
  children: ReactNode
}

/**
 * Diálogo modal sobre `<dialog>` nativo (foco atrapado, Esc y fondo gratis).
 * Se renderiza dentro del árbol del kit, así hereda los tokens --sx-*.
 * En celular se vuelve hoja inferior.
 */
export function Dialog({ open, onClose, title, subtitle, icon, tone, footer, footerStart, onSubmit, error, wide, xl, headerActions, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // showModal enfoca la X; en un formulario conviene empezar en el primer campo.
      dialog.querySelector<HTMLElement>('[data-autofocus], [class] input:not([type=checkbox]):not(:disabled)')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const submit = (event: FormEvent) => { event.preventDefault(); onSubmit?.() }

  return (
    <dialog ref={ref} className={cx(s.dialog, wide && s.wide, xl && s.xl)} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === ref.current) onClose() }}>
      {open && (
        <form className={s.form} onSubmit={submit} noValidate>
          <header className={s.head}>
            <div className={s.headTitle}>
              {icon && <Glyph icon={icon} tone={tone} />}
              <div><h2 id={titleId}>{title}</h2>{subtitle && <small>{subtitle}</small>}</div>
            </div>
            <div className={s.headActions}>{headerActions}<Button iconOnly icon={X} aria-label="Cerrar ventana" onClick={onClose} /></div>
          </header>
          <div className={s.body}>
            {children}
            {error && <p className={s.error} role="alert">{error}</p>}
          </div>
          {(footer || footerStart) && <footer className={s.foot}>{footerStart && <div className={s.footStart}>{footerStart}</div>}{footer}</footer>}
        </form>
      )}
    </dialog>
  )
}
