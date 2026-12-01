import type { ReactNode } from 'react'

/** Cabecera común de los paneles de Caja: título 15/600, subtítulo muted y acción a la derecha. */
export function PanelHeader({ titulo, subtitulo, accion, id, marca, children }: { titulo: ReactNode; subtitulo?: ReactNode; accion?: ReactNode; id?: string; marca?: string; children?: ReactNode }) {
  return <header className="panel-header">
    <div className="panel-header-texto">
      <h3 id={id}>{marca && <span className="panel-header-marca" style={{ background: marca }} aria-hidden="true" />}{titulo}{children}</h3>
      {subtitulo && <p>{subtitulo}</p>}
    </div>
    {accion && <div className="panel-header-accion">{accion}</div>}
  </header>
}

/** Chip común: 11/700, radio 6, colores de los pares de tokens. */
export function Chip({ tono = 'neutro', children, className = '' }: { tono?: 'neutro' | 'ok' | 'warn' | 'danger' | 'info'; children: ReactNode; className?: string }) {
  return <span className={`caja-chip tono-${tono} ${className}`.trim()}>{children}</span>
}
