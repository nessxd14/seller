import { useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { Button, type ButtonProps, type ButtonVariant } from './Button'
import { cx } from '../format'
import s from './SplitButton.module.css'

export interface MenuItem {
  key: string
  label: string
  icon?: LucideIcon
  variant?: ButtonVariant
  pressed?: boolean
  disabled?: boolean
  /** Atributos `data-*` de la opción (atajos de teclado). */
  data?: Record<`data-${string}`, string>
  onSelect: () => void
}

export interface SplitButtonProps {
  /** Botón principal (acción por defecto). */
  main: ButtonProps & { children?: ReactNode }
  /** Opciones del menú desplegable. */
  items: MenuItem[]
  menuLabel: string
  /** Texto chico al pie del menú (atajos). */
  note?: string
  triggerDisabled?: boolean
  /** Variante del botón de flecha (por defecto, la del principal). */
  triggerVariant?: ButtonVariant
  wideTrigger?: boolean
  className?: string
}

/**
 * Botón con menú (Agregar ▾, Nueva operación ▾, Suspender ▾, modo del carrito ▾).
 * El menú usa la API nativa `popover`: queda en la capa superior y no lo recortan
 * los `overflow:hidden` de las tarjetas.
 */
export function SplitButton({ main, items, menuLabel, note, triggerDisabled, triggerVariant, wideTrigger, className }: SplitButtonProps) {
  const id = useId()
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  const place = () => {
    const trigger = triggerRef.current?.parentElement
    const menu = menuRef.current
    if (!trigger || !menu) return
    const box = trigger.getBoundingClientRect()
    const width = menu.offsetWidth
    const left = Math.min(Math.max(8, box.right - width), window.innerWidth - width - 8)
    const below = box.bottom + 6
    const top = below + menu.offsetHeight > window.innerHeight - 8 ? Math.max(8, box.top - menu.offsetHeight - 6) : below
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
  }

  const toggle = () => {
    const menu = menuRef.current
    if (!menu) return
    if (menu.matches(':popover-open')) menu.hidePopover()
    else { menu.showPopover(); place(); menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus() }
  }

  const select = (item: MenuItem) => {
    menuRef.current?.hidePopover()
    item.onSelect()
    triggerRef.current?.focus()
  }

  return (
    <div className={cx(s.split, className)}>
      <Button {...main} />
      <Button
        ref={triggerRef}
        variant={triggerVariant ?? main.variant}
        size={main.size}
        icon={ChevronDown}
        iconOnly
        className={cx(s.trigger, wideTrigger && s.wide)}
        aria-label={menuLabel}
        aria-controls={id}
        aria-expanded={open}
        disabled={triggerDisabled}
        onClick={toggle}
      />
      <div
        ref={menuRef}
        id={id}
        className={s.menu}
        popover="auto"
        aria-label={menuLabel}
        role="menu"
        onToggle={(event) => setOpen((event as unknown as ToggleEvent).newState === 'open')}
      >
        {items.map((item) => (
          <Button key={item.key} {...item.data} role="menuitem" className={s.item} variant={item.variant} icon={item.icon}
            aria-pressed={item.pressed} disabled={item.disabled} onClick={() => select(item)}>
            {item.label}
          </Button>
        ))}
        {note && <small className={s.note}>{note}</small>}
      </div>
    </div>
  )
}
