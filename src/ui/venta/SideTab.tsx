import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cx } from '../format'
import s from './SideTab.module.css'

export interface SideTabProps {
  /** Ícono de la pestaña (el «+» del ítem personalizado, el % del descuento). */
  icon: LucideIcon
  /** Nombre accesible y texto del globo («Ítem personalizado · F10»). */
  label: string
  tip: string
  tone?: 'blue' | 'green'
  open: boolean
  onOpenChange: (open: boolean) => void
  disabled?: boolean
  /** El ícono gira al abrir (el «+» se vuelve «×»). */
  rotateOnOpen?: boolean
  /** `up`: el panel crece hacia arriba (pestaña a la altura del total). */
  direction?: 'down' | 'up'
  /** Contenido del panel que se abre hacia el catálogo. */
  children: ReactNode
  /** Clase del contenedor: la integración lo ubica (arriba de las líneas, a la altura del total). */
  className?: string
  'data-pos-action'?: string
}

/**
 * Pestaña escondida en el borde izquierdo del carrito. Se asoma al pasar el mouse y al hacer
 * clic abre un panel flotante sobre el catálogo, con una flecha que apunta a la pestaña.
 */
export function SideTab({ icon: Icon, label, tip, tone = 'blue', open, onOpenChange, disabled, rotateOnOpen, direction = 'down', children, className, ...rest }: SideTabProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) onOpenChange(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onOpenChange(false) } }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape, true) }
  }, [open, onOpenChange])

  return (
    <div ref={root} className={cx(s.anchor, direction === 'up' && s.up, className)} data-tone={tone}>
      <button type="button" className={cx(s.tab, rotateOnOpen && s.rotate)} aria-label={label} aria-expanded={open} aria-haspopup="dialog"
        aria-controls={id} disabled={disabled} onClick={() => onOpenChange(!open)} {...rest}>
        <span className={s.grip} aria-hidden />
        <Icon className={s.icon} aria-hidden />
      </button>
      {!open && <span className={s.tip} aria-hidden>{tip}</span>}
      {open && <SidePopover id={id} label={label}>{children}</SidePopover>}
    </div>
  )
}

export interface SidePopoverProps { id?: string; label: string; children: ReactNode }

/** Panel flotante de una pestaña lateral. */
export function SidePopover({ id, label, children }: SidePopoverProps) {
  return (
    <div id={id} className={s.popover} role="dialog" aria-label={label}>
      <span className={s.arrow} aria-hidden />
      {children}
    </div>
  )
}
