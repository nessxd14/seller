import type { ReactNode } from 'react'
import s from './LegacyBlock.module.css'

/**
 * Pieza de la interfaz anterior dentro de una pantalla del kit: le devuelve las clases de las que
 * cuelgan sus estilos, sin la grilla ni el alto fijo del marco viejo.
 */
export function LegacyBlock({ className = '', bare = false, children }: { className?: string; /** Sin el margen superior (piezas dentro de un panel del kit). */ bare?: boolean; children: ReactNode }) {
  return <div className={`${s.block} ${bare ? s.bare : ''} app-shell pos-root seller-shell module-mode`} data-seller-legacy="">
    <div className={`feature-page ${className}`}>{children}</div>
  </div>
}
