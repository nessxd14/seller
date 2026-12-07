import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cx } from '../format'
import s from './Button.module.css'

export type ButtonVariant =
  | 'default' | 'primary' | 'soft' | 'danger' | 'dangerSoft'
  | 'vtd' | 'vtdSolid' | 'transfer' | 'transferSolid' | 'ghost' | 'onDark'

export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: LucideIcon
  /** Atajo de teclado visible (F2, F8, F9…). Se oculta en celular. */
  kbd?: string
  /** Solo ícono: exige aria-label. */
  iconOnly?: boolean
  block?: boolean
  /** Etiqueta a la izquierda y `trailing` a la derecha (botón Cobrar). */
  spread?: boolean
  trailing?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'md', icon: Icon, kbd, iconOnly, block, spread, trailing, className, children, type = 'button', ...rest },
  ref,
) {
  const content = <>{Icon && <Icon aria-hidden />}{!iconOnly && children}</>
  return (
    <button
      ref={ref}
      type={type}
      className={cx(s.btn, variant !== 'default' && s[variant], size !== 'md' && s[size], iconOnly && s.iconOnly, block && s.block, spread && s.spread, className)}
      {...rest}
    >
      {spread ? <span className={s.label}>{content}</span> : content}
      {trailing}
      {kbd && <kbd className={s.kbd}>{kbd}</kbd>}
    </button>
  )
})
