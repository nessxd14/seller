import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react'

const LONG_PRESS_MS = 450
const TOUCH_VISIBLE_MS = 2500

/**
 * Burbuja oscura accesible: aparece con hover y foco, y con pulsación larga en táctil
 * (`title` no funciona en el celular). El texto siempre está en el DOM para `aria-describedby`.
 */
export function Tooltip({ texto, children, className = '', describir = false }: { texto: ReactNode; children: ReactNode; className?: string; describir?: boolean }) {
  const id = useId()
  const [abierto, setAbierto] = useState(false)
  const pulsacion = useRef<number | undefined>(undefined)
  const cierre = useRef<number | undefined>(undefined)

  useEffect(() => () => { window.clearTimeout(pulsacion.current); window.clearTimeout(cierre.current) }, [])

  const empezarPulsacion = () => {
    window.clearTimeout(pulsacion.current)
    pulsacion.current = window.setTimeout(() => {
      setAbierto(true)
      window.clearTimeout(cierre.current)
      cierre.current = window.setTimeout(() => setAbierto(false), TOUCH_VISIBLE_MS)
    }, LONG_PRESS_MS)
  }
  const cancelarPulsacion = () => window.clearTimeout(pulsacion.current)

  // `describir`: el envoltorio no toma foco; el hijo (un botón) es quien queda con aria-describedby.
  const hijo = describir && isValidElement(children) ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, { 'aria-describedby': id }) : children
  return <span
    className={`caja-tooltip${abierto ? ' abierto' : ''} ${className}`.trim()}
    {...(describir ? {} : { tabIndex: 0, 'aria-describedby': id })}
    onMouseEnter={() => setAbierto(true)}
    onMouseLeave={() => setAbierto(false)}
    onFocus={() => setAbierto(true)}
    onBlur={() => setAbierto(false)}
    onKeyDown={(e) => { if (e.key === 'Escape') setAbierto(false) }}
    onTouchStart={empezarPulsacion}
    onTouchEnd={cancelarPulsacion}
    onTouchMove={cancelarPulsacion}
  >
    {hijo}
    <span role="tooltip" id={id} className="caja-tooltip-burbuja">{texto}</span>
  </span>
}
