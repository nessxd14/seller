import type { ReactNode } from 'react'
import s from './PageHeader.module.css'

/** Título grande de cada módulo + acciones a la derecha. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className={s.hero}>
      <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {actions && <div className={s.tools}>{actions}</div>}
    </header>
  )
}
